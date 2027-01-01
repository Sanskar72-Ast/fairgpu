function makeAgent(eligible, consecutive, locked) {
  const valid = hours => hours.every(h => eligible.includes(h)) &&
    (hours.length < 2 || !consecutive || hours.some(h => hours.includes(h + 1)))

  function offers(target, pool) {
    if (target === 0) return locked ? [] : [[]]
    if (target === 1) return locked ? [[1]] : pool.filter(h => valid([h])).map(h => [h])
    const pairs = []
    for (const [j, first] of pool.entries()) {
      for (const second of pool.slice(j + 1)) {
        if (!valid([first, second])) continue
        if (!locked || first === 1) pairs.push([first, second])
        else if (!valid([1, first]) && !valid([1, second])) pairs.push([1, first, second])
      }
    }
    return pairs
  }

  function answer({ target, pool, tried }) {
    return offers(target, pool).find(hours => !tried.some(old => old.join() === hours.join())) ?? null
  }

  function confirm({ target, hours }) {
    return valid(hours) && (!locked || hours.includes(1)) && Math.min(2, hours.length) === target
  }

  return { answer, confirm, offers }
}

function labWorker() {
  let lab
  let version
  self.onmessage = ({ data }) => {
    const { id, epoch, type, payload } = data
    let result
    if (type === 'init') {
      lab = makeAgent(payload.hours, payload.consecutive, payload.locked)
      version = epoch
      result = true
    } else if (epoch !== version) return
    else if (type === 'ask') result = lab.answer(payload)
    else if (type === 'confirm') result = lab.confirm(payload)
    else return
    self.postMessage({ id, epoch, result })
  }
}

function openLab(rules, epoch) {
  const file = new Blob([makeAgent.toString(), '\n(', labWorker.toString(), ')()'], { type: 'text/javascript' })
  const url = URL.createObjectURL(file)
  const worker = new Worker(url)
  URL.revokeObjectURL(url)
  let id = 0
  const pending = new Map()

  function send(type, payload) {
    return new Promise((resolve, reject) => {
      const current = ++id
      const timer = setTimeout(() => {
        pending.delete(current)
        reject(new Error('A lab did not respond in time.'))
      }, 5000)
      pending.set(current, { resolve, reject, timer })
      worker.postMessage({ id: current, epoch, type, payload })
    })
  }

  worker.onmessage = ({ data }) => {
    const item = pending.get(data.id)
    if (!item || data.epoch !== epoch) return
    clearTimeout(item.timer)
    pending.delete(data.id)
    item.resolve(data.result)
  }

  function close() {
    worker.terminate()
    for (const { reject, timer } of pending.values()) {
      clearTimeout(timer)
      reject(new Error('The round was cancelled.'))
    }
    pending.clear()
  }

  worker.onerror = close
  return { ready: send('init', rules), ask: q => send('ask', q), confirm: q => send('confirm', q), close }
}
