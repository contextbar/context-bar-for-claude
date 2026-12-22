// The hand-over warning and the cache timer.
//
// Every message re-reads the whole thread, so a long thread costs more per message.
// The tracker remembers how big a thread was when it started and warns once it has
// grown by a set budget. It also watches how long the thread has been idle, because
// a pause longer than the prompt cache's lifetime means the next message has to
// write the whole context again.
globalThis.ContextBar = globalThis.ContextBar || {}
ContextBar.tracker = (() => {
  const { store } = ContextBar
  const FIELDS = ['input', 'output', 'cacheWrite', 'cacheRead']

  // Threads start with the system prompt, tools and project files already loaded.
  // If the first reading is well above this, the bar was opened mid-thread, so the
  // start is a guess and is marked "est." in Details.
  const START_GUESS = { thread: 100000, coord: 100000, session: 30000, chat: 5000 }
  // A reading below this means the thread hasn't loaded yet. Never use it as the start.
  const MIN_START = { thread: 20000, coord: 20000, session: 5000, chat: 0 }
  const START_LEEWAY = 15000

  const BUDGETS = [80000, 100000, 120000, 150000]
  const DEFAULT_BUDGET = 120000
  const WARN_AT = 0.75 // share of the budget where "Wrap up" begins
  const SETTLE_MS = 45000 // a reply is over once the totals have been still this long
  const BLIND_MS = 120000 // longer than this between readings: activity was missed

  const budget = () => store.get('cbar-budget') ?? DEFAULT_BUDGET
  const nextBudget = () => store.set('cbar-budget', BUDGETS[(BUDGETS.indexOf(budget()) + 1) % BUDGETS.length])
  const cacheMinutes = kind => store.get(`cbar-ttl:${kind}`) ?? (kind === 'chat' ? 5 : 60)
  const toggleCacheMinutes = kind => store.set(`cbar-ttl:${kind}`, cacheMinutes(kind) === 60 ? 5 : 60)

  const lastSeen = new Map() // thread key -> when this page last had a reading
  const contextOf = d => d.context?.used ?? d.approx?.tokens ?? null
  const total = u => FIELDS.reduce((sum, k) => sum + u[k], 0)
  const percentOf = (d, short) => (d.limits || []).find(l => l.short === short)?.percent ?? ''

  /**
   * Takes a fresh reading `d` for target `t`, updates the thread's memory and
   * returns what the bar draws, or null when there is nothing to show yet.
   * `onReply` is called once per finished reply.
   */
  const track = (t, d, onReply, now = Date.now()) => {
    const used = contextOf(d)
    if (used == null) return null
    const key = `cbar-t:${t.key}`
    let s = { ...(store.get(key) || {}) }
    // Memory saved for a different session is about another thread: start again.
    if (d.sid && s.sid && s.sid !== d.sid) s = {}
    if (d.sid) s.sid = d.sid

    const blind = !lastSeen.has(key) || now - lastSeen.get(key) > BLIND_MS
    lastSeen.set(key, now)
    let changed = false

    if (s.base == null) {
      if (used < (MIN_START[t.kind] ?? 0)) return null
      const guess = START_GUESS[t.kind] ?? 30000
      const plausible = used <= guess + START_LEEWAY
      s.base = plausible ? used : guess
      s.baseEst = !plausible
      changed = true
    }

    // Compaction: context shrinks sharply. Keep counting from the original start.
    if (s.lastUsed != null && used < s.lastUsed * 0.7) s.compactedAt = now
    if (s.lastUsed !== used) {
      s.lastUsed = used
      changed = true
    }

    // Activity: the usage totals (or, in a normal chat, the size) moved.
    const sig = d.usage ? total(d.usage) : used
    if (s.sig == null) {
      s.sig = sig
      changed = true
    } else if (sig !== s.sig && blind) {
      // It moved while nobody was watching, so the last reply's time is unknown
      // and idle shows "?" until the next reply.
      Object.assign(s, { sig, lastChange: null, turn: null })
      changed = true
    } else if (sig !== s.sig) {
      if (!s.turn) {
        s.gapMs = s.lastChange ? now - s.lastChange : null
        s.turn = { input: 0, output: 0, cacheWrite: 0, cacheRead: 0, size: 0, h5: percentOf(d, '5h'), week: percentOf(d, 'Week') }
      } else s.turn = { ...s.turn }
      if (d.usage && s.parts) for (const k of FIELDS) s.turn[k] += Math.max(0, d.usage[k] - (s.parts[k] ?? 0))
      s.turn.size = used
      s.sig = sig
      s.lastChange = now
      changed = true
    }
    if (d.usage) s.parts = { ...d.usage }

    if (s.turn && s.lastChange && now - s.lastChange >= SETTLE_MS) {
      const cold = s.turn.cacheWrite >= 0.5 * s.turn.size
      s.lastTurn = { ...s.turn, at: s.lastChange }
      if (d.usage) {
        if (s.gapMs != null && s.gapMs >= 3 * 60000) s.lastGap = { min: Math.round(s.gapMs / 60000), cold }
        onReply?.({
          at: s.lastChange,
          where: t.kind,
          key: t.key,
          channel: t.channel || '',
          model: d.model || '',
          ...Object.fromEntries(FIELDS.map(k => [k, s.turn[k]])),
          context: used,
          gapMin: s.gapMs == null ? '' : Math.round(s.gapMs / 60000),
          cold: cold ? 1 : 0,
          h5Before: s.turn.h5,
          h5After: percentOf(d, '5h'),
          weekBefore: s.turn.week,
          weekAfter: percentOf(d, 'Week'),
        })
      }
      s.turn = null
      s.gapMs = null
      changed = true
    }

    if (changed || !s.seen || now - s.seen > 3600000) {
      s.seen = now
      store.set(key, s)
    }

    const b = budget()
    const above = Math.max(0, used - s.base)
    // A project chat can't be handed over (claude.ai summarises it), so it never warns.
    const level = t.kind === 'coord' ? 0 : above >= b ? 2 : above >= b * WARN_AT ? 1 : 0
    // 0 at "Wrap up", rising to 1 at "Hand over now". Drives how strong the tint is.
    const heat = level === 0 ? 0 : Math.min(1, (above - b * WARN_AT) / (b * (1 - WARN_AT)))
    const idleMs = s.lastChange ? now - s.lastChange : null
    const ttl = cacheMinutes(t.kind)
    const idleLevel = idleMs == null ? 0 : idleMs >= ttl * 60000 ? 2 : idleMs >= ttl * 48000 ? 1 : 0
    return {
      used, above, level, heat, idleMs, idleLevel, ttl,
      base: s.base,
      baseEst: s.baseEst,
      handAt: s.base + b,
      budget: b,
      lastTurn: s.lastTurn,
      lastGap: s.lastGap,
      compacted: !!s.compactedAt && now - s.compactedAt < 6 * 3600000,
    }
  }

  return { track, nextBudget, toggleCacheMinutes }
})()
