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
  const captions = ['Six hours, three full runs', 'Slot 4 is down for maintenance', 'Boreal needs two hours in a row']
  const status = [
    'Atlas has already used slot 1. The other five hours can still move.',
    split ? 'Boreal agrees to pause after slot 3 and finish in slot 5.' : 'Slot 4 is unavailable. The labs have four hours left to share.',
    'A break between slots 3 and 5 would force Boreal to start over.'
  ]
  get('caption').textContent = captions[stage]
  get('status').textContent = status[stage]
  get('next').innerHTML = ['Take slot 4 offline', split ? 'Withdraw Boreal’s offer' : 'Require consecutive hours', 'Replay from start'][stage] + '<span aria-hidden="true">→</span>'
  get('slots').innerHTML = [1, 2, 3, 4, 5, 6].map(hour => {
    const owner = slots.findIndex(s => s.includes(hour))
    const name = names[owner] ?? 'Offline'
    const prior = previous?.slots.findIndex(s => s.includes(hour)) ?? -1
    const changed = owner >= 0 && prior >= 0 && prior !== owner
    const tag = hour === 1 ? '<em>Used</em>' : changed ? `<em>Was ${names[prior]}</em>` : ''
    return `<div class="slot ${name.toLowerCase()}"><small>0${hour}${tag}</small><strong>${name}</strong></div>`
  }).join('')
  get('metrics').innerHTML = `<span><strong>${covered}/3</strong> covered</span><span><strong>${full}</strong> full runs</span><span><strong>${total}</strong> history score</span><span>All confirmed</span>`
  get('labs').innerHTML = table(['Lab', 'Shortfalls', 'Slots', 'Result'], names.map((name, i) =>
    row([labName(i), history[i], slots[i].join(', '), levels[targets[i]]])))
  let explanation
  if (!stage) {
    explanation = ['Two hours give each lab a full demo. One hour is enough to show a smaller result. Right now, all three labs can finish.',
      'Take slot 4 offline. Can Boreal still finish if it has to pause for an hour?']
  } else {
    const winners = names.filter((_, i) => targets[i] === 2).join(' and ')
    const candidates = stage === 2 ? [0, 1] : [0, 1, 2]
    const tied = candidates.filter(i => history[i] === history[limited]).length > 1
    const first = stage === 2 ? 'Atlas needs slot 2 to finish the run it started in slot 1. Boreal needs slots 2 and 3. Either way, Cobalt can finish in 5 and 6.' :
      'Five hours can give everyone a demo, but only two labs can finish. Any pair could do it, so past shortfalls decide who gets both hours.'
    const winner = limited === 0 ? 1 : 0
    const past = i => history[i] === 1 ? 'one past shortfall' : history[i] + ' past shortfalls'
    let second
    if (tied) {
      second = `More than one pair scores ${total}. The scheduler checks Atlas, Boreal, then Cobalt and keeps the first pair that fits. ${winners} finish.`
    } else if (stage === 2) {
      second = `${names[winner]} gets slot 2 with ${past(winner)}, compared with ${history[limited]} for ${names[limited]}. ${names[limited]} still has one hour for a smaller demo.`
    } else {
      second = `${winners} have ${total} past shortfalls between them, the most of any pair. ${names[limited]} gets one hour this time.`
    }
    explanation = [first, second]
  }
  get('reason').innerHTML = explanation.map(s => `<p>${s}</p>`).join('')
  const backtracks = trace.some(t => t.hours === null)
  get('summary').textContent = backtracks
    ? `Boreal can’t finish without slot 2. Atlas can’t offer another pair either. The scheduler tries again with a one-hour demo for ${names[limited]}.`
    : 'The first three offers fit together. The scheduler started with the best possible score, so it can stop here.'
  get('trace').innerHTML = table(['Lab', 'Goal', 'Slots offered', 'Lab’s reply'], trace.map(({ i, targets, query, hours }, j) => {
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
    <p>The evaluator checked ${count.toLocaleString('en-US')} calendars, including idle hours. The best plans give ${best[0]} labs a result and ${best[1]} a full run. The history score adds up the past shortfalls of the labs that finish.</p>
    ${table(['Labs with full results', 'History score'], ranking)}
    <div class="note">Both scores use the same order: coverage, full runs, history. Negotiated (${plan.score.join(', ')}). Exhaustive (${best.join(', ')}).</div>`
  const facts = disclosure(snapshot, rules, plan.trace)
  const allCount = facts.reduce((sum, r) => sum + r.all, 0)
  const offered = plan.trace.filter(t => t.hours !== null).length
  const refusals = plan.trace.length - offered
  get('privacy').innerHTML = `<p>The scheduler received <strong>${offered} of ${allCount} useful offers</strong> and ${refusals} negative replies. How many of ${facts[0].total} possible scheduling rules still fit each lab’s answers?</p>
    ${table(['Lab', 'On demand', 'All offers'], facts.map((f, i) => row([labName(i), f.selective, f.complete])))}
    <div class="note">Each possibility combines a set of usable hours with a rule about needing consecutive hours. A higher count leaves more room for doubt. <a href="paper.html#disclosure">How we counted</a></div>`
}

async function run(nextStage, history = historyCounts) {
  const current = ++epoch
  const previous = nextStage === stage + 1 || (stage === nextStage && history.join() !== historyCounts.join()) ? committed : null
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
run(location.hash === '#withdrawal' ? 2 : 0)
if (location.hash === '#explanation') get('about').showModal()
