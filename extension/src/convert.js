// Turns the clean reply trees into Markdown, plain text and a styled HTML
// document (used for HTML export, the PDF print page and PNG screenshots).
(() => {
  const GCS = globalThis.GCS
  const esc = GCS.escapeHtml

  // ---------- Markdown ----------

  const isBlock = n => n.nodeType === 1 && /^(P|H[1-6]|UL|OL|LI|BLOCKQUOTE|PRE|TABLE|HR|DIV)$/.test(n.tagName)

  function inline(node) {
    let s = ''
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { s += n.textContent.replace(/\s+/g, ' '); continue }
      if (n.nodeType !== 1) continue
      const t = n.tagName
      const inner = () => inline(n)
      if (t === 'STRONG' || t === 'B') s += wrap(inner(), '**')
      else if (t === 'EM' || t === 'I') s += wrap(inner(), '*')
      else if (t === 'S' || t === 'DEL') s += wrap(inner(), '~~')
      else if (t === 'U' || t === 'MARK' || t === 'SUP' || t === 'SUB') s += `<${t.toLowerCase()}>${inner()}</${t.toLowerCase()}>`
      else if (t === 'CODE') s += codeSpan(n.textContent)
      else if (t === 'BR') s += '  \n'
      else if (t === 'A') {
        const text = inner().trim()
        const href = n.getAttribute('href')
        s += href ? `[${text || href}](${href})` : text
      }
      else if (t === 'IMG') s += imageMd(n)
      else if (n.classList.contains('ce-math')) s += `$${n.dataset.tex}$`
      else if (isBlock(n)) s += ` ${blocks(n).trim()} `
      else s += inner()
    }
    return s
  }

  function wrap(text, mark) {
    const m = text.match(/^(\s*)([\s\S]*?)(\s*)$/)
    return m[2] ? `${m[1]}${mark}${m[2]}${mark}${m[3]}` : text
  }

  function codeSpan(text) {
    const ticks = (text.match(/`+/g) || []).reduce((a, b) => Math.max(a, b.length), 0)
    const fence = '`'.repeat(ticks + 1)
    return ticks ? `${fence} ${text} ${fence}` : `${fence}${text}${fence}`
  }

  function imageMd(img) {
    if (img.dataset.omitted) return '[image]'
    const src = img.getAttribute('src')
    return src ? `![${img.alt || 'image'}](${src})` : '[image]'
  }

  function indent(text, prefix) {
    const pad = ' '.repeat(prefix.length)
    return text.split('\n').map((l, i) => (i === 0 ? prefix + l : (l ? pad + l : l))).join('\n')
  }

  function table(t) {
    const rows = Array.from(t.querySelectorAll('tr')).map(tr => Array.from(tr.children).map(c => inline(c).replace(/\|/g, '\\|').replace(/\n+/g, ' ').trim()))
    if (!rows.length) return ''
    const cols = Math.max(...rows.map(r => r.length))
    const line = r => `| ${Array.from({ length: cols }, (_, i) => r[i] ?? '').join(' | ')} |`
    return [line(rows[0]), `| ${Array(cols).fill('---').join(' | ')} |`, ...rows.slice(1).map(line)].join('\n')
  }

  function block(n) {
    if (n.nodeType === 3) return n.textContent.trim() ? n.textContent.trim() : ''
    if (n.nodeType !== 1) return ''
    const t = n.tagName
    if (/^H[1-6]$/.test(t)) return `${'#'.repeat(Number(t[1]))} ${inline(n).trim()}`
    if (t === 'P') return inline(n).trim()
    if (t === 'HR') return '---'
    if (t === 'PRE') {
      const code = n.textContent
      const lang = n.querySelector('code')?.dataset.lang || ''
      const fence = code.includes('```') ? '````' : '```'
      return `${fence}${lang}\n${code}\n${fence}`
    }
    if (t === 'BLOCKQUOTE') return blocks(n).split('\n').map(l => (l ? `> ${l}` : '>')).join('\n')
    if (t === 'UL' || t === 'OL') {
      let i = Number(n.getAttribute('start') || 1)
      return Array.from(n.children).filter(li => li.tagName === 'LI').map((li) => {
        const prefix = t === 'OL' ? `${i++}. ` : '- '
        return indent(blocks(li).trim(), prefix)
      }).join('\n')
    }
    if (t === 'TABLE') return table(n)
    if (n.classList.contains('ce-math-block')) return `$$\n${n.dataset.tex}\n$$`
    if (n.classList.contains('ce-gallery')) return Array.from(n.querySelectorAll('img'), imageMd).join('\n\n')
    if (t === 'IMG') return imageMd(n)
    if (t === 'DIV' || t === 'LI') return blocks(n)
    return inline(n).trim()
  }

  /** Markdown for a container's children, grouping stray inline nodes. */
  function blocks(node) {
    const parts = []
    let run = null
    const flush = () => {
      if (run) {
        const s = inline(run).trim()
        if (s) parts.push(s)
      }
      run = null
    }
    for (const n of node.childNodes) {
      if (isBlock(n)) {
        flush()
        const s = block(n)
        if (s) parts.push(s)
      }
      else {
        run = run || document.createElement('span')
        run.append(n.cloneNode(true))
      }
    }
    flush()
    // Tight lists inside list items read better without blank lines.
    return parts.join(node.tagName === 'LI' ? '\n' : '\n\n')
  }

  GCS.toMarkdown = node => blocks(node).replace(/\n{3,}/g, '\n\n').trim()

  // ---------- Plain text ----------

  GCS.toText = (node) => {
    const md = GCS.toMarkdown(node)
    return md
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '[image]')
      .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1 ($2)')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/(^|\s)\*([^*\n]+)\*/g, '$1$2')
      .replace(/^#{1,6} /gm, '')
  }

  // ---------- HTML document ----------

  const FONTS = {
    system: 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", "Noto Sans Devanagari", "Noto Sans Kannada", "Noto Sans CJK SC", "Helvetica Neue", Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji"',
    sans: '"Google Sans", "Google Sans Text", Roboto, "Noto Sans", Arial, sans-serif, "Segoe UI Emoji", "Noto Color Emoji"',
    serif: 'Georgia, "Noto Serif", "Times New Roman", serif, "Segoe UI Emoji", "Noto Color Emoji"',
    mono: 'ui-monospace, "SFMono-Regular", Menlo, Consolas, "Roboto Mono", monospace',
  }
  const MARGINS = { none: '0', narrow: '10mm', normal: '18mm', wide: '28mm' }

  const SPARKLE = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4285f4"/><stop offset=".55" stop-color="#9b72cb"/><stop offset="1" stop-color="#d96570"/></linearGradient></defs><path fill="url(#g)" d="M12 2c.4 3.2 1.7 5.7 3.6 7.4S20 12 22 12c-2 .3-4.6 1-6.4 2.6S12.4 18.8 12 22c-.4-3.2-1.7-5.7-3.6-7.4S4 12.3 2 12c2-.3 4.6-1 6.4-2.6S11.6 5.2 12 2z"/></svg>'
  const USER_ICON = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#5f6368"/><circle cx="12" cy="9.5" r="3.6" fill="#fff"/><path d="M5.5 18.2c1.4-2.3 3.8-3.6 6.5-3.6s5.1 1.3 6.5 3.6" fill="#fff"/></svg>'

  /**
   * items: [{ index, prompt:{text, images:[src], files}, reply:{html, thoughtsHtml, sources} }]
   * kind: 'pdf' | 'html' | 'png'
   */
  GCS.buildDocument = (items, meta, kind) => {
    const s = GCS.settings
    const dark = s.darkMode
    const showToc = kind === 'pdf' && s.tableOfContents && items.length > 1
    const date = meta.exportedAt.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

    const metaBits = []
    if (s.showDate) metaBits.push(esc(date))
    if (s.showModel && meta.model) metaBits.push(esc(meta.model))
    if (s.showLink && meta.url) metaBits.push(`<a href="${esc(meta.url)}">${esc(meta.url.replace(/^https?:\/\//, ''))}</a>`)

    const toc = showToc
      ? `<nav class="toc"><h2>Contents</h2><ol>${items.filter(i => i.prompt).map(i => `<li><a href="#turn-${i.index}">${esc(firstLine(i.prompt.text) || 'Image prompt')}</a></li>`).join('')}</ol></nav>`
      : ''

    const role = (who, label) => (s.showRoleLabels || !s.removeIcons)
      ? `<div class="role">${s.removeIcons ? '' : (who === 'user' ? USER_ICON : SPARKLE)}${s.showRoleLabels ? `<span>${esc(label)}</span>` : ''}</div>`
      : ''

    const body = items.map((it) => {
      let h = `<section class="turn" id="turn-${it.index}">`
      if (it.prompt) {
        const imgs = it.prompt.images.length ? `<div class="gallery">${it.prompt.images.map(src => `<img src="${esc(src)}" alt="Uploaded image">`).join('')}</div>` : ''
        const files = it.prompt.files?.length ? `<div class="files">${it.prompt.files.map(f => `<span class="file">📄 ${esc(f)}</span>`).join('')}</div>` : ''
        const text = it.prompt.text ? `<div class="bubble">${esc(it.prompt.text).replace(/\n/g, '<br>')}</div>` : ''
        h += `<div class="msg user">${role('user', s.userLabel || 'You')}${imgs}${files}${text}</div>`
      }
      if (it.reply) {
        let r = ''
        if (it.reply.thoughtsHtml) {
          r += kind === 'html'
            ? `<details class="thoughts"><summary>Show thinking</summary>${it.reply.thoughtsHtml}</details>`
            : `<div class="thoughts"><div class="thoughts-title">Thinking</div>${it.reply.thoughtsHtml}</div>`
        }
        r += `<div class="content">${it.reply.html}</div>`
        if (it.reply.sources?.length) {
          r += `<div class="sources"><div class="sources-title">Sources</div><ol>${it.reply.sources.map(src => `<li>${src.url ? `<a href="${esc(src.url)}">${esc(src.title)}</a>` : esc(src.title)}</li>`).join('')}</ol></div>`
        }
        h += `<div class="msg model">${role('model', s.assistantLabel || 'Gemini')}${r}</div>`
      }
      return `${h}</section>`
    }).join('\n')

    const head = s.showTitle ? `<header class="doc-head"><h1>${esc(meta.title)}</h1>${metaBits.length ? `<div class="meta">${metaBits.join(' · ')}</div>` : ''}</header>` : ''

    const extraHead = kind === 'html'
      ? `<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.9.0/build/styles/${dark ? 'github-dark' : 'github'}.min.css">
<script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.js"></script>
<script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/contrib/auto-render.min.js"></script>
<script defer src="https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.9.0/build/highlight.min.js"></script>
<script>addEventListener('DOMContentLoaded',()=>{try{renderMathInElement(document.body,{delimiters:[{left:'\\\\[',right:'\\\\]',display:true},{left:'\\\\(',right:'\\\\)',display:false}],throwOnError:false})}catch(e){}try{document.querySelectorAll('pre code').forEach(el=>hljs.highlightElement(el))}catch(e){}})</script>`
      : ''

    const metaTags = kind === 'html' && s.exportMetadata
      ? `<meta name="source" content="${esc(meta.url)}"><meta name="model" content="${esc(meta.model)}"><meta name="exported" content="${esc(meta.exportedAt.toISOString())}">`
      : ''

    return `<!DOCTYPE html>
<html lang="${esc(document.documentElement.lang || 'en')}" data-theme="${dark ? 'dark' : 'light'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(meta.title)}</title>
${metaTags}
<style>${documentCss(kind)}</style>
${extraHead}
</head>
<body class="kind-${kind}">
<main class="doc">
${head}
${toc}
${body}
</main>
</body>
</html>`
  }

  function firstLine(t) {
    const l = (t || '').split('\n').find(x => x.trim()) || ''
    return l.length > 90 ? `${l.slice(0, 88)}…` : l
  }

  function documentCss(kind) {
    const s = GCS.settings
    const pdf = kind === 'pdf'
    const page = pdf
      ? `@page { size: ${s.pageFormat}; margin: ${MARGINS[s.pageMargin] ?? '18mm'}; ${s.removePageNumber || s.pageMargin === 'none' ? '' : `@bottom-right { content: counter(page) " / " counter(pages); font: 9pt ${FONTS.system}; color: #80868b; }`} }`
      : ''
    return `
${page}
:root{--bg:#ffffff;--fg:#1f1f1f;--muted:#5f6368;--bubble:#e9eef6;--surface:#f0f4f9;--line:#dde3ea;--link:#0b57d0;--code:#f0f4f9;--accent:#0b57d0}
[data-theme=dark]{--bg:#131314;--fg:#e3e3e3;--muted:#9aa0a6;--bubble:#282a2c;--surface:#1e1f20;--line:#3c4043;--link:#a8c7fa;--code:#1e1f20;--accent:#a8c7fa}
*{box-sizing:border-box}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;background:var(--bg);color:var(--fg);font-family:${FONTS[s.fontFamily] || FONTS.system};font-size:${pdf ? `${s.fontSize}px` : '16px'};line-height:1.65;-webkit-font-smoothing:antialiased}
.doc{max-width:${pdf ? 'none' : '820px'};margin:0 auto;padding:${pdf ? '0' : '40px 24px 80px'}}
.kind-png .doc{width:820px;padding:40px 40px 48px}
a{color:var(--link);text-decoration:none;word-break:break-word}
.doc-head{margin:0 0 28px;padding-bottom:18px;border-bottom:1px solid var(--line)}
.doc-head h1{font-size:1.75em;line-height:1.25;margin:0 0 6px;font-weight:500;letter-spacing:-.01em}
.meta{color:var(--muted);font-size:.85em}
.toc{margin:0 0 28px;padding:16px 20px;background:var(--surface);border-radius:16px;break-after:page}
.toc h2{margin:0 0 8px;font-size:1.05em;font-weight:500}
.toc ol{margin:0;padding-left:1.4em}.toc li{margin:3px 0}
.turn{margin:0 0 26px}
${s.pageBreakPerPrompt && pdf ? '.turn+.turn{break-before:page}' : ''}
.msg{margin:0 0 18px}
.role{display:flex;align-items:center;gap:8px;margin:0 0 8px;font-size:.82em;font-weight:500;color:var(--muted)}
.ic{width:22px;height:22px;flex:none}
.user{display:flex;flex-direction:column;align-items:flex-end}
.user .role{flex-direction:row-reverse}
.bubble{background:var(--bubble);border-radius:24px 4px 24px 24px;padding:12px 18px;max-width:85%;white-space:normal;word-wrap:break-word;break-inside:avoid}
.gallery{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 8px}
.user .gallery{justify-content:flex-end}
.gallery img,.content img{max-width:100%;max-height:${pdf ? '120mm' : '560px'};border-radius:16px;break-inside:avoid;object-fit:contain}
.user .gallery img{max-width:220px;max-height:220px}
.files{display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end;margin:0 0 8px}
.file{background:var(--surface);border-radius:12px;padding:6px 12px;font-size:.85em}
.content>*:first-child{margin-top:0}
.content p{margin:0 0 .8em}
.content h1,.content h2,.content h3,.content h4{line-height:1.3;margin:1.3em 0 .5em;font-weight:500;break-after:avoid}
.content h1{font-size:1.5em}.content h2{font-size:1.3em}.content h3{font-size:1.12em}
.content ul,.content ol{padding-left:1.6em;margin:0 0 .8em}
.content li{margin:.25em 0}
.content li>p{margin:0 0 .3em}
.content blockquote{margin:0 0 .8em;padding:2px 16px;border-left:3px solid var(--line);color:var(--muted)}
.content hr{border:0;border-top:1px solid var(--line);margin:1.4em 0}
.content code{font-family:${FONTS.mono};font-size:.88em;background:var(--code);padding:.12em .4em;border-radius:6px}
.content pre{background:var(--code);border-radius:16px;padding:14px 16px;overflow-x:auto;white-space:pre-wrap;word-break:break-word;margin:0 0 1em;position:relative}
.content pre code{background:none;padding:0;font-size:.85em;line-height:1.55}
.content pre code[data-lang]:not([data-lang=""])::before{content:attr(data-lang);display:block;font-family:${FONTS.system};font-size:.8em;color:var(--muted);margin:0 0 8px}
.hljs{background:transparent!important}
.content table{border-collapse:collapse;margin:0 0 1em;font-size:.92em;width:auto;max-width:100%;break-inside:auto}
.content th,.content td{border:1px solid var(--line);padding:7px 11px;text-align:left;vertical-align:top}
.content th{background:var(--surface);font-weight:500}
.content tr{break-inside:avoid}
.ce-math-block{margin:.6em 0 1em;overflow-x:auto}
.ce-gallery{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 1em}
.ce-gallery img{max-width:${pdf ? '100%' : '48%'}}
.thoughts{background:var(--surface);border-radius:16px;padding:10px 16px;margin:0 0 14px;font-size:.9em;color:var(--muted)}
.thoughts summary,.thoughts-title{cursor:pointer;font-weight:500;color:var(--fg);margin:0 0 4px}
.thoughts p:last-child{margin-bottom:0}
.sources{margin:10px 0 0;font-size:.85em;color:var(--muted)}
.sources-title{font-weight:500;margin:0 0 4px;color:var(--fg)}
.sources ol{margin:0;padding-left:1.5em}
@media print{.doc{padding:0}a{color:var(--link)}}
`
  }
})()
