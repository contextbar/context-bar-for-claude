// Keeps one bar above every visible typing box: finds the boxes, loads a reading,
// draws it, and handles clicks, dragging and the /usage shortcut.
;(() => {
  if (globalThis.__contextBarLoaded) return
  globalThis.__contextBarLoaded = true

  const { api, store, tracker, history, view } = ContextBar
  const { clamp } = ContextBar.util
  const TICK_MS = 700 // follow the page's layout
  const REDRAW_MS = 5000 // re-read the (cached) numbers
  const EDGE = 4 // px kept between the bar and the window's edge
  const VERSION = globalThis.chrome?.runtime?.getManifest?.().version ?? 'dev'

  const bars = new Map() // editor -> bar

  // ---------- position ----------

  const matchTheme = (bar, box) => {
    const cs = getComputedStyle(box)
    let bg = cs.backgroundColor
    if (!bg || bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent') bg = getComputedStyle(document.body).backgroundColor
    bar.el.style.setProperty('--cbar-bg', bg)
    bar.el.style.setProperty('--cbar-fg', cs.color)
  }

  const moveTo = (bar, left, top) => {
    bar.el.style.left = `${Math.round(left)}px`
    bar.el.style.top = `${Math.round(top)}px`
  }
  const inWindow = (bar, left, top) => [
    clamp(left, EDGE, innerWidth - bar.el.offsetWidth - EDGE),
    clamp(top, EDGE, innerHeight - bar.el.offsetHeight - EDGE),
  ]

  const place = (editor, bar) => {
    if (bar.dragging) return
    const box = api.composerBox(editor)
    const r = box.getBoundingClientRect()
    matchTheme(bar, box)
    const pos = store.getPos(bar.target)
    const hidden = store.isHidden(bar.target)
    bar.el.classList.toggle('cbar-mini', hidden)
    bar.el.classList.toggle('cbar-moved', !!pos)
    bar.grip.title = hidden ? 'Click to show the bar · drag to move' : 'Drag to move'
    bar.el.style.width = hidden ? '' : `${Math.round(Math.min(r.width, innerWidth - 2 * EDGE))}px`
    if (pos) {
      // Keep the bottom edge where it was dropped, so Details still opens upwards.
      moveTo(bar, ...inWindow(bar, pos.left, pos.bottom - bar.el.offsetHeight))
      bar.el.style.visibility = 'visible'
    } else {
      const top = r.top - bar.el.offsetHeight - 6 // hidden if it would cover the page header
      moveTo(bar, r.left, top)
      bar.el.style.visibility = top < 40 ? 'hidden' : 'visible'
    }
  }

  // Drag the grip to move the bar. A plain click on it brings a hidden bar back.
  const makeDraggable = (editor, bar) => {
    const { grip, el } = bar
    grip.addEventListener('pointerdown', e => {
      if (e.button !== 0) return
      e.preventDefault()
      const from = el.getBoundingClientRect()
      grip.setPointerCapture?.(e.pointerId)
      const move = ev => {
        const dx = ev.clientX - e.clientX
        const dy = ev.clientY - e.clientY
        if (!bar.dragging && Math.hypot(dx, dy) < 4) return
        bar.dragging = true
        el.classList.add('cbar-dragging')
        moveTo(bar, ...inWindow(bar, from.left + dx, from.top + dy))
      }
      const up = () => {
        grip.removeEventListener('pointermove', move)
        grip.removeEventListener('pointerup', up)
        grip.removeEventListener('pointercancel', up)
        el.classList.remove('cbar-dragging')
        if (bar.dragging) {
          const r = el.getBoundingClientRect()
          store.setPos(bar.target, { left: Math.round(r.left), bottom: Math.round(r.bottom) })
        } else store.setHidden(bar.target, false)
        bar.dragging = false
        place(editor, bar)
      }
      grip.addEventListener('pointermove', move)
      grip.addEventListener('pointerup', up)
      grip.addEventListener('pointercancel', up)
    })
  }

  // ---------- drawing ----------

  const draw = async (editor, bar, force = false) => {
    const now = Date.now()
    if (!force && now - bar.drawnAt < REDRAW_MS) return
    bar.drawnAt = now
    const t = bar.target
    await store.ready
    const d = await api.load(t).catch(() => ({ limits: [] }))
    if (bar.target.key !== t.key) return // the page moved on while this was loading
    d.track = tracker.track({ ...t, channel: d.channel }, d, history.add)
    d.past = await history.sums(d.channel)
    d.historyOn = history.isOn()
    d.version = VERSION

    const level = d.track?.level ?? 0
    if (level > (bar.level ?? level)) {
      bar.el.classList.remove('cbar-pulse')
      void bar.el.offsetWidth // restart the animation
      bar.el.classList.add('cbar-pulse')
    }
    bar.level = level
    bar.el.classList.toggle('cbar-warn', level === 1)
    bar.el.classList.toggle('cbar-alert', level === 2)
    bar.el.style.setProperty('--cbar-heat', (d.track?.heat ?? 0).toFixed(3))

    const open = store.isOpen(t.key)
    bar.el.classList.toggle('cbar-panel', open)
    const html = open ? view.panel(t, d) : view.bar(t, d)
    // Only rewrite when something changed, so a click is never swallowed.
    if (html !== bar.html) {
      bar.html = html
      bar.body.innerHTML = html
    }
    place(editor, bar)
  }

  const actions = {
    open: bar => store.setOpen(bar.target.key, true),
    close: bar => store.setOpen(bar.target.key, false),
    budget: () => tracker.nextBudget(),
    ttl: bar => tracker.toggleCacheMinutes(bar.target.kind),
    history: () => history.setOn(!history.isOn()),
    export: () => history.exportCsv(),
    clear: (bar, button) => {
      // Two clicks to delete, without a pop-up.
      if (button.dataset.sure) return history.clear()
      button.dataset.sure = '1'
      button.textContent = 'Sure?'
      bar.html = null
      return false
    },
    reset: bar => store.setPos(bar.target, null),
    hide: bar => store.setHidden(bar.target, true),
  }

  const createBar = (editor, target) => {
    const el = document.createElement('div')
    el.className = 'cbar-bar'
    el.innerHTML =
      '<button class="cbar-grip" title="Drag to move" aria-label="Move or show the usage bar">⋮⋮</button>' +
      '<div class="cbar-body"><div class="cbar-row"><span class="cbar-dim">Reading usage…</span></div></div>' +
      '<span class="cbar-ctl">' +
      '<button class="cbar-btn cbar-ico cbar-reset" data-act="reset" title="Put back above the typing box" aria-label="Reset position">↺</button>' +
      '<button class="cbar-btn cbar-ico" data-act="hide" title="Hide (click the dot to bring it back)" aria-label="Hide the bar">✕</button>' +
      '</span>'
    const bar = { el, body: el.querySelector('.cbar-body'), grip: el.querySelector('.cbar-grip'), target, drawnAt: 0, dragging: false }
    el.addEventListener('click', async e => {
      const button = e.target.closest('[data-act]')
      if (!button) return
      if ((await actions[button.dataset.act]?.(bar, button)) !== false) draw(editor, bar, true)
      place(editor, bar)
    })
    document.body.appendChild(el)
    makeDraggable(editor, bar)
    return bar
  }

  // A red dot in the tab's title once a thread is past the hand-over point. Only our
  // own prefix is ever added or removed, so claude.ai can change the title freely.
  const DOT = '\u{1F534} '
  const markTab = hot => {
    const has = document.title.startsWith(DOT)
    if (hot && !has) document.title = DOT + document.title
    else if (!hot && has) document.title = document.title.slice(DOT.length)
  }

  const tick = () => {
    if (document.hidden) return // no requests from tabs nobody is looking at
    const editors = api.findEditors()
    for (const [editor, bar] of bars) {
      if (editors.includes(editor)) continue
      bar.el.remove()
      bars.delete(editor)
    }
    for (const editor of editors) {
      const target = api.targetFor(editor, editors)
      let bar = bars.get(editor)
      if (!bar) bars.set(editor, (bar = createBar(editor, target)))
      if (bar.target.key !== target.key) Object.assign(bar, { level: undefined, drawnAt: 0 })
      else if (bar.target.sid !== target.sid) bar.drawnAt = 0 // the id can arrive after the box
      bar.target = target
      place(editor, bar)
      draw(editor, bar)
    }
    markTab([...bars.values()].some(b => b.level === 2))
  }

  // Typing /usage and pressing Enter opens Details instead of sending a message.
  document.addEventListener(
    'keydown',
    e => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return
      const editor = e.target instanceof Element && e.target.closest(api.EDITOR)
      const bar = editor && bars.get(editor)
      if (!bar || (editor.textContent ?? '').trim() !== '/usage') return
      e.preventDefault()
      e.stopImmediatePropagation()
      editor.focus()
      document.execCommand('selectAll')
      document.execCommand('delete')
      store.setHidden(bar.target, false)
      store.setOpen(bar.target.key, true)
      draw(editor, bar, true)
    },
    true,
  )

  api.listen()
  setInterval(tick, TICK_MS)
  addEventListener('resize', tick)
  document.addEventListener('visibilitychange', tick)
  tick()
})()
