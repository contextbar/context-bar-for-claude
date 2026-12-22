// Turns a reading into HTML: the slim bar and the Details panel.
// Everything that comes from claude.ai goes through esc().
globalThis.ContextBar = globalThis.ContextBar || {}
ContextBar.view = (() => {
  const { num, short, exact, esc, mins, resetsIn, usd } = ContextBar.util
  const { pricing } = ContextBar

  const PARTS = [
    { key: 'input', tiny: 'In', label: 'Input', color: '#3b82f6' },
    { key: 'output', tiny: 'Out', label: 'Output', color: '#f97316' },
    { key: 'cacheWrite', tiny: 'CW', label: 'Cache write', color: '#14b8a6' },
    { key: 'cacheRead', tiny: 'CR', label: 'Cache read', color: '#d99a1c' },
  ]
  const LEVEL_WORD = ['', 'Wrap up', 'Hand over now']
  const LEVEL_COLOR = ['#3b82f6', '#d9a441', '#e0726b']
  const limitColor = p => (p >= 90 ? '#ef4444' : p >= 70 ? '#f59e0b' : '#3b82f6')
  const SHOW_LIMIT_FROM = 70 // the weekly limit always shows, the others from this %

  const total = u => PARTS.reduce((sum, p) => sum + num(u[p.key]), 0)
  const dim = html => `<span class="cbar-dim">${html}</span>`
  const strong = html => `<span class="cbar-strong">${html}</span>`
  const line = (left, right) => `<div class="cbar-line"><span>${left}</span><span>${right}</span></div>`
  const note = html => `<div class="cbar-note">${html}</div>`
  const button = (action, label, title, cls = '') =>
    `<button class="cbar-btn ${cls}" data-act="${action}" title="${title}">${label}</button>`
  const SEP = '<div class="cbar-sep"></div>'

  // ---------- the slim bar ----------

  const bar = (t, d) => {
    const x = d.track
    const canHandOver = t.kind !== 'coord'
    const items = []
    const item = (html, title = '', cls = '') => items.push(`<span class="cbar-item ${cls}" title="${title}">${html}</span>`)

    if (x) {
      const start = `started at ${exact(x.base)}${x.baseEst ? ' (estimate)' : ''}`
      item(
        `<span class="cbar-num cbar-strong">${d.context ? '' : '≈ '}${short(x.used)}</span>` +
          (canHandOver ? dim(`/${short(x.handAt)}`) : '') +
          (d.context ? dim(`${Math.round((d.context.used / d.context.max) * 100)}%`) : ''),
        `Context ${exact(x.used)} tokens · ${start}${canHandOver ? ` · hand over at ${exact(x.handAt)}` : ''}`,
      )
      if (x.level) item(LEVEL_WORD[x.level], '', 'cbar-say')
      item(
        `${dim('idle')}<span class="cbar-num">${x.idleMs == null ? '?' : mins(x.idleMs)}</span>`,
        `Time since the last reply. Cache estimate: ${x.ttl} min`,
        `cbar-idle cbar-i${x.idleLevel}`,
      )
    } else if (t.kind !== 'limits') {
      item(
        '<span class="cbar-long">context: waiting for first reply</span><span class="cbar-short">context —</span>',
        `No context reading for ${esc(t.title)} yet. New threads show one after their first reply finishes.`,
        'cbar-dim',
      )
    }
    for (const l of d.limits) {
      const weekly = l.short === 'Week'
      if (!weekly && l.percent < SHOW_LIMIT_FROM) continue
      const color = l.percent >= SHOW_LIMIT_FROM ? limitColor(l.percent) : 'inherit'
      item(`${dim(esc(weekly ? 'Wk' : l.short))}<span class="cbar-num" style="color:${color}">${Math.round(l.percent)}%</span>`, esc(l.label))
    }
    if (!items.length) item('No usage reading yet', '', 'cbar-dim')
    const label = '<span class="cbar-long">Details</span><span class="cbar-short">⋯</span>'
    return `<div class="cbar-row cbar-one">${items.join('')}${button('open', label, 'Details (or type /usage)', 'cbar-push')}</div>`
  }

  // ---------- the Details panel, one function per section ----------

  const contextSection = (t, d) => {
    const x = d.track
    if (!x) return note(`Context: no reading for ${esc(t.title)} yet. Why: ${esc(d.why || 'waiting for the first reply')}.`)
    const max = d.context?.max
    const scale = max || Math.max(x.handAt * 1.25, x.used)
    const width = v => Math.min(100, (v / scale) * 100)
    const canHandOver = t.kind !== 'coord'
    const togo = x.above >= x.budget ? `${short(x.above - x.budget)} over` : `${short(x.budget - x.above)} to go`
    const facts = [
      `Started at ${x.baseEst ? '~' : ''}${short(x.base)}${x.baseEst ? ' (est.)' : ''}`,
      ...(canHandOver ? [`hand over at ${short(x.handAt)}`, togo] : []),
      ...(x.compacted ? ['compacted'] : []),
    ]
    return (
      line(
        `Context${x.level ? ` <span class="cbar-say">${LEVEL_WORD[x.level]}</span>` : ''}`,
        max ? `${short(x.used)} · ${Math.round((x.used / max) * 100)}% of ${short(max)}` : `≈ ${short(x.used)} tokens (estimate)`,
      ) +
      `<div class="cbar-big cbar-ticked"><i style="width:${width(x.used)}%;background:${LEVEL_COLOR[x.level]}"></i>` +
      `${canHandOver ? `<b style="left:${width(x.handAt)}%"></b>` : ''}</div>` +
      `<div class="cbar-sub">${dim(facts.join(' · '))}` +
      `${canHandOver ? button('budget', `+${short(x.budget)}`, 'How much a thread may grow before you hand over. Click to change', 'cbar-sm') : ''}</div>`
    )
  }

  const tokenSection = d => {
    if (!d.usage) return ''
    const sum = total(d.usage)
    const seg = p => `<i style="width:${d.usage[p.key] > 0 ? Math.max(0.6, (d.usage[p.key] / sum) * 100) : 0}%;background:${p.color}"></i>`
    const key = p => `<span><span class="cbar-dot" style="background:${p.color}"></span>${dim(p.label)} ${short(d.usage[p.key])}</span>`
    const last = d.track?.lastTurn
    return (
      line('Tokens', strong(short(sum))) +
      `<div class="cbar-big">${PARTS.map(seg).join('')}</div><div class="cbar-legend">${PARTS.map(key).join('')}</div>` +
      (last ? line('Last reply', `${strong(short(total(last)))} ${dim(`· ${PARTS.map(p => `${p.tiny} ${short(last[p.key])}`).join(' · ')}`)}`) : '')
    )
  }

  const valueSection = d => {
    if (!d.usage) return ''
    const size = d.track?.used
    const price = pricing.priceOf(d.model, size)
    if (!price) return ''
    const last = d.track?.lastTurn
    const past = d.past
    return (
      SEP +
      line(`API list-price value ${dim('· not what a subscription charges')}`, strong(`≈${usd(pricing.valueOf(d.usage, d.model, size))}`)) +
      (last ? line('· last reply', `≈${usd(pricing.valueOf(last, d.model, size))}`) : '') +
      (size ? line('· next message if the cache has expired', `≈${usd((size * price.cacheWrite) / 1e6)}`) : '') +
      (past?.rows ? line(`· today · last 7 days ${dim('(logged replies)')}`, `≈${usd(past.today)} · ≈${usd(past.week)}`) : '') +
      (past?.project
        ? line('· this project, 7 days', `≈${usd(past.project)} ${dim(`· project chat ${Math.round((past.projectChat / past.project) * 100)}%`)}`)
        : '')
    )
  }

  const idleSection = d => {
    const x = d.track
    if (!x) return ''
    const idle = x.idleMs == null ? 'unknown (no reply seen since this page opened)' : mins(x.idleMs)
    const state = x.idleMs == null ? '' : [' · cache warm', ' · cache cooling', ` · cache likely cold, next message re-writes ~${short(x.used)}`][x.idleLevel]
    return (
      SEP +
      `<div class="cbar-sub"><span><span class="cbar-idle cbar-i${x.idleLevel}">Idle ${idle}</span>${dim(state)}</span>` +
      `${button('ttl', `cache ${x.ttl}m`, 'Cache lifetime estimate. Click to switch between 5 and 60 minutes', 'cbar-sm')}</div>` +
      (x.lastGap
        ? note(`Last pause: ${x.lastGap.min} min, and the cache ${x.lastGap.cold ? 'had expired (the whole context was written again)' : 'was still warm'}.`)
        : '')
    )
  }

  const limitSection = d =>
    d.limits.length
      ? SEP +
        d.limits
          .map(l => {
            const r = l.resetsAt ? resetsIn(l.resetsAt) : ''
            return (
              line(`${esc(l.label)}${r ? ` ${dim(`· resets in ${r}`)}` : ''}`, `${Math.round(l.percent)}%`) +
              `<div class="cbar-big"><i style="width:${Math.min(100, l.percent)}%;background:${limitColor(l.percent)}"></i></div>`
            )
          })
          .join('')
      : ''

  const historySection = d =>
    `${SEP}<div class="cbar-sub">` +
    dim(d.historyOn ? 'History is on: one row per reply, kept in this browser' : 'History is off') +
    '<span class="cbar-btns">' +
    (d.historyOn ? button('export', 'Export CSV', 'Save the history as a .csv file', 'cbar-sm') + button('clear', 'Clear', 'Delete the saved history', 'cbar-sm') : '') +
    button('history', d.historyOn ? 'Turn off' : 'Turn on', 'Keep one row per finished reply: time, page title, model, tokens and limit %. Nothing leaves this browser', 'cbar-sm') +
    '</span></div>'

  const panel = (t, d) => {
    const foot = [d.model && `Model: ${esc(d.model)}`, d.via && `found via ${esc(d.via)}`, `v${esc(d.version)}`].filter(Boolean)
    return (
      `<div class="cbar-head"><span class="cbar-title">Usage · ${esc(t.title)}</span>${button('close', 'Dismiss', 'Back to the slim bar')}</div>` +
      (t.kind === 'limits' ? '' : contextSection(t, d)) +
      tokenSection(d) +
      (t.kind === 'chat' ? note('claude.ai doesn’t give normal chats token counts, so this is an estimate from the visible text.') : '') +
      valueSection(d) +
      idleSection(d) +
      limitSection(d) +
      historySection(d) +
      note(foot.join(' · '))
    )
  }

  return { bar, panel }
})()
