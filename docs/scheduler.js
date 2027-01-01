function score(targets, history) {
  return [
    targets.filter(t => t > 0).length,
    targets.filter(t => t === 2).length,
    targets.reduce((s, t, i) => s + (t === 2 ? history[i] : 0), 0)
  ]
}

function compare(a, b) {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]
}

function targetsByPriority(history, capacity) {
  const choices = []
  for (const a of [2, 1]) {
    for (const b of [2, 1, 0]) {
      for (const c of [2, 1, 0]) {
        if (a + b + c <= capacity) choices.push([a, b, c])
      }
    }
  }
  return choices.sort((l, r) => compare(score(r, history), score(l, history)))
}

function checkOffer(i, hours, { pool, target, tried }) {
  if (!Array.isArray(hours) || Math.min(2, hours.length) !== target ||
      hours.length > (i === 0 ? 3 : 2) || (i === 0 && !hours.includes(1)) ||
      hours.some((h, j) => !pool.includes(h) || (j > 0 && h <= hours[j - 1])) ||
      tried.some(old => old.join() === hours.join())) throw new Error('Invalid offer.')
}

async function negotiate({ available, history, epoch }, ask) {
  const trace = []
  async function search(targets, pool, prefix) {
    const i = prefix.length
    if (i === 3) return prefix
    if (targets.slice(i).reduce((s, t) => s + t, 0) > pool.length) return null
    const tried = []
    for (;;) {
      const query = { pool, target: targets[i], tried: tried.slice() }
      const hours = await ask(i, query)
      trace.push({ i, targets, query, hours })
      if (hours === null) return null
      checkOffer(i, hours, query)
      const next = pool.filter(h => !hours.includes(h))
      const found = await search(targets, next, [...prefix, hours])
      if (found) return found
      tried.push(hours)
    }
  }
  for (const targets of targetsByPriority(history, available.length)) {
    const slots = await search(targets, available, [])
    if (slots) return { epoch, slots, targets, score: score(targets, history), trace }
  }
  throw new Error('No agreement found.')
}

async function confirmPlan(plan, snapshot, confirm) {
  if (plan.epoch !== snapshot.epoch || plan.slots.length !== 3 ||
      compare(plan.score, score(plan.targets, snapshot.history))) throw new Error('Stale plan.')
  let pool = snapshot.available
  for (const [i, hours] of plan.slots.entries()) {
    const target = plan.targets[i]
    checkOffer(i, hours, { pool, target, tried: [] })
    pool = pool.filter(h => !hours.includes(h))
    if (await confirm(i, { target, hours }) !== true) throw new Error('An agent refused its allocation.')
  }
}
