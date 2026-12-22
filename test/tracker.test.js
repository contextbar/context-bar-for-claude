const test = require('node:test')
const assert = require('node:assert/strict')
const load = require('./load')

const MIN = 60000
const T0 = 1_800_000_000_000
const thread = { kind: 'thread', key: 'thread:a', channel: 'chan_a' }
const reading = (used, cacheRead = used) => ({
  context: { used, max: 500000 },
  usage: { input: 0, output: 0, cacheWrite: 0, cacheRead },
  limits: [{ short: '5h', percent: 10 }, { short: 'Week', percent: 20 }],
  model: 'claude-opus-5-6',
  sid: 'cse_a',
})
const setup = async saved => {
  const { ContextBar } = load(['util', 'store', 'tracker'], { saved })
  await ContextBar.store.ready
  return ContextBar.tracker
}

test('warns at 75% of the budget and again at the budget', async () => {
  const { track } = await setup()
  assert.equal(track(thread, reading(90000), null, T0).level, 0)
  assert.equal(track(thread, reading(179999), null, T0 + MIN).level, 0)
  const wrap = track(thread, reading(180000), null, T0 + 2 * MIN)
  assert.deepEqual([wrap.level, wrap.heat], [1, 0])
  const over = track(thread, reading(210000), null, T0 + 3 * MIN)
  assert.deepEqual([over.level, over.heat, over.handAt], [2, 1, 210000])
})

test('a project chat never warns', async () => {
  const { track } = await setup()
  const chat = { kind: 'coord', key: 'coord:a' }
  track(chat, reading(90000), null, T0)
  assert.equal(track(chat, reading(400000), null, T0 + MIN).level, 0)
})

test('a reading from before the first reply is never the start', async () => {
  const { track } = await setup()
  assert.equal(track(thread, reading(0), null, T0), null)
  assert.equal(track(thread, reading(85000), null, T0 + MIN).base, 85000)
})

test('a thread first seen part-way through gets an estimated start', async () => {
  const { track } = await setup()
  const x = track(thread, reading(300000), null, T0)
  assert.deepEqual([x.base, x.baseEst], [100000, true])
})

test('compaction keeps the original start', async () => {
  const { track } = await setup()
  track(thread, reading(90000), null, T0)
  track(thread, reading(200000, 1), null, T0 + MIN)
  const x = track(thread, reading(95000, 2), null, T0 + 2 * MIN)
  assert.deepEqual([x.base, x.compacted], [90000, true])
})

test('memory from another session is dropped', async () => {
  const { track } = await setup()
  track(thread, reading(90000), null, T0)
  assert.equal(track(thread, { ...reading(100000), sid: 'cse_b' }, null, T0 + MIN).base, 100000)
})

test('reports a reply once, after the totals settle', async () => {
  const { track } = await setup()
  const replies = []
  const add = r => replies.push(r)
  track(thread, reading(90000, 1000), add, T0)
  track(thread, reading(91000, 4000), add, T0 + 10000)
  track(thread, reading(92000, 9000), add, T0 + 20000)
  assert.equal(replies.length, 0)
  track(thread, reading(92000, 9000), add, T0 + 70000)
  track(thread, reading(92000, 9000), add, T0 + 80000)
  assert.equal(replies.length, 1)
  assert.equal(replies[0].cacheRead, 8000)
  assert.equal(replies[0].weekAfter, 20)
})

test('idle is unknown when a reply came while nobody was watching', async () => {
  const { track } = await setup()
  track(thread, reading(90000, 1), null, T0)
  assert.equal(track(thread, reading(91000, 2), null, T0 + 10 * MIN).idleMs, null)
})

test('the cache timer turns amber at 80% and red at 100%', async () => {
  const { track } = await setup()
  track(thread, reading(90000, 1), null, T0)
  track(thread, reading(91000, 2), null, T0 + MIN)
  const at = m => track(thread, reading(91000, 2), null, T0 + MIN + m * MIN).idleLevel
  assert.deepEqual([at(47), at(48), at(60)], [0, 1, 2])
})
