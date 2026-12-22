// A tiny stand-in for claude.ai, so the bar can be run, changed and photographed
// without an account. Every number here is invented.
//
//   npm run demo    then open the address it prints
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const PROJECT = 'chan_01DEMODEMODEMODEMODEMO00'
export const THREAD = 'cmsg_01DEMODEMODEMODEMODEMO00THREAD'
const SESSION = 'cse_01DEMODEMODEMOTHREAD0'
const CHAT = '00000000-0000-4000-8000-000000000000'

export const PAGES = {
  thread: `/code/project/${PROJECT}?thread=${THREAD}`,
  session: '/code/session_01DEMODEMODEMOSESSION',
  chat: `/chat/${CHAT}`,
}

// Changed by the buttons on the demo page, or with /demo/set?used=231000
const start = { used: 141200, input: 9400, output: 62800, cacheWrite: 284000, cacheRead: 4310000, h5: 38, week: 61 }
export const state = { ...start }

const inHours = h => new Date(Date.now() + h * 3600000).toISOString()
const usage = () => ({
  input_tokens: state.input,
  output_tokens: state.output,
  cache_write_tokens: state.cacheWrite,
  cache_read_tokens: state.cacheRead,
})
const session = id => ({
  response_shape: {
    id,
    title: 'Plan the spring menu',
    thread: THREAD,
    external_metadata: { context_usage: { used_tokens: state.used, max_tokens: 500000 }, usage: usage(), last_served_model: 'claude-opus-5-6' },
  },
})

const api = path => {
  if (/\/organizations\/[^/]+\/usage$/.test(path)) {
    return {
      limits: [
        { kind: 'session', percent: state.h5, resets_at: inHours(2.6) },
        { kind: 'weekly_all', percent: state.week, resets_at: inHours(76) },
      ],
    }
  }
  if (path.includes('/chat_conversations/')) {
    const text = 'All demo text is invented. '.repeat(900)
    return { model: 'claude-opus-5-6', current_leaf_message_uuid: 'a', chat_messages: [{ uuid: 'a', content: [{ text }] }] }
  }
  if (/\/channels\/[^/]+\/usage$/.test(path)) return { channel_session: null, top_sessions: [{ thread_root_id: THREAD, session_id: SESSION, usage: usage() }] }
  const m = path.match(/\/v1\/code\/sessions\/([^/]+)$/)
  return m ? session(m[1]) : null
}

const TYPES = { js: 'text/javascript', css: 'text/css', png: 'image/png', svg: 'image/svg+xml' }

export const serve = port =>
  new Promise(resolve => {
    const server = createServer(async (req, res) => {
      const url = new URL(req.url, 'http://localhost')
      const send = (type, body, status = 200) => res.writeHead(status, { 'content-type': type }).end(body)
      if (url.pathname === '/demo/set') {
        for (const [k, v] of url.searchParams) if (k in state && Number.isFinite(+v)) state[k] = +v
        return send('application/json', JSON.stringify(state))
      }
      if (/^\/(api|v1)\//.test(url.pathname)) {
        const body = api(url.pathname)
        return send('application/json', JSON.stringify(body), body ? 200 : 404)
      }
      const file = url.pathname.match(/^\/(src|icons)\/[\w.-]+\.(js|css|png|svg)$/)
      try {
        if (file) return send(TYPES[file[2]], await readFile(ROOT + url.pathname))
        if (url.pathname === '/') return res.writeHead(302, { location: PAGES.thread }).end()
        const manifest = JSON.parse(await readFile(`${ROOT}manifest.json`, 'utf8'))
        const scripts = manifest.content_scripts.flatMap(c => c.js).map(s => `<script src="/${s}"></script>`)
        const page = await readFile(`${ROOT}demo/page.html`, 'utf8')
        const nav = Object.entries(PAGES).map(([k, v]) => `<a href="${v}">${k}</a>`)
        send('text/html; charset=utf-8', page.replace('/* state */ {}', JSON.stringify(state)).replace('<!-- nav -->', nav.join('')).replace('<!-- extension -->', scripts.join('\n')))
      } catch {
        send('text/plain', 'Not found', 404)
      }
    })
    server.listen(port, '127.0.0.1', () => resolve(server))
  })

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await serve(4173)
  console.log('Demo: http://localhost:4173')
}
