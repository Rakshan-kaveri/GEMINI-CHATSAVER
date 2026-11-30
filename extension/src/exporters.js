// Export pipeline: gather the chosen turns, resolve images, then write
// PDF / PNG (via the print page), Markdown, HTML, Text or JSON.
(() => {
  const GCS = globalThis.GCS

  /**
   * Picks what goes into the export.
   * plan: [{ turn, prompt: bool, reply: bool, images: bool }]
   */
  GCS.planFromTurns = (turns, selection) => {
    const inc = GCS.settings.include
    return turns.map((turn) => {
      const sel = selection?.get(turn.id)
      if (selection && (!sel || !sel.selected)) return null
      return {
        turn,
        prompt: !!turn.prompt && inc.prompt && (sel ? sel.prompt : true),
        reply: !!turn.reply && inc.reply && (sel ? sel.reply : true),
        images: inc.images && (sel ? sel.images : true),
      }
    }).filter(p => p && (p.prompt || p.reply))
  }

  /**
   * Resolves the plan into plain data: prompt text/images and reply nodes with
   * <img> src filled according to imageMode ('embed' | 'omit' | 'files').
   * For 'files', images are collected into `files` and referenced by path.
   */
  async function materialize(plan, imageMode, onProgress) {
    const files = []
    const items = []
    let done = 0
    const total = plan.reduce((n, p) => n + (p.images ? (p.prompt ? p.turn.prompt.images.length : 0) + (p.reply ? p.turn.reply.images.length : 0) : 0), 0)

    const omitting = imageMode === 'omit' || imageMode === 'omit-marker'
    const resolve = async (img) => {
      const data = await GCS.imageData(img.el)
      onProgress?.(++done, total)
      if (!data) return null
      if (imageMode !== 'files') return data
      const m = data.match(/^data:image\/(\w+);base64,(.*)$/)
      if (!m) return data // remote URL fallback
      const ext = m[1] === 'jpeg' ? 'jpg' : m[1]
      const name = `images/image-${String(files.length + 1).padStart(3, '0')}.${ext}`
      files.push({ name, base64: m[2] })
      return name
    }

    for (const p of plan) {
      const t = p.turn
      const item = { index: t.index, id: t.id, prompt: null, reply: null }
      if (p.prompt) {
        const images = []
        if (p.images && !omitting) {
          for (const img of t.prompt.images) {
            const src = await resolve(img)
            if (src) images.push(src)
          }
        }
        item.prompt = { text: t.prompt.text, images, files: t.prompt.files, omittedImages: (p.images && omitting) ? t.prompt.images.length : 0 }
      }
      if (p.reply) {
        const content = t.reply.content.cloneNode(true)
        const imgs = Array.from(content.querySelectorAll('img[data-ce-ref]'))
        for (const el of imgs) {
          const ref = t.reply.images[Number(el.dataset.ceRef)]
          if (!ref || !p.images || omitting) {
            if (ref && p.images && imageMode === 'omit-marker') el.dataset.omitted = '1'
            else el.remove()
            continue
          }
          const src = await resolve(ref)
          if (src) el.setAttribute('src', src)
          else el.remove()
        }
        content.querySelectorAll('.ce-gallery:empty').forEach(g => g.remove())
        const thoughts = GCS.settings.exportThinking && t.reply.thoughts ? t.reply.thoughts : null
        item.reply = {
          content,
          thoughts,
          sources: GCS.settings.exportSources ? t.reply.sources : [],
        }
      }
      items.push(item)
    }
    return { items, files }
  }

  // ---------- formats ----------

  function docItems(items) {
    return items.map(it => ({
      index: it.index,
      prompt: it.prompt,
      reply: it.reply && {
        html: it.reply.content.innerHTML,
        thoughtsHtml: it.reply.thoughts ? it.reply.thoughts.innerHTML : '',
        sources: it.reply.sources,
      },
    }))
  }

  function promptHeading(text, n) {
    const line = (text || '').split('\n').find(l => l.trim()) || ''
    const words = line.trim().split(/\s+/).slice(0, 8).join(' ')
    return words ? (line.trim().split(/\s+/).length > 8 ? `${words}…` : words) : `Prompt ${n}`
  }

  function markdownDoc(items, meta) {
    const s = GCS.settings
    const out = []
    if (s.exportMetadata) {
      out.push('---', `title: ${JSON.stringify(meta.title)}`, `source: ${meta.url}`, `model: ${JSON.stringify(meta.model || 'Gemini')}`, `exported: ${meta.exportedAt.toISOString()}`, '---', '')
    }
    out.push(`# ${meta.title}`, '')
    const bits = []
    if (s.showDate) bits.push(meta.exportedAt.toLocaleString())
    if (s.showModel && meta.model) bits.push(meta.model)
    if (s.showLink) bits.push(`[Open in Gemini](${meta.url})`)
    if (bits.length) out.push(`_${bits.join(' · ')}_`, '')
    let n = 0
    for (const it of items) {
      if (it.prompt) {
        n++
        out.push(s.promptHeadings ? `## ${promptHeading(it.prompt.text, n)}` : `## ${s.userLabel || 'You'}`, '')
        if (s.promptHeadings) out.push(`**${s.userLabel || 'You'}:**`, '')
        for (const src of it.prompt.images) out.push(`![Uploaded image](${src})`, '')
        if (it.prompt.omittedImages && GCS.settings.imageMode === 'omit') out.push('[image]', '')
        for (const f of it.prompt.files || []) out.push(`📄 ${f}`, '')
        if (it.prompt.text) out.push(it.prompt.text.split('\n').join('  \n'), '')
      }
      if (it.reply) {
        out.push(s.promptHeadings ? `**${s.assistantLabel || 'Gemini'}:**` : `## ${s.assistantLabel || 'Gemini'}`, '')
        if (it.reply.thoughts) {
          out.push('<details>', '<summary>Show thinking</summary>', '', GCS.toMarkdown(it.reply.thoughts), '', '</details>', '')
        }
        out.push(GCS.toMarkdown(it.reply.content), '')
        if (it.reply.sources.length) {
          out.push('**Sources**', '', ...it.reply.sources.map((src, i) => `${i + 1}. ${src.url ? `[${src.title}](${src.url})` : src.title}`), '')
        }
      }
      out.push('---', '')
    }
    return `${out.join('\n').replace(/\n{3,}/g, '\n\n').trim().replace(/\n+---$/, '')}\n`
  }

  function textDoc(items, meta) {
    const s = GCS.settings
    const out = [meta.title, '='.repeat(Math.min(meta.title.length, 60)), '']
    if (s.showDate || s.showLink) out.push([s.showDate ? meta.exportedAt.toLocaleString() : '', s.showLink ? meta.url : ''].filter(Boolean).join(' · '), '')
    for (const it of items) {
      if (it.prompt) {
        out.push(`${s.userLabel || 'You'}:`)
        if (it.prompt.images.length || it.prompt.omittedImages) out.push(`[${it.prompt.images.length || it.prompt.omittedImages} image(s)]`)
        for (const f of it.prompt.files || []) out.push(`[file: ${f}]`)
        if (it.prompt.text) out.push(it.prompt.text)
        out.push('')
      }
      if (it.reply) {
        out.push(`${s.assistantLabel || 'Gemini'}:`)
        if (it.reply.thoughts) out.push('[Thinking]', GCS.toText(it.reply.thoughts), '[/Thinking]', '')
        out.push(GCS.toText(it.reply.content))
        if (it.reply.sources.length) out.push('', 'Sources:', ...it.reply.sources.map((src, i) => `${i + 1}. ${src.title}${src.url ? ` (${src.url})` : ''}`))
        out.push('')
      }
      out.push('----------------------------------------', '')
    }
    return out.join('\n').trim() + '\n'
  }

  function jsonDoc(items, meta) {
    const messages = []
    for (const it of items) {
      if (it.prompt) {
        messages.push({ role: 'user', turn: it.index + 1, text: it.prompt.text, images: it.prompt.images, files: it.prompt.files || [] })
      }
      if (it.reply) {
        const images = Array.from(it.reply.content.querySelectorAll('img[src]'), i => i.getAttribute('src'))
        messages.push({
          role: 'model',
          turn: it.index + 1,
          markdown: GCS.toMarkdown(it.reply.content),
          html: it.reply.content.innerHTML,
          thinking: it.reply.thoughts ? GCS.toMarkdown(it.reply.thoughts) : undefined,
          images,
          sources: it.reply.sources,
        })
      }
    }
    return JSON.stringify({
      title: meta.title,
      id: meta.chatId,
      url: meta.url,
      model: meta.model || undefined,
      exported_at: meta.exportedAt.toISOString(),
      source: 'gemini.google.com',
      messages,
    }, null, 2)
  }

  async function zipWith(mainName, mainText, files, base) {
    const zip = new JSZip()
    zip.file(mainName, mainText)
    for (const f of files) zip.file(f.name, f.base64, { base64: true })
    const blob = await zip.generateAsync({ type: 'blob' })
    GCS.download(blob, `${base}.zip`)
  }

  function sendToPrintPage(html, title, mode) {
    return chrome.runtime.sendMessage({ type: 'gcs-print', html, title, mode, autoClose: GCS.settings.autoClosePrintTab })
  }

  /**
   * format: pdf | png | markdown | html | text | json | copy
   * opts.selection: Map from the side panel (undefined = whole chat)
   */
  GCS.runExport = async (format, opts = {}) => {
    await GCS.settingsReady
    const toast0 = GCS.toast?.('Preparing export…', { sticky: true })
    GCS.imageStats.ok = 0
    GCS.imageStats.failed = 0
    const missed = () => (GCS.imageStats.failed ? ` · ${GCS.imageStats.failed} image${GCS.imageStats.failed > 1 ? 's' : ''} couldn't be saved` : '')
    const toast = toast0 && { ...toast0, done: m => toast0.done(m + missed()) }
    try {
      if (!opts.selection) {
        await GCS.loadAllTurns(n => toast?.update(`Loading earlier messages… (${n})`))
      }
      const turns = opts.turns || GCS.extractTurns()
      if (!turns.length) throw new Error('Open a chat with at least one message first.')
      const plan = GCS.planFromTurns(turns, opts.selection)
      if (!plan.length) throw new Error('Nothing selected. Tick a message or turn on Prompts/Replies.')
      const meta = GCS.getMeta()
      const base = GCS.fileName(meta)
      const s = GCS.settings
      const progress = (d, t) => toast?.update(`Collecting images… ${d}/${t}`)

      if (format === 'pdf' || format === 'png') {
        const mode = (format === 'pdf' && !s.includeImages) ? 'omit' : 'embed'
        const { items } = await materialize(plan, mode, progress)
        const html = GCS.buildDocument(docItems(items), meta, format)
        await sendToPrintPage(html, base, format)
        toast?.done(format === 'pdf' ? 'PDF opened in a new tab' : 'Rendering screenshot…')
        return
      }
      if (format === 'html') {
        const { items } = await materialize(plan, 'embed', progress)
        GCS.download(new Blob([GCS.buildDocument(docItems(items), meta, 'html')], { type: 'text/html' }), `${base}.html`)
        toast?.done('HTML downloaded')
        return
      }
      if (format === 'markdown') {
        const mode = s.imageMode === 'omit' ? 'omit-marker' : s.imageMode
        const { items, files } = await materialize(plan, mode, progress)
        const md = markdownDoc(items, meta)
        if (mode === 'files' && files.length) await zipWith(`${base}.md`, md, files, base)
        else GCS.download(new Blob([md], { type: 'text/markdown' }), `${base}.md`)
        toast?.done('Markdown downloaded')
        return
      }
      if (format === 'json') {
        const mode = s.imageMode === 'omit' ? 'omit' : s.imageMode
        const { items, files } = await materialize(plan, mode, progress)
        const json = jsonDoc(items, meta)
        if (mode === 'files' && files.length) await zipWith(`${base}.json`, json, files, base)
        else GCS.download(new Blob([json], { type: 'application/json' }), `${base}.json`)
        toast?.done('JSON downloaded')
        return
      }
      if (format === 'text' || format === 'copy') {
        const { items } = await materialize(plan, 'omit-marker')
        const text = textDoc(items, meta)
        if (format === 'copy') {
          const ok = await GCS.copyText(text)
          toast?.done(ok ? 'Copied to clipboard' : 'Copy failed. Click the page and try again.')
        }
        else {
          GCS.download(new Blob([text], { type: 'text/plain' }), `${base}.txt`)
          toast?.done('Text downloaded')
        }
        return
      }
      throw new Error(`Unknown format: ${format}`)
    }
    catch (e) {
      console.error('[ChatSaver for Gemini]', e)
      toast?.error(e?.message || String(e))
    }
  }
})()
