// Small shared helpers. Every file in src/ (except page-hook.js) runs in the
// extension's own world and adds one object to the shared `ContextBar` namespace.
globalThis.ContextBar = globalThis.ContextBar || {}
ContextBar.util = (() => {
  const num = v => {
    const x = Number(v)
    return Number.isFinite(x) ? x : 0
  }

  /** 3900 reads 3.9k, 19000000 reads 19M. */
  const short = v => {
    const x = num(v)
    if (x < 1000) return String(Math.round(x))
    const [value, unit] = x < 999_950 ? [x / 1000, 'k'] : [x / 1_000_000, 'M']
    const text = value.toFixed(1)
    return (text.endsWith('.0') ? text.slice(0, -2) : text) + unit
  }

  const exact = v => Math.round(num(v)).toLocaleString()

  const esc = s =>
    String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, Math.max(lo, hi)))

  const mins = ms => {
    const m = Math.floor(ms / 60000)
    return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`
  }

  const resetsIn = iso => {
    const ms = Date.parse(iso) - Date.now()
    if (!Number.isFinite(ms) || ms <= 0) return ''
    const m = Math.round(ms / 60000)
    const d = Math.floor(m / 1440)
    const h = Math.floor((m % 1440) / 60)
    return d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m % 60}m` : `${m}m`
  }

  const usd = v =>
    v == null ? '—' : v < 0.01 ? '<$0.01' : v < 10 ? `$${v.toFixed(2)}` : `$${Math.round(v).toLocaleString('en-US')}`

  return { num, short, exact, esc, clamp, mins, resetsIn, usd }
})()
