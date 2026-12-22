// Everything that knows how claude.ai works: its addresses, reply shapes and page
// markup. These are not official APIs, so a claude.ai update can break them.
// If the bar stops showing numbers, the fix almost always belongs in this file.
//
// It only makes GET requests to claude.ai with the sign-in the page already has.
// It never sends a message to a model, so it uses none of your limits.
globalThis.ContextBar = globalThis.ContextBar || {}
ContextBar.api = (() => {
  const { store } = ContextBar
  const { num } = ContextBar.util
  const HEADERS = { 'anthropic-version': '2023-06-01' }

  // ---------- requests, cached so claude.ai is asked gently ----------

  const cache = new Map()
  const getJSON = (url, headers, keepMs = 20000) => {
    const hit = cache.get(url)
    if (hit && Date.now() - hit.at < keepMs) return hit.promise
    for (const [k, v] of cache) if (Date.now() - v.at > 120000) cache.delete(k)
    const promise = fetch(url, { credentials: 'include', headers })
      .then(r => (r.ok ? r.json() : null))
      .then(j => j?.response_shape ?? j)
      .catch(() => null)
    cache.set(url, { at: Date.now(), promise })
    return promise
  }

  const orgId = () => {
    const m = document.cookie.match(/(?:^|;\s*)lastActiveOrg=([^;]+)/)
    return m ? decodeURIComponent(m[1]) : null
  }

  // ---------- plan limits ----------

  const parseLimits = j => {
    if (!j) return []
    if (Array.isArray(j.limits) && j.limits.length) {
      return j.limits.map(l => {
        const base = { percent: num(l.percent), resetsAt: l.resets_at }
        if (l.kind === 'session') return { ...base, label: '5-hour limit', short: '5h' }
        if (l.kind === 'weekly_all') return { ...base, label: 'Weekly · all models', short: 'Week' }
        const name = l.scope?.model?.display_name ?? l.scope?.surface ?? (l.kind === 'weekly_scoped' ? 'scoped' : l.kind)
        return { ...base, label: `Weekly · ${name}`, short: `Week ${name}` }
      })
    }
    const out = []
    if (j.five_hour) out.push({ label: '5-hour limit', short: '5h', percent: num(j.five_hour.utilization), resetsAt: j.five_hour.resets_at })
    if (j.seven_day) out.push({ label: 'Weekly · all models', short: 'Week', percent: num(j.seven_day.utilization), resetsAt: j.seven_day.resets_at })
    return out
  }
  const loadLimits = async () => {
    const org = orgId()
    return org ? parseLimits(await getJSON(`/api/organizations/${org}/usage`, undefined, 60000)) : []
  }

  // ---------- Claude Code sessions and project threads (exact numbers) ----------

  const parseUsage = u =>
    u && {
      input: num(u.input_tokens),
      output: num(u.output_tokens),
      cacheWrite: num(u.cache_write_tokens ?? u.cache_creation_input_tokens),
      cacheRead: num(u.cache_read_tokens ?? u.cache_read_input_tokens),
    }
  const parseSession = body => {
    if (!body) return {}
    const meta = body.external_metadata || {}
    const ctx = meta.context_usage
    return {
      raw: JSON.stringify(body),
      title: typeof body.title === 'string' ? body.title : '',
      context: ctx && num(ctx.max_tokens) > 0 ? { used: num(ctx.used_tokens), max: num(ctx.max_tokens) } : null,
      usage: parseUsage(meta.usage),
      model: meta.last_served_model || meta.model || null,
    }
  }
  const loadSession = async sid => parseSession(await getJSON(`/v1/code/sessions/${sid}?omit_bound_device=true`, HEADERS))

  // ---------- normal chats (estimate only) ----------

  // claude.ai gives the page no token counts for a normal chat, so this adds up the
  // text of the branch on screen and assumes about 4 characters per token.
  const estimateChat = c => {
    if (!c || !Array.isArray(c.chat_messages)) return null
    const byId = new Map(c.chat_messages.map(m => [m.uuid, m]))
    const seen = new Set()
    let m = byId.get(c.current_leaf_message_uuid) ?? c.chat_messages.at(-1)
    let chars = 0
    while (m && !seen.has(m.uuid)) {
      seen.add(m.uuid)
      const content = m.content ?? []
      for (const b of content) {
        if (typeof b.text === 'string') chars += b.text.length
        else if (b.input) chars += JSON.stringify(b.input).length
        else if (Array.isArray(b.content)) for (const x of b.content) chars += typeof x.text === 'string' ? x.text.length : 0
      }
      if (!content.length && typeof m.text === 'string') chars += m.text.length
      for (const a of m.attachments ?? []) chars += String(a.extracted_content ?? '').length
      m = byId.get(m.parent_message_uuid)
    }
    return { tokens: Math.round(chars / 4), model: c.model ?? null }
  }
  const loadChat = async chat => {
    const org = orgId()
    if (!org) return null
    return estimateChat(await getJSON(`/api/organizations/${org}/chat_conversations/${chat}?tree=True&rendering_mode=messages&render_all_tools=true`, undefined, 60000))
  }

  // ---------- which project is this? ----------

  // Some project tabs carry a temporary id (chan_pending_…) that the usage address
  // rejects. A thread id is "cmsg_" + the project id's 24 characters + more, so the
  // real id can be read from the open thread or any thread link on the page.
  const channelFromThread = text => {
    const m = String(text || '').match(/cmsg_([A-Za-z0-9]{24})/)
    return m ? `chan_${m[1]}` : null
  }
  const realIds = new Map()
  const realChannel = t => {
    if (!t.channel.startsWith('chan_pending_')) return t.channel
    let id = channelFromThread(t.thread) || realIds.get(t.channel)
    if (!id) for (const a of document.querySelectorAll('[href*="cmsg_"]')) if ((id = channelFromThread(a.getAttribute('href')))) break
    if (id) realIds.set(t.channel, id)
    return id || t.channel
  }

  // ---------- which session is this thread? ----------
  // In order, first hit wins. The first four are exact:
  //   saved       a pair seen before (a thread's session never changes)
  //   page data   a pair page-hook.js found in claude.ai's own replies (then saved)
  //   list        the project's usage list, which covers its 50 busiest threads
  //   check       load the sessions the page asked for; one that names this thread is it
  //   unconfirmed a clear favourite by page-hook.js's score (never saved)
  //   typing box  the id on the typing box, unless it is the project chat's
  // Details shows which one won, or why none did.

  const PAIRS = 'cbar-pairs'
  const SESSION = /^cse_[A-Za-z0-9]+$/
  const THREAD = /^cmsg_[A-Za-z0-9]+$/
  const seen = new Map() // session -> { last, threads } from page-hook.js
  const missed = new Map() // "thread|session" checked recently and not a match

  const pairs = () => store.get(PAIRS) || {}
  const savePairs = (list, via) => {
    const next = { ...pairs() }
    let changed = false
    for (const { thread, sid } of list) {
      if (!SESSION.test(sid || '') || !THREAD.test(thread || '') || next[thread]?.sid === sid) continue
      next[thread] = { sid, via }
      changed = true
    }
    if (changed) store.set(PAIRS, next)
  }
  const dropPair = thread => {
    const next = { ...pairs() }
    delete next[thread]
    store.set(PAIRS, next)
  }

  const listen = () => {
    window.addEventListener('message', e => {
      if (e.source !== window || e.origin !== location.origin) return
      const d = e.data
      if (d?.tag === 'cbar-pairs' && Array.isArray(d.pairs)) store.ready.then(() => savePairs(d.pairs.filter(Boolean), 'page data'))
      if (d?.tag === 'cbar-seen' && Array.isArray(d.sessions)) {
        for (const s of d.sessions) if (SESSION.test(s?.sid || '')) seen.set(s.sid, { last: +s.last || 0, threads: s.threads || {} })
      }
    })
    store.ready.then(() => window.postMessage({ tag: 'cbar-hello' }, location.origin))
  }

  const isProjectChat = title => /^project coordinator/i.test(title || '')

  const findProjectChat = async (t, list) => {
    const s = list?.channel_session
    if (s?.session_id) return { sid: s.session_id, via: 'project list', fallback: s.usage }
    if (t.sid) {
      const got = await loadSession(t.sid)
      if (isProjectChat(got.title)) return { sid: t.sid, via: 'typing box', got }
    }
    return { why: list ? 'the project list has no project-chat session' : 'the project list could not be loaded' }
  }

  const findThread = async (t, list) => {
    const chatSid = list?.channel_session?.session_id ?? null
    const top = list?.top_sessions ?? []
    savePairs(top.map(x => ({ thread: x.thread_root_id, sid: x.session_id })), 'project list')

    const saved = pairs()[t.thread]
    if (saved) {
      const got = await loadSession(saved.sid)
      if (saved.sid !== chatSid && !isProjectChat(got.title)) {
        return { sid: saved.sid, via: saved.via, got, fallback: top.find(x => x.session_id === saved.sid)?.usage }
      }
      dropPair(t.thread) // a thread can't be the project chat
    }

    const taken = new Set([chatSid, ...top.map(x => x.session_id), ...Object.values(pairs()).map(x => x.sid)])
    const score = sid => seen.get(sid)?.threads[t.thread] || 0
    const ranked = [...seen.keys()].filter(sid => !taken.has(sid)).sort((a, b) => score(b) - score(a) || seen.get(b).last - seen.get(a).last)

    let checked = 0
    for (const sid of new Set([t.sid, ...ranked])) {
      const key = `${t.thread}|${sid}`
      if (!sid || taken.has(sid) || Date.now() - (missed.get(key) || 0) < 120000) continue
      if (++checked > 25) break
      const got = await loadSession(sid)
      if (got.raw?.includes(t.thread) && !isProjectChat(got.title)) {
        savePairs([{ thread: t.thread, sid }], 'session check')
        return { sid, via: 'session check', got }
      }
      missed.set(key, Date.now())
    }

    const [first, second] = ranked
    if (first && score(first) >= 3 && score(first) >= 2 * score(second)) {
      const got = await loadSession(first)
      if (!isProjectChat(got.title) && (got.context || got.usage)) return { sid: first, via: 'best match, unconfirmed', got }
    }

    if (t.sid && !taken.has(t.sid)) {
      const got = await loadSession(t.sid)
      if (got.raw && !isProjectChat(got.title)) return { sid: t.sid, via: 'typing box', got }
    }
    return {
      why: `not in the project list (${list ? `${top.length} of the busiest threads` : 'list failed'}), ${seen.size} session ids seen on the page, ${checked} checked`,
    }
  }

  // ---------- one reading for one typing box ----------

  const load = async t => {
    const out = { limits: await loadLimits() }
    if (t.kind === 'chat') {
      out.approx = await loadChat(t.chat)
      out.model = out.approx?.model
    } else if (t.kind === 'session') {
      Object.assign(out, await loadSession(t.session))
    } else if (t.kind === 'thread' || t.kind === 'coord') {
      const channel = realChannel(t)
      out.channel = channel
      const list = channel.startsWith('chan_pending_') ? null : await getJSON(`/v1/code/channels/${channel}/usage?top_limit=50`, HEADERS)
      const found = await (t.kind === 'coord' ? findProjectChat(t, list) : findThread(t, list))
      out.via = found.via
      out.why = found.why
      if (found.sid) {
        Object.assign(out, found.got || (await loadSession(found.sid)))
        out.sid = found.sid
        out.usage ||= parseUsage(found.fallback)
        if (!out.context && !out.usage) out.why = 'claude.ai returned no numbers for this session yet'
      }
    }
    delete out.raw
    return out
  }

  // ---------- the page's markup ----------

  const EDITOR = '.ProseMirror'
  const findEditors = () =>
    [...document.querySelectorAll(`${EDITOR}[contenteditable="true"]`)].filter(e => {
      const r = e.getBoundingClientRect()
      return r.width > 150 && r.height > 0 && r.bottom > 0 && r.top < innerHeight
    })

  /** What the typing box is for: a chat, a Code session, a project chat or a thread. */
  const targetFor = (editor, editors) => {
    const path = location.pathname
    let m
    if ((m = path.match(/^\/code\/project\/([^/?#]+)/))) {
      const channel = m[1]
      const thread = new URLSearchParams(location.search).get('thread')
      const label = (editor.getAttribute('aria-label') || '').toLowerCase()
      const left = editor.getBoundingClientRect().left
      const rightmost = editors.length > 1 && editors.every(e => e === editor || e.getBoundingClientRect().left <= left)
      const isThread = thread && (label.includes('reply') || rightmost || (editors.length === 1 && !label.includes('prompt')))
      // The session id sits on the composer, which may wrap the editor or sit beside it.
      const tagged = [...document.querySelectorAll('[data-session-id]')]
      const near =
        editor.closest('[data-session-id]') ||
        tagged.find(el => editor.contains(el) || el.parentElement?.contains(editor)) ||
        (tagged.length === 1 ? tagged[0] : null)
      const sid = near?.dataset.sessionId.replace(/^session_/, 'cse_') || null
      return isThread
        ? { kind: 'thread', channel, thread, sid, key: `thread:${thread}`, title: 'this thread' }
        : { kind: 'coord', channel, sid, key: `coord:${channel}`, title: 'project chat' }
    }
    if ((m = path.match(/^\/code\/(session_[A-Za-z0-9]+)/))) return { kind: 'session', session: m[1], key: `session:${m[1]}`, title: 'this session' }
    if ((m = path.match(/^\/chat\/([0-9a-f-]{36})/i))) return { kind: 'chat', chat: m[1], key: `chat:${m[1]}`, title: 'this chat' }
    return { kind: 'limits', key: 'limits', title: 'your plan' }
  }

  /** The rounded box the typing area sits in, so the bar lines up with it. */
  const composerBox = editor => {
    const er = editor.getBoundingClientRect()
    let best = editor
    let el = editor.parentElement
    for (let i = 0; el && i < 10; i++, el = el.parentElement) {
      const r = el.getBoundingClientRect()
      if (r.width > er.width + 160 || r.height > 420) break
      const cs = getComputedStyle(el)
      const filled = cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent'
      if ((filled || parseFloat(cs.borderTopWidth) > 0) && parseFloat(cs.borderTopLeftRadius) >= 8) best = el
    }
    return best
  }

  return { EDITOR, load, listen, findEditors, targetFor, composerBox, parseLimits, parseSession, estimateChat, channelFromThread }
})()
