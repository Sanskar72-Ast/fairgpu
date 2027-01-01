const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { runInThisContext } = require('node:vm')

for (const name of ['agent', 'scheduler', 'evaluation']) {
  const source = readFileSync(join(__dirname, '..', 'docs', name + '.js'), 'utf8')
  runInThisContext(source, { filename: name + '.js' })
}

function state(stage, history = [1, 2, 0]) {
  return { epoch: stage, history, available: stage ? [1, 2, 3, 5, 6] : [1, 2, 3, 4, 5, 6] }
}

async function run(snapshot, rules = scenario(snapshot.epoch)) {
  const agents = rules.map(r => makeAgent(r.hours, r.consecutive, r.locked))
  const plan = await negotiate(snapshot, (i, query) => agents[i].answer(query))
  await confirmPlan(plan, snapshot, (i, q) => agents[i].confirm(q))
  assert.deepEqual(plan.score, enumerate(snapshot, rules).best)
  return plan
}

test('all three stages and the disputed hour', async () => {
  assert.deepEqual((await run(state(0))).slots, [[1, 2], [3, 4], [5, 6]])
  assert.deepEqual((await run(state(1))).slots, [[1, 2], [3, 5], [6]])
  const final = await run(state(2))
  assert.deepEqual(final.slots, [[1], [2, 3], [5, 6]])
  assert.equal(final.trace.length, 6)
  assert.deepEqual((await run(state(2, [3, 2, 0]))).slots, [[1, 2], [3], [5, 6]])
})

test('a rejected pair and an empty result are different replies', () => {
  const lab = makeAgent([2, 3, 4, 5], true, false)
  const query = { pool: [3, 5, 6], tried: [] }
  assert.equal(lab.answer({ ...query, target: 2 }), null)
  assert.deepEqual(lab.answer({ ...query, target: 0 }), [])
})

test('stale, overlapping, offline and refused allocations cannot commit', async () => {
  const snapshot = state(2)
  const plan = await run(snapshot)
  await assert.rejects(confirmPlan(plan, state(3), () => true))
  await assert.rejects(confirmPlan(plan, snapshot, i => i !== 1))
  for (const hours of [[2, 4], [3, 5], [1, 2], [2, 2], [3, 2]]) {
    await assert.rejects(confirmPlan({ ...plan, slots: [[1], hours, [5, 6]] }, snapshot, () => true))
  }
  await assert.rejects(negotiate(snapshot, () => { throw new Error('timeout') }), /timeout/)
})

test('disclosure accounts for negative replies', async () => {
  const snapshot = state(2)
  const result = disclosure(snapshot, scenario(2), (await run(snapshot)).trace)
  assert.deepEqual(result.map(r => [r.selective, r.complete]), [[7, 7], [4, 1], [8, 2]])
})

test('all three stages with 64 shortfall histories', async () => {
  for (let i = 0; i < 64; i++) {
    const prior = [i % 4, (i >> 2) % 4, i >> 4]
    for (const stage of [0, 1, 2]) await run(state(stage, prior))
  }
})
