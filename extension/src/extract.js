// Reads the Gemini conversation from the page DOM and turns each reply into
// a small, clean element tree (p, lists, tables, code, math, images) that the
// exporters can serialize. Nothing is sent anywhere.
(() => {
  const GCS = globalThis.GCS

  const SEL = {
    scroller: 'infinite-scroller.chat-history, infinite-scroller[data-test-id="chat-history-container"], infinite-scroller',
    turn: '.conversation-container',
    userQuery: 'user-query',
    modelResponse: 'model-response',
    markdown: 'message-content .markdown, .markdown.markdown-main-panel, message-content',
    thoughts: 'model-thoughts, thinking-overlay',
    modelButton: '[data-test-id="bard-mode-menu-button"], bard-mode-switcher button',
  }
  GCS.SEL = SEL

  GCS.getChatId = () => {
    const m = location.pathname.match(/\/(?:app|gem\/[^/]+|u\/\d+\/app)\/([\w-]{6,})/) || location.pathname.match(/\/app\/([\w-]+)/)
    return m ? m[1] : ''
  }

  GCS.getTitle = () => {
    let t = document.title.replace(/\s*[-–|]\s*(Google\s+)?Gemini\s*$/i, '').trim()
    if (!t || /^(google\s+)?gemini$/i.test(t)) {
      const sel = document.querySelector('.conversation.selected .conversation-title, [data-test-id="conversation"].selected, a.selected .conversation-title')
      t = sel?.textContent?.trim() || ''
    }
    if (!t) {
      const first = document.querySelector(`${SEL.turn} ${SEL.userQuery}`)
      t = promptText(first).split('\n')[0].slice(0, 60)
    }
    return t || 'Gemini chat'
  }

  GCS.getModel = () => {
    const el = document.querySelector('[data-test-id="bard-mode-menu-button"] .picker-primary-text') || document.querySelector(SEL.modelButton)
    const t = el?.textContent?.replace(/\s+/g, ' ').trim()
    return t ? t.replace(/arrow_drop_down|keyboard_arrow_down|expand_more/g, '').trim() : ''
  }

  GCS.getMeta = () => ({
    title: GCS.getTitle(),
    chatId: GCS.getChatId(),
    model: GCS.getModel(),
    url: location.origin + location.pathname,
    exportedAt: new Date(),
  })

  GCS.isChatPage = () => !!document.querySelector(SEL.turn) || !!GCS.getChatId()
  GCS.turnCount = () => document.querySelectorAll(SEL.turn).length

  /**
   * Gemini only keeps the latest turns of a long chat in the page. Scroll the
   * history to the top until no more turns load, then go back to the bottom.
   */
  GCS.loadAllTurns = async (onProgress) => {
    const sc = document.querySelector(SEL.scroller)
    if (!sc) return
    let last = GCS.turnCount()
    let stable = 0
    for (let i = 0; i < 150 && stable < 3; i++) {
      sc.scrollTop = 0
      sc.dispatchEvent(new Event('scroll'))
      await GCS.sleep(stable ? 450 : 700)
      const n = GCS.turnCount()
      if (n === last && sc.scrollTop <= 2) stable++
      else { stable = 0; last = n; onProgress?.(n) }
    }
    sc.scrollTop = sc.scrollHeight
  }

  // ---------- prompts ----------

  function promptText(uq) {
    if (!uq) return ''
    const lines = uq.querySelectorAll('.query-text-line')
    if (lines.length) return Array.from(lines, l => l.textContent.replace(/ /g, ' ').trimEnd()).join('\n').trim()
    const q = uq.querySelector('.query-text') || uq.querySelector('.query-content')
    if (!q) return ''
    const c = q.cloneNode(true)
    c.querySelectorAll('.cdk-visually-hidden, h5, button, mat-icon').forEach(e => e.remove())
    return c.textContent.trim()
  }

  function promptImages(uq) {
    const seen = new Set()
    const out = []
    uq.querySelectorAll('user-query-file-preview img, .file-preview-container img, .query-file-preview img, .user-query-image img').forEach((img) => {
      if (seen.has(img)) return
      seen.add(img)
      out.push({ el: img, ai: false })
    })
    return out
  }

  function promptFiles(uq) {
    const out = []
    uq.querySelectorAll('user-query-file-preview').forEach((p) => {
      if (p.querySelector('img')) return
      const name = p.querySelector('[class*="name"], [data-test-id*="name"]')?.textContent?.trim()
        || p.getAttribute('aria-label') || p.textContent.replace(/\s+/g, ' ').trim()
      if (name) out.push(name.slice(0, 120))
    })
    return out
  }

  // ---------- replies ----------

  const KEEP = new Set(['p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'blockquote',
    'strong', 'b', 'em', 'i', 'u', 's', 'del', 'a', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'sup', 'sub', 'code', 'mark'])
  const BLOCK = new Set(['p', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'blockquote', 'pre', 'table', 'div'])
  const REMOVE = [
    'button:not(:has(img))', 'mat-icon', 'gem-icon', '.cdk-visually-hidden', 'sources-carousel-inline', 'source-footnote',
    'source-inline-chip', 'sup.superscript', 'message-actions', 'copy-button', 'download-generated-image-button',
    'share-button', '.hide-from-message-actions', '.table-footer', 'svg', 'style', 'script', 'template', '[role="tooltip"]',
    '.overlay-buttons', '.image-actions', 'mat-menu', 'gem-popover', 'freemium-rag-disclaimer', '.export-sheets-button-container',
  ].join(',')

  function isBlockNode(n) {
    return n.nodeType === 1 && (BLOCK.has(n.tagName.toLowerCase()) || n.classList.contains('ce-math-block') || n.classList.contains('ce-gallery'))
  }

  function mathTex(el) {
    const own = el.getAttribute('data-math')
    if (own) return own
    const inner = el.querySelector('[data-math]')?.getAttribute('data-math')
    if (inner) return inner
    return el.querySelector('annotation[encoding="application/x-tex"]')?.textContent || ''
  }

  function codeLang(el) {
    let lang = el.querySelector('.code-block-decoration > span, .code-block-decoration span')?.textContent?.trim() || ''
    if (!lang) {
      const deco = el.querySelector('.code-block-decoration')?.cloneNode(true)
      deco?.querySelectorAll('button, mat-icon, gem-icon').forEach(b => b.remove())
      lang = deco?.textContent?.trim() || ''
    }
    if (!lang) {
      const cls = el.querySelector('code')?.className || ''
      lang = (cls.match(/language-([\w+#-]+)/) || [])[1] || ''
    }
    return lang.replace(/\s+/g, '').toLowerCase().slice(0, 30)
  }

  function makePre(text, lang) {
    const pre = document.createElement('pre')
    const code = document.createElement('code')
    if (lang) code.className = `language-${lang}`
    code.dataset.lang = lang
    code.textContent = text.replace(/\n$/, '')
    pre.append(code)
    return pre
  }

  /** Wrap runs of inline nodes in <p> when they sit next to block nodes. */
  function paragraphize(nodes) {
    if (!nodes.some(isBlockNode)) return nodes
    const out = []
    let run = []
    const flush = () => {
      if (run.some(n => n.nodeType !== 3 || n.textContent.trim())) {
        const p = document.createElement('p')
        p.append(...run)
        out.push(p)
      }
      run = []
    }
    for (const n of nodes) {
      if (isBlockNode(n)) { flush(); out.push(n) }
      else run.push(n)
    }
    flush()
    return out
  }

  /**
   * Builds a clean copy of a reply. Reads the live element (never mutates it).
   * ctx.images collects {el, ai}; each image becomes <img data-ce-ref="n">.
   */
  function sanitize(node, ctx) {
    if (node.nodeType === 3) return [document.createTextNode(node.textContent)]
    if (node.nodeType !== 1) return []
    const el = node
    const tag = el.tagName.toLowerCase()

    if (el.matches('.math-inline, .math-block, [data-math], .katex-display, .katex')) {
      const tex = mathTex(el)
      if (tex) {
        const block = el.matches('.math-block, .katex-display') || !!el.querySelector('.katex-display')
        const m = document.createElement(block ? 'div' : 'span')
        m.className = block ? 'ce-math-block' : 'ce-math'
        m.dataset.tex = tex
        m.textContent = block ? `\\[${tex}\\]` : `\\(${tex}\\)`
        return [m]
      }
    }

    if (tag === 'code-block' || (el.classList.contains('code-block') && !el.closest('code-block'))) {
      const code = el.querySelector('code') || el.querySelector('pre')
      return code ? [makePre(code.textContent, codeLang(el))] : []
    }
    if (tag === 'pre') {
      const code = el.querySelector('code') || el
      return [makePre(code.textContent, codeLang(el))]
    }

    if (tag === 'table-block' || el.classList.contains('table-block')) {
      const table = el.querySelector('table')
      return table ? sanitize(table, ctx) : []
    }

    if (tag === 'img') {
      const w = el.naturalWidth || el.width || Number(el.getAttribute('width')) || 0
      if (el.complete && w && w < 40) return [] // favicons, avatars
      if (el.closest('source-inline-chip, sources-list, .source-favicon')) return []
      const n = ctx.images.length
      ctx.images.push({ el, ai: !!el.closest('generated-image, single-image, .generated-image, .attachment-container.generated-images') })
      const img = document.createElement('img')
      img.dataset.ceRef = String(n)
      img.alt = el.alt || (ctx.images[n].ai ? 'Generated image' : 'Image')
      return [img]
    }

    if (el.matches(REMOVE)) return []
    if (el.hidden || el.getAttribute('aria-hidden') === 'true') return []

    const kids = Array.from(el.childNodes).flatMap(c => sanitize(c, ctx))

    if (KEEP.has(tag)) {
      const out = document.createElement(tag)
      if (tag === 'a') {
        const href = el.getAttribute('href') || ''
        if (/^(https?:|mailto:)/i.test(href)) out.setAttribute('href', href)
      }
      if (tag === 'ol' && el.getAttribute('start')) out.setAttribute('start', el.getAttribute('start'))
      if ((tag === 'td' || tag === 'th')) {
        for (const a of ['colspan', 'rowspan']) if (el.getAttribute(a)) out.setAttribute(a, el.getAttribute(a))
      }
      out.append(...(['li', 'blockquote', 'td', 'th'].includes(tag) ? paragraphize(kids) : kids))
      if (tag === 'p' && !out.textContent.trim() && !out.querySelector('img')) return []
      return [out]
    }

    // Wrapper elements (div, span, Angular components): keep the children.
    if (tag === 'div' && kids.length && !kids.some(isBlockNode) && kids.some(k => k.nodeType !== 3 || k.textContent.trim())) {
      // A div that only holds inline content reads as a paragraph.
      if (kids.every(k => k.nodeType === 1 && k.tagName === 'IMG' || (k.nodeType === 3 && !k.textContent.trim()))) {
        const g = document.createElement('div')
        g.className = 'ce-gallery'
        g.append(...kids.filter(k => k.nodeType === 1))
        return [g]
      }
      const p = document.createElement('p')
      p.append(...kids)
      return [p]
    }
    return kids
  }

  function cleanTree(root, images) {
    const out = document.createElement('div')
    out.className = 'ce-content'
    out.append(...paragraphize(Array.from(root.childNodes).flatMap(c => sanitize(c, { images }))))
    // Drop empty paragraphs left behind by removed widgets.
    out.querySelectorAll('p').forEach((p) => {
      if (!p.textContent.trim() && !p.querySelector('img')) p.remove()
    })
    return out
  }

  function replySources(mr, md) {
    const list = []
    const seen = new Set()
    const add = (title, url) => {
      title = (title || '').replace(/\s+/g, ' ').trim()
      const key = url || title
      if (!key || seen.has(key)) return
      seen.add(key)
      list.push({ title: title || url, url: url || '' })
    }
    mr.querySelectorAll('sources-list a[href], .sources-list a[href]').forEach(a => add(a.textContent || a.getAttribute('aria-label'), a.href))
    ;(md || mr).querySelectorAll('.source-title').forEach(s => add(s.textContent, ''))
    return list
  }

  function extractTurn(el, index) {
    const uq = el.querySelector(SEL.userQuery)
    const mr = el.querySelector(SEL.modelResponse)
    const turn = { id: el.id || `turn-${index}`, index, prompt: null, reply: null }

    if (uq) {
      const text = promptText(uq)
      const images = promptImages(uq)
      const files = promptFiles(uq)
      if (text || images.length || files.length) turn.prompt = { text, images, files }
    }

    if (mr) {
      const mds = mr.querySelectorAll(SEL.markdown)
      // Several drafts can exist; the visible one is the one with layout.
      const md = Array.from(mds).find(m => m.offsetParent !== null) || mds[0]
      const images = []
      const content = md ? cleanTree(md, images) : document.createElement('div')
      let thoughts = null
      const th = mr.querySelector(SEL.thoughts)
      if (th && th.textContent.trim()) {
        const body = th.querySelector('.thoughts-content, .markdown, message-content') || th
        const t = cleanTree(body, [])
        t.querySelectorAll('img').forEach(i => i.remove())
        if (t.textContent.trim().length > 20) thoughts = t
      }
      const footer = mr.querySelector('.response-footer')
      const pending = footer ? !footer.classList.contains('complete') : false
      turn.reply = {
        content,
        images,
        thoughts,
        sources: replySources(mr, md),
        text: content.textContent.replace(/\s+/g, ' ').trim(),
        pending,
      }
    }
    return turn
  }

  GCS.extractTurns = () => Array.from(document.querySelectorAll(SEL.turn))
    .map((el, i) => extractTurn(el, i))
    .filter(t => t.prompt || t.reply)

  // ---------- images ----------

  const imageCache = new Map()

  async function waitForSrc(img, ms = 4000) {
    const end = Date.now() + ms
    while (Date.now() < end) {
      const src = img.currentSrc || img.src
      if (src && img.complete && img.naturalWidth) return src
      await GCS.sleep(150)
    }
    return img.currentSrc || img.src
  }

  function canvasData(img) {
    const w = img.naturalWidth
    const h = img.naturalHeight
    if (!w || !h) return null
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    c.getContext('2d').drawImage(img, 0, 0)
    // Large photos as JPEG to keep files small; small/transparent ones as PNG.
    return w * h > 400_000 ? c.toDataURL('image/jpeg', 0.92) : c.toDataURL('image/png')
  }

  function blobToData(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader()
      r.onload = () => resolve(r.result)
      r.onerror = () => reject(r.error)
      r.readAsDataURL(blob)
    })
  }

  /** Full-size variant of a Google image URL (uploads are shown as 512px previews). */
  function fullSize(src) {
    try {
      const u = new URL(src)
      if (!u.hostname.endsWith('googleusercontent.com')) return null
      if (/=[swh]\d+[^/]*$/.test(u.pathname)) return src.replace(/=[swh]\d+[^/]*$/, '=s0')
      return `${src}=s0`
    }
    catch { return null }
  }

  /**
   * Load a URL as a normal page image. For Google's /gg/ links this makes the
   * redirect happen in a way Google accepts, so the background worker can see
   * the final URL and download it.
   */
  function primeImage(url) {
    return new Promise((resolve) => {
      const img = new Image()
      const done = ok => { clearTimeout(timer); resolve(ok) }
      const timer = setTimeout(() => done(false), 10000)
      img.onload = () => done(true)
      img.onerror = () => done(false)
      img.src = url
    })
  }

  /** Ask the MAIN-world helper (src/page-helper.js) to draw a page image. */
  function pageCanvas(src) {
    return new Promise((resolve) => {
      const id = Math.random().toString(36).slice(2)
      const onMsg = (e) => {
        const d = e.data
        if (e.source !== window || !d || d.source !== 'gcs-main' || d.id !== id) return
        window.removeEventListener('message', onMsg)
        clearTimeout(timer)
        resolve(d.data || null)
      }
      const timer = setTimeout(() => { window.removeEventListener('message', onMsg); resolve(null) }, 4000)
      window.addEventListener('message', onMsg)
      window.postMessage({ source: 'gcs-iso', type: 'img', id, src }, location.origin)
    })
  }

  async function viaWorker(url) {
    const r = await chrome.runtime.sendMessage({ type: 'gcs-fetch-image', url })
    if (!r?.dataUrl) throw new Error(r?.error || 'worker fetch failed')
    return r.dataUrl
  }

  GCS.imageStats = { ok: 0, failed: 0 }

  /**
   * Data URL for a page image. Tries, in order:
   *  blob/same-origin: canvas here, then canvas in the page's own world;
   *  Google CDN: full-size then original via fetch, then via the background worker;
   *  finally a canvas copy of the visible image.
   */
  GCS.imageData = async (img) => {
    let src = img.currentSrc || img.src
    if (src?.startsWith('data:')) return src
    if (!src || !img.complete || !img.naturalWidth) {
      img.scrollIntoView({ block: 'center' })
      src = await waitForSrc(img)
    }
    if (!src) { GCS.imageStats.failed++; return null }
    if (src.startsWith('data:')) return src
    if (imageCache.has(src)) return imageCache.get(src)

    const attempts = []
    const local = src.startsWith('blob:') || (() => { try { return new URL(src).origin === location.origin } catch { return false } })()
    if (local) {
      attempts.push(['canvas', () => canvasData(img)])
      attempts.push(['page canvas', () => pageCanvas(src)])
    }
    else {
      const big = fullSize(src)
      if (big && big !== src) attempts.push(['full size', async () => { await primeImage(big); return viaWorker(big) }])
      attempts.push(['original', async () => { await primeImage(src); return viaWorker(src) }])
      attempts.push(['canvas', () => canvasData(img)])
      attempts.push(['page canvas', () => pageCanvas(src)])
    }

    let data = null
    for (const [name, run] of attempts) {
      try {
        data = await run()
        if (data) { console.debug(`[ChatSaver] image captured via ${name}`); break }
      }
      catch (e) { console.debug(`[ChatSaver] image ${name} failed:`, e?.message || e) }
    }
    if (data) GCS.imageStats.ok++
    else {
      GCS.imageStats.failed++
      console.warn('[ChatSaver] could not capture image', src.slice(0, 80))
    }
    imageCache.set(src, data)
    return data
  }

  /** Small thumbnail for the side panel (falls back to the original src). */
  GCS.thumbSrc = img => img.currentSrc || img.src || ''
})()
