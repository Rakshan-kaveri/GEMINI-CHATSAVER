// Gemini-styled UI: Export button in the top bar, menu, message selector
// panel, settings dialog, floating fallback button and toasts.
(() => {
  const GCS = globalThis.GCS
  const { h, icon, ICONS } = GCS

  const state = {
    turns: [],
    sel: new Map(), // id -> { selected, prompt, reply, images }
    chatKey: '',
    lastIndex: null,
    expanded: new Set(),
    panel: null,
    loading: false,
    signature: '',
  }

  // ---------- toast ----------

  let toastEl = null
  GCS.toast = (msg, { sticky = false } = {}) => {
    toastEl?.remove()
    const text = h('span', { class: 'gcs-toast-text' }, msg)
    const el = h('div', { class: 'gcs gcs-toast', role: 'status' }, h('span', { class: 'gcs-spinner' }), text)
    document.body.append(el)
    toastEl = el
    let timer = null
    const close = (ms) => {
      clearTimeout(timer)
      timer = setTimeout(() => { el.classList.add('gcs-out'); setTimeout(() => el.remove(), 250) }, ms)
    }
    if (!sticky) { el.querySelector('.gcs-spinner').remove(); close(2600) }
    return {
      update: (m) => { text.textContent = m },
      done: (m) => { el.querySelector('.gcs-spinner')?.remove(); text.textContent = m; close(2600) },
      error: (m) => { el.querySelector('.gcs-spinner')?.remove(); el.classList.add('gcs-toast-error'); text.textContent = m; close(5000) },
    }
  }

  // ---------- menu ----------

  const MENU = [
    { id: 'select', label: 'Select messages…', icon: ICONS.checklist },
    null,
    { id: 'pdf', label: 'Download PDF', icon: ICONS.pdf },
    { id: 'markdown', label: 'Markdown', icon: ICONS.markdown },
    { id: 'html', label: 'HTML', icon: ICONS.code },
    { id: 'json', label: 'JSON', icon: ICONS.json },
    { id: 'text', label: 'Plain text', icon: ICONS.text },
    { id: 'png', label: 'Screenshot (PNG)', icon: ICONS.image },
    { id: 'copy', label: 'Copy as text', icon: ICONS.copy },
    null,
    { id: 'settings', label: 'Export settings', icon: ICONS.settings },
  ]

  let menuEl = null
  function closeMenu() {
    menuEl?.remove()
    menuEl = null
    document.removeEventListener('pointerdown', onOutside, true)
    document.removeEventListener('keydown', onMenuKey, true)
  }
  function onOutside(e) {
    if (menuEl && !menuEl.contains(e.target) && !e.target.closest?.('.gcs-trigger')) closeMenu()
  }
  function onMenuKey(e) { if (e.key === 'Escape') closeMenu() }

  function openMenu(anchor) {
    if (menuEl) { closeMenu(); return }
    const items = MENU.map(m => m
      ? h('button', { class: 'gcs-menu-item', role: 'menuitem', onclick: () => { closeMenu(); runAction(m.id) } }, icon(m.icon), h('span', null, m.label))
      : h('div', { class: 'gcs-menu-divider', role: 'separator' }))
    menuEl = h('div', { class: 'gcs gcs-menu', role: 'menu' }, ...items)
    document.body.append(menuEl)
    const r = anchor.getBoundingClientRect()
    const w = menuEl.offsetWidth
    menuEl.style.top = `${Math.round(r.bottom + 6)}px`
    menuEl.style.left = `${Math.round(Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)))}px`
    setTimeout(() => {
      document.addEventListener('pointerdown', onOutside, true)
      document.addEventListener('keydown', onMenuKey, true)
    })
  }

  function runAction(id) {
    if (id === 'select') openPanel()
    else if (id === 'settings') openSettings()
    else GCS.runExport(id)
  }
  GCS.runAction = runAction

  // ---------- top bar / floating button ----------

  function makeTopButton() {
    const btn = h('button', {
      id: 'gcs-topbar-btn',
      class: 'gcs gcs-trigger gcs-top-btn',
      'aria-label': 'Export chat',
      title: 'Export chat (ChatSaver)',
      onclick: e => openMenu(e.currentTarget),
    }, icon(ICONS.download, 20), h('span', null, 'Export'))
    return btn
  }

  function makeFloating() {
    return h('button', {
      id: 'gcs-float-btn',
      class: 'gcs gcs-trigger gcs-float-btn',
      'aria-label': 'Export chat',
      onclick: e => openMenu(e.currentTarget),
    }, icon(ICONS.download, 18), h('span', null, 'Export'))
  }

  function ensureButtons() {
    const onChat = GCS.isChatPage()
    const slot = document.querySelector('top-bar-actions .right-section')
    let top = document.getElementById('gcs-topbar-btn')
    let float = document.getElementById('gcs-float-btn')
    if (onChat && slot && slot.offsetParent !== null) {
      if (!top || !slot.contains(top)) {
        top?.remove()
        top = makeTopButton()
        const actions = slot.querySelector('conversation-actions-icon')
        if (actions?.parentElement) actions.parentElement.insertBefore(top, actions)
        else slot.prepend(top)
      }
      float?.remove()
    }
    else {
      top?.remove()
      if (onChat && GCS.settings.showFloatingButton) {
        if (!float) document.body.append(float = makeFloating())
      }
      else float?.remove()
    }
  }

  // ---------- selection panel ----------

  function chatKey() { return GCS.getChatId() || location.pathname }

  function syncSelection() {
    if (state.chatKey !== chatKey()) {
      state.sel.clear()
      state.expanded.clear()
      state.lastIndex = null
      state.chatKey = chatKey()
    }
    for (const t of state.turns) {
      if (!state.sel.has(t.id)) state.sel.set(t.id, { selected: true, prompt: true, reply: true, images: true })
    }
  }

  async function scan({ loadAll = false } = {}) {
    if (!state.panel) return
    if (loadAll) {
      state.loading = true
      renderPanel()
      await GCS.loadAllTurns(n => setStatus(`Loading earlier messages… (${n})`))
      state.loading = false
    }
    state.turns = GCS.extractTurns()
    state.signature = signature()
    syncSelection()
    renderPanel()
  }

  function signature() {
    const turns = document.querySelectorAll(GCS.SEL.turn)
    const last = turns[turns.length - 1]
    const pending = last?.querySelector('.response-footer') && !last.querySelector('.response-footer.complete')
    return `${location.pathname}|${turns.length}|${pending ? 'p' : 'c'}`
  }

  function setStatus(text) {
    const s = state.panel?.querySelector('.gcs-status')
    if (s) s.textContent = text
  }

  function openPanel() {
    if (state.panel) { scan({ loadAll: true }); return }
    state.panel = h('aside', { class: 'gcs gcs-panel', role: 'dialog', 'aria-label': 'Export chat' })
    document.body.append(state.panel)
    document.body.classList.add('gcs-panel-open')
    requestAnimationFrame(() => state.panel?.classList.add('gcs-in'))
    scan({ loadAll: true })
  }

  function closePanel() {
    if (!state.panel) return
    const p = state.panel
    state.panel = null
    document.body.classList.remove('gcs-panel-open')
    p.classList.remove('gcs-in')
    setTimeout(() => p.remove(), 220)
  }

  function iconButton(path, label, onclick) {
    return h('button', { class: 'gcs-icon-btn', 'aria-label': label, title: label, onclick }, icon(path, 20))
  }

  function chip(label, on, onclick, opts = {}) {
    return h('button', {
      class: `gcs-chip${on ? ' gcs-on' : ''}${opts.small ? ' gcs-chip-sm' : ''}`,
      'aria-pressed': on ? 'true' : 'false',
      onclick: (e) => { e.stopPropagation(); onclick() },
    }, on ? icon(ICONS.check, opts.small ? 14 : 16) : null, h('span', null, label))
  }

  function switchEl(on, onchange, label) {
    return h('button', {
      class: `gcs-switch${on ? ' gcs-on' : ''}`,
      role: 'switch',
      'aria-checked': on ? 'true' : 'false',
      'aria-label': label,
      onclick: () => onchange(!on),
    }, h('span', { class: 'gcs-switch-thumb' }, on ? icon(ICONS.check, 14) : null))
  }

  function checkbox(checked, indeterminate, onclick, label) {
    return h('button', {
      class: `gcs-check${checked ? ' gcs-on' : ''}${indeterminate ? ' gcs-mixed' : ''}`,
      role: 'checkbox',
      'aria-checked': indeterminate ? 'mixed' : (checked ? 'true' : 'false'),
      'aria-label': label,
      onclick,
    }, checked ? icon(ICONS.check, 16) : (indeterminate ? h('span', { class: 'gcs-dash' }) : null))
  }

  const FORMATS = [
    ['pdf', 'PDF'], ['markdown', 'Markdown'], ['html', 'HTML'], ['text', 'Text'], ['json', 'JSON'], ['png', 'PNG'],
  ]

  function renderPanel() {
    const p = state.panel
    if (!p) return
    const s = GCS.settings
    const inc = s.include
    const list = state.turns
    const selectedCount = list.filter(t => state.sel.get(t.id)?.selected).length
    const listScroll = p.querySelector('.gcs-list')?.scrollTop || 0

    const header = h('div', { class: 'gcs-panel-head' },
      h('div', { class: 'gcs-panel-title' },
        h('div', { class: 'gcs-h1' }, 'Export chat'),
        h('div', { class: 'gcs-sub', title: GCS.getTitle() }, GCS.getTitle())),
      iconButton(ICONS.refresh, 'Reload messages', () => scan({ loadAll: true })),
      iconButton(ICONS.settings, 'Export settings', openSettings),
      iconButton(ICONS.close, 'Close', closePanel))

    const include = h('div', { class: 'gcs-include' },
      h('span', { class: 'gcs-label' }, 'Include'),
      chip('Prompts', inc.prompt, () => GCS.saveSettings({ include: { ...inc, prompt: !inc.prompt } })),
      chip('Replies', inc.reply, () => GCS.saveSettings({ include: { ...inc, reply: !inc.reply } })),
      chip('Images', inc.images, () => GCS.saveSettings({ include: { ...inc, images: !inc.images } })))

    const allOn = list.length > 0 && selectedCount === list.length
    const toolbar = h('div', { class: 'gcs-toolbar' },
      checkbox(allOn, selectedCount > 0 && !allOn, () => {
        list.forEach(t => (state.sel.get(t.id).selected = !allOn))
        renderPanel()
      }, 'Select all'),
      h('span', { class: 'gcs-status' }, state.loading ? 'Loading messages…' : `${selectedCount} of ${list.length} selected`),
      h('span', { class: 'gcs-grow' }),
      h('span', { class: 'gcs-label', title: 'Pick up new replies and follow chat switches automatically' }, 'Auto-scan'),
      switchEl(s.autoScan, v => GCS.saveSettings({ autoScan: v }), 'Auto-scan'))

    const cards = list.map((t, i) => card(t, i))
    const body = h('div', { class: 'gcs-list' },
      state.loading ? h('div', { class: 'gcs-empty' }, h('span', { class: 'gcs-spinner' }), 'Loading the whole chat…')
        : (cards.length ? cards : h('div', { class: 'gcs-empty' }, 'No messages found in this chat yet.')),
      !state.loading && cards.length ? h('div', { class: 'gcs-hint' }, 'Tip: Shift+click to select a range · click a message to preview it') : null)

    const fmt = s.lastFormat || 'pdf'
    const footer = h('div', { class: 'gcs-panel-foot' },
      h('div', { class: 'gcs-formats', role: 'radiogroup', 'aria-label': 'Format' },
        ...FORMATS.map(([id, label]) => h('button', {
          class: `gcs-seg${fmt === id ? ' gcs-on' : ''}`,
          role: 'radio',
          'aria-checked': fmt === id ? 'true' : 'false',
          onclick: () => GCS.saveSettings({ lastFormat: id }),
        }, label))),
      h('div', { class: 'gcs-foot-row' },
        h('button', { class: 'gcs-text-btn', onclick: () => runPanelExport('copy') }, icon(ICONS.copy, 18), 'Copy'),
        h('span', { class: 'gcs-grow' }),
        h('button', {
          class: 'gcs-primary',
          disabled: state.loading || !selectedCount,
          onclick: () => runPanelExport(fmt),
        }, icon(ICONS.download, 18), `Export ${selectedCount || ''}`.trim())))

    p.replaceChildren(header, include, toolbar, body, footer)
    p.querySelector('.gcs-list').scrollTop = listScroll
  }

  function runPanelExport(format) {
    // Re-read the page so image elements are current; keep older turns that
    // Gemini may have dropped from the page since the scan.
    const fresh = GCS.extractTurns()
    const byId = new Map(fresh.map(t => [t.id, t]))
    const turns = state.turns.map(t => byId.get(t.id) || t)
    GCS.runExport(format, { selection: state.sel, turns })
  }

  function card(t, i) {
    const sel = state.sel.get(t.id)
    const inc = GCS.settings.include
    const expanded = state.expanded.has(t.id)
    const imgs = [...(t.prompt?.images || []), ...(t.reply?.images || [])]

    const toggle = (e) => {
      if (e.shiftKey && state.lastIndex != null) {
        const [a, b] = [Math.min(state.lastIndex, i), Math.max(state.lastIndex, i)]
        const value = !sel.selected
        for (let k = a; k <= b; k++) state.sel.get(state.turns[k].id).selected = value
      }
      else sel.selected = !sel.selected
      state.lastIndex = i
      renderPanel()
    }

    const promptText = t.prompt ? (t.prompt.text || (t.prompt.images.length ? '[Image]' : t.prompt.files.join(', '))) : ''
    const replyText = t.reply ? (t.reply.text || (t.reply.images.length ? '[Generated image]' : '')) : ''
    const clip = (s, n) => (s.length > n ? `${s.slice(0, n)}…` : s)

    const thumbs = imgs.length
      ? h('div', { class: 'gcs-thumbs' }, ...imgs.slice(0, 6).map(im => h('div', { class: 'gcs-thumb' },
          h('img', { src: GCS.thumbSrc(im.el), alt: '', loading: 'lazy' }),
          im.ai ? h('span', { class: 'gcs-ai' }, 'AI') : null)),
        imgs.length > 6 ? h('div', { class: 'gcs-thumb gcs-more' }, `+${imgs.length - 6}`) : null)
      : null

    const parts = h('div', { class: 'gcs-parts' },
      t.prompt ? chip('Prompt', sel.prompt && inc.prompt, () => { sel.prompt = !sel.prompt; renderPanel() }, { small: true }) : null,
      t.reply ? chip('Reply', sel.reply && inc.reply, () => { sel.reply = !sel.reply; renderPanel() }, { small: true }) : null,
      imgs.length ? chip('Images', sel.images && inc.images, () => { sel.images = !sel.images; renderPanel() }, { small: true }) : null)

    return h('div', {
      class: `gcs-card${sel.selected ? ' gcs-selected' : ''}${expanded ? ' gcs-expanded' : ''}`,
      onclick: (e) => {
        if (e.target.closest('button')) return
        if (e.shiftKey) { toggle(e); return }
        expanded ? state.expanded.delete(t.id) : state.expanded.add(t.id)
        renderPanel()
      },
    },
    h('div', { class: 'gcs-card-side' }, checkbox(sel.selected, false, toggle, `Select message ${i + 1}`), h('span', { class: 'gcs-num' }, String(i + 1))),
    h('div', { class: 'gcs-card-main' },
      promptText ? h('div', { class: `gcs-q${sel.prompt && inc.prompt ? '' : ' gcs-off'}` }, clip(promptText, expanded ? 2000 : 240)) : null,
      replyText ? h('div', { class: `gcs-a${sel.reply && inc.reply ? '' : ' gcs-off'}` },
        h('span', { class: 'gcs-spark' }, icon(ICONS.sparkle, 14)),
        h('span', null, clip(replyText, expanded ? 3000 : 260))) : null,
      t.reply?.pending ? h('div', { class: 'gcs-pending' }, 'Still writing…') : null,
      thumbs,
      parts))
  }

  // ---------- settings dialog ----------

  let dialog = null
  function openSettings() {
    dialog?.remove()
    closeMenu()
    const body = h('div', { class: 'gcs-dialog-body' })
    const render = () => body.replaceChildren(...settingsContent())
    render()
    const off = () => { dialog?.remove(); dialog = null; document.removeEventListener('keydown', esc, true) }
    const esc = (e) => { if (e.key === 'Escape') off() }
    dialog = h('div', { class: 'gcs gcs-overlay', onclick: (e) => { if (e.target === dialog) off() } },
      h('div', { class: 'gcs-dialog', role: 'dialog', 'aria-label': 'Export settings' },
        h('div', { class: 'gcs-dialog-head' }, h('div', { class: 'gcs-h1' }, 'Export settings'), h('span', { class: 'gcs-grow' }), iconButton(ICONS.close, 'Close', off)),
        body,
        h('div', { class: 'gcs-dialog-foot' },
          h('button', { class: 'gcs-text-btn', onclick: () => { GCS.resetSettings(); render() } }, 'Reset to defaults'),
          h('span', { class: 'gcs-grow' }),
          h('button', { class: 'gcs-primary', onclick: off }, 'Done'))))
    document.body.append(dialog)
    document.addEventListener('keydown', esc, true)
    dialog._render = render
  }

  function settingsContent() {
    const s = GCS.settings
    const set = (k, v) => { GCS.saveSettings({ [k]: v }); dialog?._render() }
    const row = (label, desc, control) => h('div', { class: 'gcs-set-row' },
      h('div', { class: 'gcs-set-text' }, h('div', { class: 'gcs-set-label' }, label), desc ? h('div', { class: 'gcs-set-desc' }, desc) : null),
      control)
    const toggle = (k, label, desc) => row(label, desc, switchEl(!!s[k], v => set(k, v), label))
    const select = (k, label, options, desc, num) => row(label, desc, h('select', {
      class: 'gcs-select',
      onchange: e => set(k, num ? Number(e.target.value) : e.target.value),
    }, ...options.map(([v, l]) => h('option', { value: String(v), selected: String(s[k]) === String(v) }, l))))
    const text = (k, label, desc, placeholder) => row(label, desc, h('input', {
      class: 'gcs-input',
      value: s[k] ?? '',
      placeholder: placeholder || '',
      onchange: e => GCS.saveSettings({ [k]: e.target.value }),
    }))
    const section = (title, ...rows) => h('div', { class: 'gcs-section' }, h('div', { class: 'gcs-section-title' }, title), ...rows)

    return [
      section('General',
        text('fileNameFormat', 'File name', 'Use {title}, {date}, {time}, {timestamp}, {chat_id}, {model}', '{title}'),
        toggle('exportThinking', 'Export thinking process', 'Include Gemini’s “Show thinking” text when it is on the page'),
        toggle('exportSources', 'Export sources', 'List the sources cited under each reply'),
        toggle('promptHeadings', 'Prompt headings', 'In Markdown, head each turn with the first words of your prompt'),
        toggle('exportMetadata', 'Export metadata', 'Add title, link, model and date as front matter (Markdown) or meta tags (HTML)'),
        select('imageMode', 'Images in Markdown & JSON', [['embed', 'Embed in the file (base64)'], ['files', 'Separate files (.zip)'], ['omit', 'Leave out']])),
      section('PDF page',
        select('pageFormat', 'Page size', [['A4', 'A4'], ['Letter', 'Letter'], ['Legal', 'Legal'], ['A3', 'A3'], ['A5', 'A5']]),
        select('pageMargin', 'Margins', [['none', 'None'], ['narrow', 'Narrow'], ['normal', 'Normal'], ['wide', 'Wide']]),
        select('fontFamily', 'Font', [['system', 'System'], ['sans', 'Sans (Google Sans)'], ['serif', 'Serif'], ['mono', 'Monospace']]),
        select('fontSize', 'Font size', [10, 11, 12, 13, 14, 15, 16, 18].map(n => [n, `${n} px`]), null, true),
        toggle('darkMode', 'Dark mode', 'Dark background in PDF, PNG and HTML'),
        toggle('includeImages', 'Include images', 'Uploaded photos and generated images'),
        toggle('pageBreakPerPrompt', 'Page break per prompt'),
        toggle('tableOfContents', 'Table of contents', 'A list of your prompts on the first page'),
        toggle('removePageNumber', 'Remove page numbers')),
      section('Header',
        toggle('showTitle', 'Chat title'),
        toggle('showDate', 'Export date'),
        toggle('showModel', 'Model name'),
        toggle('showLink', 'Link to the chat')),
      section('Messages',
        toggle('showRoleLabels', 'Role labels'),
        text('userLabel', 'Your label', null, 'You'),
        text('assistantLabel', 'Gemini label', null, 'Gemini'),
        toggle('removeIcons', 'Remove icons')),
      section('Behaviour',
        toggle('showFloatingButton', 'Fallback Export button', 'Show a small button at the top right when the top bar has no room'),
        toggle('autoClosePrintTab', 'Close the print tab after saving')),
    ]
  }

  // ---------- popup commands ----------

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg?.type !== 'gcs-cmd') return
    const onChat = GCS.isChatPage()
    reply({ ok: true, onChat })
    if (!onChat) { GCS.toast('Open a Gemini chat to export it'); return }
    if (msg.cmd === 'open-selector') openPanel()
    else if (msg.cmd === 'settings') openSettings()
    else if (msg.cmd === 'quick-pdf') GCS.runExport('pdf')
    else GCS.runExport(msg.cmd)
  })

  // ---------- watch the page ----------

  let tick = null
  let scanTimer = null
  function onChange() {
    if (tick) return
    tick = setTimeout(() => {
      tick = null
      ensureButtons()
      if (state.panel && !state.loading && GCS.settings.autoScan) {
        const sig = signature()
        if (sig !== state.signature) {
          clearTimeout(scanTimer)
          const chatChanged = state.chatKey !== chatKey()
          scanTimer = setTimeout(() => scan({ loadAll: chatChanged }), chatChanged ? 1200 : 700)
          state.signature = sig
        }
      }
    }, 400)
  }

  GCS.on('settings', () => {
    ensureButtons()
    renderPanel()
  })

  async function init() {
    await GCS.settingsReady
    const theme = () => document.documentElement.classList.toggle('gcs-dark', document.body.classList.contains('dark-theme'))
    theme()
    new MutationObserver(theme).observe(document.body, { attributes: true, attributeFilter: ['class'] })
    new MutationObserver(onChange).observe(document.body, { childList: true, subtree: true })
    let href = location.href
    setInterval(() => { if (href !== location.href) { href = location.href; onChange() } }, 800)
    ensureButtons()
  }

  if (document.body) init()
  else document.addEventListener('DOMContentLoaded', init, { once: true })
})()
