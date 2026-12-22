// Runs in the page's own world at document_start.
//
// Why it exists: the bar needs to know which Claude Code session belongs to the
// project thread on screen. claude.ai's usage list only covers a project's 50
// busiest threads, so for the rest the bar watches which session ids the page
// itself asks for while that thread is open.
//
// What it reads:
//   * the addresses of the page's own requests under /v1/code/ (never the headers)
//   * the replies of the few addresses in LOOKUP below, to find ids
// What it passes on: session ids and thread ids. Nothing else leaves this file.
// It never touches normal chat requests, and never changes or delays a request.
;(() => {
  if (window.__contextBarHook) return
  window.__contextBarHook = true

  const SESSION = /^(cse|session)_[A-Za-z0-9]{16,}$/
  const THREAD = /^cmsg_[A-Za-z0-9]+$/
  const LOOKUP = /^\/v1\/code\/(sessions(\/[^/]+)?|channels(\/[^/]+(\/(usage|threads(\/[^/]+)?))?)?)\/?$/

  // The page writes a session as "session_X", the usage list writes "cse_X".
  const norm = id => id.replace(/^session_/, 'cse_')
  const threadIn = text => (String(text).match(/cmsg_[A-Za-z0-9]+/) || [])[0] || ''
  const openThread = () => new URLSearchParams(location.search).get('thread') || ''

  const pairs = {} // thread -> session, stated outright by claude.ai
  const seen = new Map() // session -> { last, threads: { thread: score } }

  const post = msg => {
    try {
      window.postMessage(msg, location.origin)
    } catch {}
  }
  const sendPairs = () => post({ tag: 'cbar-pairs', pairs: Object.entries(pairs).map(([thread, sid]) => ({ thread, sid })) })
  const sendSeen = () => post({ tag: 'cbar-seen', sessions: [...seen].map(([sid, s]) => ({ sid, ...s })) })
  let timer = 0
  const sendSoon = () => {
    clearTimeout(timer)
    timer = setTimeout(sendSeen, 1500)
  }

  // A request that names the thread scores 3. One made while it is open scores 1.
  const score = (id, thread, points) => {
    const sid = norm(id)
    const s = seen.get(sid) || { last: 0, threads: {} }
    s.last = Date.now()
    if (thread) s.threads[thread] = (s.threads[thread] || 0) + points
    seen.set(sid, s)
  }

  const noteUrl = path => {
    const ids = path.match(/(?:cse|session)_[A-Za-z0-9]{16,}/g)
    if (!ids) return
    const thread = threadIn(path)
    for (const id of ids) thread ? score(id, thread, 3) : score(id, openThread(), 1)
    sendSoon()
  }

  const scan = (v, urlThread, depth = 0) => {
    if (!v || typeof v !== 'object' || depth > 12) return
    if (Array.isArray(v)) return v.forEach(x => scan(x, urlThread, depth + 1))
    const own = k => (Object.prototype.hasOwnProperty.call(v, k) ? v[k] : null)
    const sid = own('session_id') ?? own('sessionId') ?? (SESSION.test(own('id') || '') ? v.id : null)
    const thread = own('thread_root_id') ?? own('threadRootId') ?? own('thread_ts') ?? own('root_message_id') ?? own('thread_id')
    if (SESSION.test(sid || '') && THREAD.test(thread || '')) pairs[thread] = norm(sid)
    for (const k in v) {
      if (typeof v[k] === 'string' && SESSION.test(v[k])) score(v[k], urlThread, 3)
      else if (typeof v[k] === 'object') scan(v[k], urlThread, depth + 1)
    }
  }

  const pathOf = url => {
    try {
      const u = new URL(url, location.href)
      return u.origin === location.origin && u.pathname.startsWith('/v1/code/') ? u.pathname : null
    } catch {
      return null
    }
  }
  const isJson = type => /application\/json/i.test(type || '')
  const look = (path, text) => {
    try {
      const before = JSON.stringify(pairs)
      scan(JSON.parse(text), threadIn(path))
      if (JSON.stringify(pairs) !== before) sendPairs()
      sendSoon()
    } catch {}
  }

  const realFetch = window.fetch
  window.fetch = function (...args) {
    const reply = realFetch.apply(this, args)
    try {
      const path = pathOf(typeof args[0] === 'string' ? args[0] : args[0]?.url ?? args[0]?.href)
      if (path) {
        noteUrl(path)
        if (LOOKUP.test(path)) {
          reply.then(
            r => {
              if (r.ok && isJson(r.headers.get('content-type'))) r.clone().text().then(text => look(path, text), () => {})
            },
            () => {},
          )
        }
      }
    } catch {}
    return reply
  }

  const realOpen = XMLHttpRequest.prototype.open
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    try {
      const path = pathOf(url)
      if (path) {
        noteUrl(path)
        if (LOOKUP.test(path)) {
          this.addEventListener('load', () => {
            try {
              const readable = this.responseType === '' || this.responseType === 'text'
              if (readable && this.status < 400 && isJson(this.getResponseHeader('content-type'))) look(path, this.responseText)
            } catch {}
          })
        }
      }
    } catch {}
    return realOpen.call(this, method, url, ...rest)
  }

  // The bar's own scripts start later and ask for everything seen so far.
  window.addEventListener('message', e => {
    if (e.source === window && e.data?.tag === 'cbar-hello') {
      sendPairs()
      sendSeen()
    }
  })
})()
