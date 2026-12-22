// Anthropic API list prices, US dollars per million tokens.
// Source: https://platform.claude.com/docs/en/about-claude/pricing (checked 22 Dec 2026).
// Cache writes use the 1-hour rate. These figures show what the same tokens would
// cost on the API. They are not what a claude.ai subscription charges.
//
// To update: add a row above older ones. The first match wins.
globalThis.ContextBar = globalThis.ContextBar || {}
ContextBar.pricing = (() => {
  const CHECKED = '22 Dec 2026'
  const row = (input, cacheWrite, cacheRead, output) => ({ input, cacheWrite, cacheRead, output })
  const PRICES = [
    [/fable-5-2/, row(8, 16, 0.2, 40)],
    [/fable-5-1/, row(10, 20, 0.25, 50)],
    [/fable-5/, row(10, 20, 1, 50)],
    [/opus-5-[56]/, row(4, 8, 0.2, 20)],
    [/opus-(5|4-[5-8])(?!\d)/, row(5, 10, 0.5, 25)],
    [/opus-4/, row(15, 30, 1.5, 75)],
    [/sonnet-5-[56]/, row(2, 4, 0.1, 10)],
    [/sonnet-5/, row(2, 4, 0.2, 10)],
    [/sonnet-4/, row(3, 6, 0.3, 15)],
    // Haiku 5.5 costs more for prompts over 100k tokens.
    [/haiku-5-5/, row(0.1, 0.2, 0.01, 0.5), row(0.5, 1, 0.05, 2.5)],
    [/haiku-4-5/, row(1, 2, 0.1, 5)],
  ]

  /** The price row for a model, or null when the model isn't in the table. */
  const priceOf = (model, context = 0) => {
    const id = String(model || '').toLowerCase()
    const hit = PRICES.find(([re]) => re.test(id))
    if (!hit) return null
    return context > 100000 && hit[2] ? hit[2] : hit[1]
  }

  /** API list-price value of a set of token counts, or null for an unknown model. */
  const valueOf = (usage, model, context) => {
    const p = priceOf(model, context)
    if (!usage || !p) return null
    return Object.keys(p).reduce((sum, k) => sum + (usage[k] || 0) * p[k], 0) / 1e6
  }

  return { CHECKED, priceOf, valueOf }
})()
