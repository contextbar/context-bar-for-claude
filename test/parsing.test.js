const test = require('node:test')
const assert = require('node:assert/strict')
const load = require('./load')

const plain = v => JSON.parse(JSON.stringify(v)) // drop the other world's prototypes
const { ContextBar } = load(['util', 'store', 'pricing', 'history', 'claude-api', 'view'])
const { api, pricing, history, util, view } = ContextBar

test('limits: current shape', () => {
  const out = plain(
    api.parseLimits({
      limits: [
        { kind: 'session', percent: 12, resets_at: 'x' },
        { kind: 'weekly_all', percent: 34 },
        { kind: 'weekly_scoped', percent: 5, scope: { model: { display_name: 'Fable' } } },
      ],
    }),
  )
  assert.deepEqual(out.map(l => [l.short, l.percent]), [['5h', 12], ['Week', 34], ['Week Fable', 5]])
})

test('limits: older shape, and nothing at all', () => {
  assert.deepEqual(plain(api.parseLimits({ five_hour: { utilization: 7 }, seven_day: { utilization: 8 } })).map(l => l.percent), [7, 8])
  assert.deepEqual(plain(api.parseLimits(null)), [])
})

test('sessions: reads context, tokens and model, and survives missing parts', () => {
  const s = api.parseSession({
    title: 'T',
    external_metadata: { context_usage: { used_tokens: 5, max_tokens: 10 }, usage: { input_tokens: 1, cache_creation_input_tokens: 2 }, model: 'm' },
  })
  assert.deepEqual(plain([s.context, s.usage, s.model]), [{ used: 5, max: 10 }, { input: 1, output: 0, cacheWrite: 2, cacheRead: 0 }, 'm'])
  assert.equal(api.parseSession({ title: 'T' }).context, null)
  assert.deepEqual(plain(api.parseSession(null)), {})
})

test('chat estimate follows only the branch on screen', () => {
  const msg = (uuid, parent, len) => ({ uuid, parent_message_uuid: parent, content: [{ text: 'x'.repeat(len) }] })
  const chat = { current_leaf_message_uuid: 'c', chat_messages: [msg('a', null, 400), msg('b', 'a', 4000), msg('c', 'a', 800)] }
  assert.equal(api.estimateChat(chat).tokens, 300)
})

test('a project id can be read from a thread id', () => {
  assert.equal(api.channelFromThread(`cmsg_${'A'.repeat(24)}rest`), `chan_${'A'.repeat(24)}`)
  assert.equal(api.channelFromThread('nothing'), null)
})

test('prices: picks the right row, and says so when it does not know a model', () => {
  const million = { input: 1e6, output: 0, cacheWrite: 0, cacheRead: 0 }
  const input = (model, context) => pricing.valueOf(million, model, context)
  assert.equal(input('claude-opus-5-6'), 4)
  assert.equal(input('claude-opus-5'), 5)
  assert.equal(input('claude-opus-4-8'), 5)
  assert.equal(input('claude-opus-4-1-20250805'), 15)
  assert.equal(input('claude-opus-4-20250514'), 15)
  assert.equal(input('claude-sonnet-5-6'), 2)
  assert.equal(input('claude-haiku-5-5', 50000), 0.1)
  assert.equal(input('claude-haiku-5-5', 150000), 0.5)
  assert.equal(input('something-new'), null)
})

test('csv: quotes text and defuses spreadsheet formulas', () => {
  const [head, row] = history.toCsv([{ at: 0, page: '=HYPERLINK("x"), a', key: 'k', model: 'm' }]).split('\r\n')
  assert.equal(head.split(',')[2], 'page')
  assert.ok(row.includes(`"'=HYPERLINK(""x""), a"`))
})

test('numbers read the way people write them', () => {
  assert.deepEqual([999, 3900, 999949, 999950, 19e6].map(util.short), ['999', '3.9k', '999.9k', '1M', '19M'])
})

test('text from claude.ai is escaped in the panel', () => {
  const html = view.panel({ kind: 'thread', title: 'this thread' }, { limits: [{ label: '<img src=x>', short: 'Week', percent: 1 }], model: '<b>', why: '<i>', version: '1' })
  assert.ok(!html.includes('<img') && !html.includes('<b>') && !html.includes('<i>'))
})
