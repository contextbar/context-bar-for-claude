// Optional history: one row per finished reply. Off until the person turns it on
// in Details. Rows stay in this browser until they are exported or cleared.
globalThis.ContextBar = globalThis.ContextBar || {}
ContextBar.history = (() => {
  const { store, pricing } = ContextBar
  const KEEP = 365 * 86400000
  const WEEK = 7 * 86400000
  const FLAG = 'cbar-history-on'
  const PREFIX = store.HISTORY

  const isOn = () => store.get(FLAG) === true
  const all = () =>
    new Promise(resolve => {
      if (!store.area) return resolve([])
      store.area.get(null, o =>
        resolve(Object.entries(o || {}).filter(([k, v]) => k.startsWith(PREFIX) && v && v.at).sort((a, b) => a[1].at - b[1].at)),
      )
    })

  let cached = { at: 0 }
  const prune = async () => {
    const drop = (await all()).filter(([, r]) => r.at < Date.now() - KEEP).map(([k]) => k)
    if (drop.length) store.area.remove(drop)
  }
  const setOn = on => {
    store.set(FLAG, !!on)
    cached = { at: 0 }
    if (on) prune()
  }

  const add = row => {
    if (!isOn() || !store.area) return
    cached = { at: 0 }
    const value = pricing.valueOf(row, row.model, row.context)
    const page = document.title.replace(/^\u{1F534} /u, '').slice(0, 80)
    store.area.set({ [`${PREFIX}${row.at}:${row.key}`]: { ...row, page, apiUsd: value == null ? '' : Math.round(value * 1e4) / 1e4 } })
  }

  const clear = async () => {
    const rows = await all()
    if (rows.length) store.area.remove(rows.map(([k]) => k))
    cached = { at: 0 }
    return rows.length
  }

  /** Today (local time), the last 7 days, and one project over 7 days. */
  const sums = async channel => {
    if (!isOn()) return null
    if (cached.channel === channel && Date.now() - cached.at < 60000) return cached.value
    const now = Date.now()
    const midnight = new Date().setHours(0, 0, 0, 0)
    const value = { rows: 0, today: 0, week: 0, project: 0, projectChat: 0 }
    for (const [, r] of await all()) {
      if (now - r.at > WEEK) continue
      const v = Number(r.apiUsd) || 0
      value.rows++
      value.week += v
      if (r.at >= midnight) value.today += v
      if (channel && r.channel === channel) {
        value.project += v
        if (r.where === 'coord') value.projectChat += v
      }
    }
    cached = { at: now, channel, value }
    return value
  }

  const COLS = ['time', 'where', 'page', 'model', 'thread', 'input', 'output', 'cacheWrite', 'cacheRead', 'context', 'gapMin', 'cold', 'apiUsd', 'h5Before', 'h5After', 'weekBefore', 'weekAfter']
  const localTime = ms => {
    const d = new Date(ms)
    return new Date(ms - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace('T', ' ')
  }
  const cell = v => {
    let x = v == null ? '' : String(v)
    // Page titles are free text: stop a spreadsheet from running one as a formula.
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(x)) x = `'${x}`
    return /[",\r\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x
  }
  const toCsv = rows =>
    [COLS.join(','), ...rows.map(r => COLS.map(c => cell({ ...r, time: localTime(r.at), thread: r.key }[c])).join(','))].join('\r\n')

  const exportCsv = async () => {
    const rows = (await all()).map(([, r]) => r)
    const a = document.createElement('a')
    // The first character tells Excel the file is UTF-8.
    a.href = URL.createObjectURL(new Blob(['\ufeff' + toCsv(rows)], { type: 'text/csv' }))
    a.download = `context-bar-history-${localTime(Date.now()).slice(0, 10)}.csv`
    document.body.appendChild(a)
    a.click()
    setTimeout(() => (URL.revokeObjectURL(a.href), a.remove()), 5000)
    return rows.length
  }

  store.ready.then(() => isOn() && prune())
  return { isOn, setOn, add, clear, sums, toCsv, exportCsv }
})()
