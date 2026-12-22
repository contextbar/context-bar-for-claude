const test = require('node:test')
const assert = require('node:assert/strict')
const load = require('./load')

const SID = 'session_01ABCDEFGHIJKLMNOP'
const THREAD = 'cmsg_01THREADTHREADTHREADTHREAD'
const wait = ms => new Promise(r => setTimeout(r, ms))

const page = () => {
  const posted = []
  const read = []
  const window = {
    addEventListener() {},
    postMessage: m => posted.push(JSON.parse(JSON.stringify(m))),
    fetch: async url => ({
      ok: true,
      headers: { get: () => 'application/json' },
      clone: () => ({ text: async () => (read.push(url), JSON.stringify({ session_id: SID, thread_root_id: THREAD, text: 'private words' })) }),
    }),
  }
  class XMLHttpRequest {}
  XMLHttpRequest.prototype.open = () => {}
  load(['page-hook'], { globals: { window, XMLHttpRequest, location: { href: 'https://claude.ai/', origin: 'https://claude.ai', search: '' } } })
  return { window, posted, read }
}

test('never reads the body of chats, events or other sites', async () => {
  const { window, posted, read } = page()
  for (const url of [
    '/api/organizations/o/chat_conversations/c',
    `/v1/code/sessions/${SID}/events`,
    '/v1/code/channels/chan_a/messages',
    'https://example.com/v1/code/sessions',
  ]) await window.fetch(url)
  await wait(20)
  assert.deepEqual(read, [])
  assert.equal(posted.length, 0)
})

test('passes on ids and nothing else', async () => {
  const { window, posted } = page()
  await window.fetch(`/v1/code/channels/chan_a/threads/${THREAD}`)
  await wait(1700)
  assert.deepEqual(posted.find(m => m.tag === 'cbar-pairs').pairs, [{ thread: THREAD, sid: SID.replace('session_', 'cse_') }])
  assert.equal(posted.find(m => m.tag === 'cbar-seen').sessions[0].threads[THREAD] >= 3, true)
  assert.ok(!JSON.stringify(posted).includes('private words'))
})
