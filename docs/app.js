const names = ['Atlas', 'Boreal', 'Cobalt']
const levels = ['None', 'Limited', 'Full']
const get = id => document.getElementById(id)
const all = selector => [...document.querySelectorAll(selector)]
const initial = [1, 2, 0]
let stage = 0
let historyCounts = [...initial]
let view = 'schedule'
let epoch = 0
let workers = []
let committed = null

function labName(i) {
  return `<span class="labname ${names[i].toLowerCase()}">${names[i]}</span>`
}

function table(columns, rows) {
  const header = columns.map(col => `<th scope="col">${col}</th>`).join('')
  return `<table><thead><tr>${header}</tr></thead><tbody>${rows.join('')}</tbody></table>`
}

function row(cells, style = '') {
  return `<tr class="${style}">${cells.map(cell => `<td>${cell}</td>`).join('')}</tr>`
}

function showView(id) {
  view = id
  all('.content').forEach(el => el.hidden = el.id !== view)
  all('[data-view]').forEach(btn => btn.setAttribute('aria-pressed', btn.dataset.view === view))
}

function renderPlan(snapshot, plan, previous) {
  const { history } = snapshot
  const { slots, targets, trace, score: [covered, full, total] } = plan
  const limited = targets.indexOf(1)
  const split = slots[1].length === 2 && slots[1][1] - slots[1][0] > 1
  const captions = ['Six hours, three full runs', 'Maintenance costs one hour', 'Boreal withdraws its offer']
  const status = [
    'Atlas has used slot 1. The other five slots can still move.',
    split ? 'Boreal agrees to pause after slot 3 and finish in slot 5.' : 'Slot 4 is unavailable. The labs have four hours left to share.',
    'Slots 3 and 5 no longer work together for a full Boreal run.'
  ]
  get('caption').textContent = captions[stage]
  get('status').textContent = status[stage]
  get('next').innerHTML = ['Take slot 4 offline', 'Withdraw Boreal’s offer', 'Replay from start'][stage] + '<span aria-hidden="true">→</span>'
  get('slots').innerHTML = [1, 2, 3, 4, 5, 6].map(hour => {
    const owner = slots.findIndex(s => s.includes(hour))
    const name = names[owner] ?? 'Offline'
    const changed = previous && owner >= 0 && !previous.slots[owner].includes(hour)
    const tag = hour === 1 ? '<em>Used</em>' : changed ? '<em>New</em>' : ''
    return `<div class="slot ${name.toLowerCase()}"><small>0${hour}${tag}</small><strong>${name}</strong></div>`
  }).join('')
  get('metrics').innerHTML = `<span><strong>${covered}/3</strong> covered</span><span><strong>${full}</strong> full runs</span><span><strong>${total}</strong> history score</span><span>All confirmed</span>`
  get('labs').innerHTML = table(['Lab', 'Shortfalls', 'Slots', 'Result'], names.map((name, i) =>
    row([labName(i), history[i], slots[i].join(', '), levels[targets[i]]])))
  let explanation
  if (!stage) {
    explanation = ['Each lab has two back-to-back hours. All three can finish, so no one needs to give up a slot.',
      'Take slot 4 offline to see which lab settles for a limited demo. The scheduler will try to keep all three in the running.']
  } else {
    const winners = names.filter((_, i) => targets[i] === 2).join(' and ')
    const candidates = stage === 2 ? [0, 1] : [0, 1, 2]
    const tied = candidates.filter(i => history[i] === history[limited]).length > 1
    const first = stage === 2 ? 'Atlas and Boreal both need slot 2 to finish. Only one can take it. Cobalt can still finish in slots 5 and 6.' :
      'Five hours can cover all three labs, but only two can finish. The tie goes to the pair with more past shortfalls.'
    const second = tied ? `${winners} tie another pair at ${total}. The search keeps the first feasible pair in lab order. ${names[limited]} gets one hour.` :
      `${winners} have the highest combined history among feasible pairs (${history.filter((_, i) => i !== limited).join(' + ')} = ${total}). ${names[limited]} gets a limited result.`
    explanation = [first, second]
  }
  get('reason').innerHTML = explanation.map(s => `<p>${s}</p>`).join('')
  const positives = trace.filter(t => t.hours !== null).length
  get('summary').textContent = `${positives} offers, ${trace.length - positives} exhaustive replies. The three final confirmations are separate.`
  get('trace').innerHTML = table(['Lab', 'Target', 'Hours available to this lab', 'Reply'], trace.map(({ i, targets, query, hours }, j) => {
    const skipped = query.tried.length ? `<span class="note">Skip ${query.tried.map(s => '[' + s.join(', ') + ']').join(' ')}</span>` : ''
    const divider = j && trace[j - 1].targets.join() !== targets.join() ? 'separator ' : ''
    return row([labName(i), levels[query.target], query.pool.join(', ') + skipped, hours === null ? 'No options left' : hours.join(', ') || 'No slots'], divider + (hours === null ? 'reject' : ''))
  }))
}

function renderBenchmark(snapshot, plan, rules) {
  const { best, count, alternatives } = enumerate(snapshot, rules)
  const same = !compare(best, plan.score)
  const check = same ? 'Same score as exhaustive search' : 'Scores differ'
  const ranking = alternatives.map(({ full, prior }) => row([names.filter((_, i) => full[i]).join(' + '), prior]))
  get('oracle').innerHTML = `<p class="${same ? 'ok' : ''}">${check}</p>
    <p>The evaluator checked ${count.toLocaleString('en-US')} calendars, including idle hours. The best cover ${best[0]} labs and give ${best[1]} full runs. History breaks any remaining tie.</p>
    ${table(['Labs with full results', 'History score'], ranking)}
    <div class="note">Both scores use the same order: coverage, full runs, history. Negotiated (${plan.score.join(', ')}). Exhaustive (${best.join(', ')}).</div>`
  const facts = disclosure(snapshot, rules, plan.trace)
  const allCount = facts.reduce((sum, r) => sum + r.all, 0)
  const offered = plan.trace.filter(t => t.hours !== null).length
  const refusals = plan.trace.length - offered
  get('privacy').innerHTML = `<p>The scheduler received <strong>${offered} of ${allCount} useful offers</strong> and ${refusals} negative replies. How many of ${facts[0].total} possible scheduling rules still fit each lab’s answers?</p>
    ${table(['Lab', 'On demand', 'All offers'], facts.map((f, i) => row([labName(i), f.selective, f.complete])))}
    <div class="note">More possibilities mean more uncertainty. This test varies eligible hours and adjacency for this round alone. Even a negative reply can reveal a constraint.</div>`
}

async function run(nextStage, history = historyCounts) {
  const current = ++epoch
  const previous = nextStage === stage + 1 && history.join() === historyCounts.join() ? committed : null
  workers.forEach(w => w.close())
  workers = []
  committed = null
  const snapshot = { history, epoch: current, available: nextStage ? [1, 2, 3, 5, 6] : [1, 2, 3, 4, 5, 6] }
  const rules = scenario(nextStage)
  get('next').disabled = true
  get('error').hidden = true
  get('status').textContent = 'Checking offers with the three labs…'
  get('metrics').textContent = 'Pending confirmation'
  try {
    const round = rules.map(r => openLab(r, current))
    workers = round
    await Promise.all(round.map(w => w.ready))
    const plan = await negotiate(snapshot, (i, q) => round[i].ask(q))
    await confirmPlan(plan, snapshot, (i, q) => round[i].confirm(q))
    if (current !== epoch) return
    stage = nextStage
    historyCounts = history
    committed = plan
    all('[data-stage]').forEach(btn => {
      btn.setAttribute('aria-pressed', Number(btn.dataset.stage) === stage)
      btn.classList.toggle('past', Number(btn.dataset.stage) < stage)
    })
    renderPlan(snapshot, plan, previous)
    renderBenchmark(snapshot, plan, rules)
    showView(view)
  } catch (err) {
    if (current !== epoch) return
    get('error').hidden = false
    get('error').textContent = err.message + ' Reset to try again.'
    get('caption').textContent = 'No active plan'
    get('status').textContent = 'The round stopped before confirmation.'
    get('metrics').textContent = ''
    get('slots').replaceChildren()
    all('.content').forEach(el => el.hidden = true)
  } finally {
    if (current === epoch) {
      workers.forEach(w => w.close())
      workers = []
      get('next').disabled = !committed
    }
  }
}

document.querySelector('.ripple').innerHTML = Array.from({ length: 27 }, (_, i) =>
  `<i style="transform:rotate(${i * 3.3 - 36}deg)"></i>`).join('')
all('[data-view]').forEach(btn => btn.onclick = () => showView(btn.dataset.view))
all('[data-go]').forEach(btn => btn.onclick = () => {
  showView(btn.dataset.go)
  get(view).scrollIntoView({ behavior: 'smooth', block: 'nearest' })
})
all('[data-stage]').forEach(btn => btn.onclick = () => run(Number(btn.dataset.stage)))
get('next').onclick = () => run((stage + 1) % 3)
get('reset').onclick = () => {
  showView('schedule')
  run(0, [...initial])
}
get('adjust').onclick = () => {
  get('fields').innerHTML = names.map((name, i) =>
    `<label class="row">${labName(i)}<input type="number" required min="0" max="99" step="1" name="${name}" value="${historyCounts[i]}"></label>`).join('')
  get('history').showModal()
}
get('edit').onsubmit = event => {
  event.preventDefault()
  const data = new FormData(event.target)
  get('history').close()
  run(stage, names.map(n => Number(data.get(n))))
}
get('rules').onclick = () => get('about').showModal()
all('[data-close]').forEach(btn => btn.onclick = () => btn.closest('dialog').close())
showView('schedule')
run(0)
