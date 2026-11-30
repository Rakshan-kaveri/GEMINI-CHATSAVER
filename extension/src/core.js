// Shared helpers and settings for the content scripts (isolated world).
// Gemini enforces Trusted Types, so nothing here parses HTML strings:
// every element is built with DOM APIs.
(() => {
  const GCS = (globalThis.GCS = globalThis.GCS || {})

  GCS.defaults = {
    // General
    fileNameFormat: '{title}',
    exportThinking: true,
    exportSources: true,
    promptHeadings: false,
    exportMetadata: false,
    imageMode: 'embed', // embed | omit | files  (Markdown & JSON)
    autoScan: true,
    include: { prompt: true, reply: true, images: true },
    lastFormat: 'pdf',
    // PDF
    pageFormat: 'A4',
    pageMargin: 'normal',
    fontFamily: 'system',
    fontSize: 13,
    darkMode: false,
    includeImages: true,
    pageBreakPerPrompt: false,
    tableOfContents: false,
    showTitle: true,
    showDate: true,
    showLink: true,
    showModel: true,
    showRoleLabels: true,
    userLabel: 'You',
    assistantLabel: 'Gemini',
    removeIcons: false,
    removePageNumber: false,
    showFloatingButton: true,
    autoClosePrintTab: true,
  }

  GCS.settings = structuredClone(GCS.defaults)

  const listeners = {}
  GCS.on = (name, fn) => ((listeners[name] = listeners[name] || []).push(fn))
  GCS.emit = (name, data) => (listeners[name] || []).forEach((fn) => { try { fn(data) } catch (e) { console.error(e) } })

  GCS.settingsReady = chrome.storage.sync.get('settings').then((r) => {
    const saved = r.settings || {}
    Object.assign(GCS.settings, saved, { include: { ...GCS.defaults.include, ...(saved.include || {}) } })
  }).catch(() => {})

  GCS.saveSettings = (patch) => {
    Object.assign(GCS.settings, patch)
    chrome.storage.sync.set({ settings: GCS.settings }).catch(() => {})
    GCS.emit('settings', GCS.settings)
  }

  GCS.resetSettings = () => {
    GCS.settings = structuredClone(GCS.defaults)
    chrome.storage.sync.set({ settings: GCS.settings }).catch(() => {})
    GCS.emit('settings', GCS.settings)
  }

  GCS.sleep = (ms) => new Promise((r) => setTimeout(r, ms))

  /** h('div', {class: 'x', onclick}, child, 'text', [children]) */
  GCS.h = function h(tag, attrs, ...children) {
    const el = document.createElement(tag)
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v == null || v === false) continue
        if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v)
        else if (k === 'class') el.className = v
        else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v)
        else if (k === 'dataset') Object.assign(el.dataset, v)
        else if (k in el && typeof v !== 'string') el[k] = v
        else el.setAttribute(k, v === true ? '' : v)
      }
    }
    appendAll(el, children)
    return el
  }
  function appendAll(el, children) {
    for (const c of children.flat(Infinity)) {
      if (c == null || c === false) continue
      el.append(c instanceof Node ? c : String(c))
    }
  }

  const SVG = 'http://www.w3.org/2000/svg'
  /** Material-style 24px icon from one or more path strings. */
  GCS.icon = (paths, size = 20) => {
    const svg = document.createElementNS(SVG, 'svg')
    svg.setAttribute('viewBox', '0 -960 960 960')
    svg.setAttribute('width', size)
    svg.setAttribute('height', size)
    svg.setAttribute('fill', 'currentColor')
    svg.setAttribute('aria-hidden', 'true')
    for (const d of [].concat(paths)) {
      const p = document.createElementNS(SVG, 'path')
      p.setAttribute('d', d)
      svg.append(p)
    }
    return svg
  }

  // Material Symbols (rounded-ish) paths, 960 viewbox.
  GCS.ICONS = {
    download: 'M480-337q-8 0-15-2.5t-13-8.5L308-492q-12-12-11.5-28t11.5-28q12-12 28.5-12.5T365-549l75 75v-286q0-17 11.5-28.5T480-800q17 0 28.5 11.5T520-760v286l75-75q12-12 28.5-11.5T652-548q11 12 11.5 28T652-492L508-348q-6 6-13 8.5t-15 2.5ZM240-160q-33 0-56.5-23.5T160-240v-80q0-17 11.5-28.5T200-360q17 0 28.5 11.5T240-320v80h480v-80q0-17 11.5-28.5T760-360q17 0 28.5 11.5T800-320v80q0 33-23.5 56.5T720-160H240Z',
    checklist: 'M222-255 140-337q-11-11-11-28t11-28q11-11 28-11t28 11l54 54 141-141q11-11 28-11t28 11q11 11 11 28t-11 28L278-255q-12 12-28 12t-28-12Zm0-320-82-82q-11-11-11-28t11-28q11-11 28-11t28 11l54 54 141-141q11-11 28-11t28 11q11 11 11 28t-11 28L278-575q-12 12-28 12t-28-12Zm338 335q-17 0-28.5-11.5T520-280q0-17 11.5-28.5T560-320h240q17 0 28.5 11.5T840-280q0 17-11.5 28.5T800-240H560Zm0-320q-17 0-28.5-11.5T520-600q0-17 11.5-28.5T560-640h240q17 0 28.5 11.5T840-600q0 17-11.5 28.5T800-560H560Z',
    pdf: 'M360-460h40v-80h40q17 0 28.5-11.5T480-580v-40q0-17-11.5-28.5T440-660h-80v200Zm40-120v-40h40v40h-40Zm120 120h80q17 0 28.5-11.5T640-500v-120q0-17-11.5-28.5T600-660h-80v200Zm40-40v-120h40v120h-40Zm120 40h40v-80h40v-40h-40v-40h40v-40h-80v200ZM320-240q-33 0-56.5-23.5T240-320v-480q0-33 23.5-56.5T320-880h480q33 0 56.5 23.5T880-800v480q0 33-23.5 56.5T800-240H320Zm0-80h480v-480H320v480ZM160-80q-33 0-56.5-23.5T80-160v-520q0-17 11.5-28.5T120-720q17 0 28.5 11.5T160-680v520h520q17 0 28.5 11.5T720-120q0 17-11.5 28.5T680-80H160Zm160-720v480-480Z',
    markdown: 'm640-360 120-120-42-43-48 48v-125h-60v125l-48-48-42 43 120 120ZM160-160q-33 0-56.5-23.5T80-240v-480q0-33 23.5-56.5T160-800h640q33 0 56.5 23.5T880-720v480q0 33-23.5 56.5T800-160H160Zm0-80h640v-480H160v480Zm0 0v-480 480Zm60-120h60v-180h40v120h60v-120h40v180h60v-200q0-17-11.5-28.5T440-600H260q-17 0-28.5 11.5T220-560v200Z',
    code: 'm193-479 155 155q11 11 11 28t-11 28q-11 11-28 11t-28-11L108-452q-6-6-8.5-13T97-480q0-8 2.5-15t8.5-13l184-184q12-12 28.5-12t28.5 12q12 12 12 28.5T349-635L193-479Zm574-2L612-636q-11-11-11-28t11-28q11-11 28-11t28 11l184 184q6 6 8.5 13t2.5 15q0 8-2.5 15t-8.5 13L668-268q-12 12-28 11.5T612-269q-12-12-12-28.5t12-28.5l155-155Z',
    json: 'M560-160v-80h120q17 0 28.5-11.5T720-280v-80q0-38 22-69t58-44v-14q-36-13-58-44t-22-69v-80q0-17-11.5-28.5T680-720H560v-80h120q50 0 85 35t35 85v80q0 17 11.5 28.5T840-560h40v160h-40q-17 0-28.5 11.5T800-360v80q0 50-35 85t-85 35H560Zm-280 0q-50 0-85-35t-35-85v-80q0-17-11.5-28.5T120-400H80v-160h40q17 0 28.5-11.5T160-600v-80q0-50 35-85t85-35h120v80H280q-17 0-28.5 11.5T240-680v80q0 38-22 69t-58 44v14q36 13 58 44t22 69v80q0 17 11.5 28.5T280-240h120v80H280Z',
    text: 'M320-440h320q17 0 28.5-11.5T680-480q0-17-11.5-28.5T640-520H320q-17 0-28.5 11.5T280-480q0 17 11.5 28.5T320-440Zm0 120h200q17 0 28.5-11.5T560-360q0-17-11.5-28.5T520-400H320q-17 0-28.5 11.5T280-360q0 17 11.5 28.5T320-320Zm0-240h320q17 0 28.5-11.5T680-600q0-17-11.5-28.5T640-640H320q-17 0-28.5 11.5T280-600q0 17 11.5 28.5T320-560ZM200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h560q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120H200Zm0-80h560v-560H200v560Zm0-560v560-560Z',
    image: 'M200-120q-33 0-56.5-23.5T120-200v-560q0-33 23.5-56.5T200-840h560q33 0 56.5 23.5T840-760v560q0 33-23.5 56.5T760-120H200Zm0-80h560v-560H200v560Zm80-80h400q12 0 18-11t-2-21L586-459q-6-8-16-8t-16 8L450-320l-74-99q-6-8-16-8t-16 8l-80 107q-8 10-2 21t18 11Zm-80 80v-560 560Z',
    copy: 'M360-240q-33 0-56.5-23.5T280-320v-480q0-33 23.5-56.5T360-880h360q33 0 56.5 23.5T800-800v480q0 33-23.5 56.5T720-240H360Zm0-80h360v-480H360v480ZM200-80q-33 0-56.5-23.5T120-160v-520q0-17 11.5-28.5T160-720q17 0 28.5 11.5T200-680v520h400q17 0 28.5 11.5T640-120q0 17-11.5 28.5T600-80H200Zm160-240v-480 480Z',
    settings: 'M433-80q-27 0-46.5-18T363-142l-9-66q-13-5-24.5-12T307-235l-62 26q-25 11-50 2t-39-32l-47-82q-14-23-8-49t27-43l53-40q-1-7-1-13.5v-27q0-6.5 1-13.5l-53-40q-21-17-27-43t8-49l47-82q14-23 39-32t50 2l62 26q11-8 23-15t24-12l9-66q4-26 23.5-44t46.5-18h94q27 0 46.5 18t23.5 44l9 66q13 5 24.5 12t22.5 15l62-26q25-11 50-2t39 32l47 82q14 23 8 49t-27 43l-53 40q1 7 1 13.5v27q0 6.5-2 13.5l53 40q21 17 27 43t-8 49l-48 82q-14 23-39 32t-50-2l-60-26q-11 8-23 15t-24 12l-9 66q-4 26-23.5 44T527-80h-94Zm49-260q58 0 99-41t41-99q0-58-41-99t-99-41q-59 0-99.5 41T342-480q0 58 40.5 99t99.5 41Z',
    close: 'M480-424 284-228q-11 11-28 11t-28-11q-11-11-11-28t11-28l196-196-196-196q-11-11-11-28t11-28q11-11 28-11t28 11l196 196 196-196q11-11 28-11t28 11q11 11 11 28t-11 28L536-480l196 196q11 11 11 28t-11 28q-11 11-28 11t-28-11L480-424Z',
    refresh: 'M480-160q-134 0-227-93t-93-227q0-134 93-227t227-93q69 0 132 28.5T720-690v-70q0-17 11.5-28.5T760-800q17 0 28.5 11.5T800-760v200q0 17-11.5 28.5T760-520H560q-17 0-28.5-11.5T520-560q0-17 11.5-28.5T560-600h128q-32-56-87.5-88T480-720q-100 0-170 70t-70 170q0 100 70 170t170 70q68 0 124.5-34.5T692-367q8-14 22.5-19.5t29.5-.5q16 5 23 21t-1 30q-41 80-117 128t-169 48Z',
    check: 'm382-354 339-339q12-12 28-12t28 12q12 12 12 28.5T777-636L410-268q-12 12-28 12t-28-12L182-440q-12-12-11.5-28.5T183-497q12-12 28.5-12t28.5 12l142 143Z',
    expand: 'M480-361q-8 0-15-2.5t-13-8.5L268-556q-11-11-11-28t11-28q11-11 28-11t28 11l156 156 156-156q11-11 28-11t28 11q11 11 11 28t-11 28L508-372q-6 6-13 8.5t-15 2.5Z',
    sparkle: 'M480-80q-8 0-14-5.5T458-99q-15-73-56-133t-101-101q-60-41-133-56-8-2-13.5-8T149-411q0-8 5.5-14t13.5-8q73-15 133-56t101-101q41-60 56-133 2-8 8-13.5t14-5.5q8 0 14 5.5t8 13.5q15 73 56 133t101 101q60 41 133 56 8 2 13.5 8t5.5 14q0 8-5.5 14t-13.5 8q-73 15-133 56T558-232q-41 60-56 133-2 8-8 13.5T480-80Z',
  }

  GCS.escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

  GCS.pad = (n) => String(n).padStart(2, '0')

  GCS.formatDate = (d = new Date()) => `${d.getFullYear()}-${GCS.pad(d.getMonth() + 1)}-${GCS.pad(d.getDate())}`
  GCS.formatTime = (d = new Date()) => `${GCS.pad(d.getHours())}-${GCS.pad(d.getMinutes())}-${GCS.pad(d.getSeconds())}`

  /** File name (without extension) from the user's format. */
  GCS.fileName = (meta) => {
    const now = new Date()
    const vars = {
      title: meta.title,
      date: GCS.formatDate(now),
      time: GCS.formatTime(now),
      timestamp: String(now.getTime()),
      chat_id: meta.chatId || 'chat',
      model: meta.model || 'Gemini',
    }
    const raw = (GCS.settings.fileNameFormat || '{title}').replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m))
    const clean = raw.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 150)
    return clean || 'Gemini chat'
  }

  GCS.download = (blob, name) => {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = name
    a.style.display = 'none'
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }

  GCS.copyText = async (text) => {
    try {
      await navigator.clipboard.writeText(text)
      return true
    }
    catch {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.cssText = 'position:fixed;left:-9999px;top:0'
      document.body.append(ta)
      ta.select()
      const ok = document.execCommand('copy')
      ta.remove()
      return ok
    }
  }
})()
