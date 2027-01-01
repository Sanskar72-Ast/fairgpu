function scenario(stage) {
  return [
    { hours: [1, 2, 3], consecutive: true, locked: true },
    { hours: [2, 3, 4, 5], consecutive: stage === 2, locked: false },
    { hours: [4, 5, 6], consecutive: true, locked: false }
  ]
}

function enumerate({ available, history }, rules) {
  const open = available.filter(h => h !== 1)
  const best = [-1, -1, -1]
  const alternatives = new Map()
  const count = 4 ** open.length
  for (let n = 0; n < count; n++) {
    const used = [[1], [], []]
    open.forEach((hour, j) => {
      const i = Math.floor(n / 4 ** j) % 4
      if (i !== 3 && rules[i].hours.includes(hour)) used[i].push(hour)
    })
    const full = used.map((hours, i) => hours.length > 1 &&
      (!rules[i].consecutive || hours.some((h, j) => h - hours[j - 1] === 1)))
    const covered = used.filter(hours => hours.length > 0).length
    const completed = full.filter(Boolean).length
    const prior = history.reduce((sum, h, i) => sum + h * Number(full[i]), 0)
    if (covered === 3 && completed >= 2) alternatives.set(full.join(), { full, prior, completed })
    if (covered > best[0] || (covered === best[0] && (completed > best[1] ||
        (completed === best[1] && prior > best[2])))) {
      best.splice(0, 3, covered, completed, prior)
    }
  }
  return { best, count, alternatives: [...alternatives.values()].filter(a => a.completed === best[1]).sort((a, b) => b.prior - a.prior) }
}

function disclosure(snapshot, rules, trace) {
  const open = snapshot.available.filter(h => h !== 1)
  return rules.map(({ hours, consecutive, locked }, i) => {
    const pool = locked ? snapshot.available : open
    const catalogue = a => [1, 2].flatMap(target => a.offers(target, pool))
    const all = catalogue(makeAgent(hours, consecutive, locked))
    const replies = trace.filter(t => t.i === i)
    let selective = 0
    let complete = 0
    for (let mask = 0; mask < 2 ** open.length; mask++) {
      const allowed = open.filter((_, j) => mask & (1 << j))
      if (locked) allowed.unshift(1)
      for (const adjacent of [true, false]) {
        const agent = makeAgent(allowed, adjacent, locked)
        if (replies.every(r => JSON.stringify(agent.answer(r.query)) === JSON.stringify(r.hours))) selective++
        if (JSON.stringify(catalogue(agent)) === JSON.stringify(all)) complete++
      }
    }
    return { all: all.length, selective, complete, total: 2 ** (open.length + 1) }
  })
}
