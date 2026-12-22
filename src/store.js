// Saved state, all of it in this browser.
//   extension storage: per-thread memory, settings, thread-to-session ids, history
//   localStorage:      where each bar sits and whether it is hidden
//   sessionStorage:    which Details panels are open in this tab
globalThis.ContextBar = globalThis.ContextBar || {}
ContextBar.store = (() => {
  const THREAD_KEEP = 14 * 86400000
  const HISTORY = 'cbar-log:'
  const area = globalThis.chrome?.storage?.local
  const mem = {}

  const ready = new Promise(resolve => {
    if (!area) return resolve()
    try {
      area.get(null, all => {
        const old = Date.now() - THREAD_KEEP
        const drop = []
        for (const [k, v] of Object.entries(all || {})) {
          if (k.startsWith(HISTORY)) continue
          if (k.startsWith('cbar-t:') && !(v && v.seen > old)) drop.push(k)
          else mem[k] = v
        }
        if (drop.length) area.remove(drop)
        resolve()
      })
    } catch {
      resolve()
    }
  })

  const get = k => mem[k]
  const set = (k, v) => {
    mem[k] = v
    try {
      area?.set({ [k]: v })
    } catch {}
  }

  const readLocal = key => {
    try {
      return JSON.parse(localStorage.getItem(key) || 'null')
    } catch {
      return null
    }
  }
  const writeLocal = (key, value) => {
    try {
      value == null ? localStorage.removeItem(key) : localStorage.setItem(key, JSON.stringify(value))
    } catch {}
  }

  // Position and hidden state are saved per kind of box (chat, session, project
  // chat, thread), so a spot chosen in one chat is used in every chat.
  const getPos = t => {
    const p = readLocal(`cbar-pos:${t.kind}`)
    return p && Number.isFinite(p.left) && Number.isFinite(p.bottom) ? p : null
  }
  const setPos = (t, p) => writeLocal(`cbar-pos:${t.kind}`, p)
  const isHidden = t => readLocal(`cbar-hide:${t.kind}`) === true
  const setHidden = (t, hidden) => writeLocal(`cbar-hide:${t.kind}`, hidden ? true : null)

  const OPEN = 'cbar-open'
  const openSet = () => {
    try {
      return new Set(JSON.parse(sessionStorage.getItem(OPEN) || '[]'))
    } catch {
      return new Set()
    }
  }
  const isOpen = key => openSet().has(key)
  const setOpen = (key, open) => {
    const s = openSet()
    open ? s.add(key) : s.delete(key)
    try {
      sessionStorage.setItem(OPEN, JSON.stringify([...s]))
    } catch {}
  }

  return { ready, get, set, area, HISTORY, getPos, setPos, isHidden, setHidden, isOpen, setOpen }
})()
