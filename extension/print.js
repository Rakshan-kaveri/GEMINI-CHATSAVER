// Print page: receives the export document from the background worker,
// renders math (KaTeX) and code highlighting, then either opens Chrome's
// print dialog (PDF) or captures a PNG with snapdom. Runs on an extension
// page, so no remote code is loaded.
(() => {
  const status = document.getElementById('status')
  const toolbar = document.getElementById('toolbar')
  const againBtn = document.getElementById('again-btn')
  const closeBtn = document.getElementById('close-btn')
  const content = document.getElementById('content')
  const setStatus = (t) => { status.textContent = t }

  async function getJob() {
    const id = new URLSearchParams(location.search).get('id')
    if (!id) return null
    return chrome.runtime.sendMessage({ type: 'gcs-get-print', id })
  }

  function mount(job) {
    const doc = new DOMParser().parseFromString(job.html, 'text/html')
    // The extension CSP already blocks inline scripts; remove them anyway.
    doc.querySelectorAll('script, iframe, object, embed, link').forEach(el => el.remove())
    doc.querySelectorAll('*').forEach((el) => {
      for (const attr of Array.from(el.attributes)) {
        if (attr.name.startsWith('on')) el.removeAttribute(attr.name)
        if ((attr.name === 'href' || attr.name === 'src') && /^\s*javascript:/i.test(attr.value)) el.removeAttribute(attr.name)
      }
    })
    doc.head.querySelectorAll('style').forEach(style => document.head.append(style))
    const theme = doc.documentElement.getAttribute('data-theme') || 'light'
    document.documentElement.setAttribute('data-theme', theme)
    document.getElementById('hljs-theme').href = theme === 'dark' ? 'vendor/hljs-dark.css' : 'vendor/hljs-light.css'
    document.documentElement.lang = doc.documentElement.lang || 'en'
    document.body.classList.add(...doc.body.classList, `mode-${job.mode}`)
    content.replaceChildren(...Array.from(doc.body.childNodes))
    // Chrome uses the page title as the default PDF file name.
    document.title = job.title
  }

  function render() {
    try {
      renderMathInElement(content, {
        delimiters: [
          { left: '\\[', right: '\\]', display: true },
          { left: '\\(', right: '\\)', display: false },
        ],
        throwOnError: false,
      })
    }
    catch (e) { console.warn('KaTeX', e) }
    content.querySelectorAll('pre code').forEach((el) => {
      const lang = el.dataset.lang
      try {
        if (lang && !hljs.getLanguage(lang)) el.className = ''
        hljs.highlightElement(el)
      }
      catch { /* leave as plain text */ }
    })
  }

  async function waitForAssets() {
    await Promise.all(Array.from(document.images, img => (img.complete ? null : img.decode().catch(() => null))))
    await document.fonts.ready
  }

  function downloadBlob(blob, name) {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = name
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
  }

  async function capturePng(job) {
    const el = content.querySelector('.doc')
    const height = el.scrollHeight
    // Stay inside Chrome's canvas limits on very long chats.
    const scale = Math.max(0.5, Math.min(2, 30000 / Math.max(height, 1)))
    const bg = getComputedStyle(document.body).backgroundColor
    const shot = await snapdom(el, { scale, backgroundColor: bg, embedFonts: true })
    const blob = await shot.toBlob({ type: 'png' })
    downloadBlob(blob, `${job.title}.png`)
    return scale
  }

  async function main() {
    const job = await getJob()
    if (!job) {
      setStatus('This export has expired. Go back to Gemini and export again.')
      return
    }
    mount(job)
    render()
    await waitForAssets()
    toolbar.hidden = false
    closeBtn.addEventListener('click', () => window.close())

    if (job.mode === 'png') {
      setStatus('Creating screenshot…')
      const run = async () => {
        try {
          const scale = await capturePng(job)
          setStatus(scale < 1 ? 'PNG downloaded (scaled down because the chat is very long).' : 'PNG downloaded.')
        }
        catch (e) {
          console.error(e)
          setStatus(`Screenshot failed: ${e?.message || e}. Try PDF for very long chats.`)
        }
      }
      againBtn.textContent = 'Download again'
      againBtn.addEventListener('click', run)
      await run()
      return
    }

    setStatus('Ready. In the print dialog, set Destination to “Save as PDF”.')
    againBtn.textContent = 'Save as PDF'
    againBtn.addEventListener('click', () => window.print())
    if (job.autoClose) window.addEventListener('afterprint', () => setTimeout(() => window.close(), 300))
    setTimeout(() => window.print(), 300)
  }

  main().catch((e) => {
    console.error(e)
    setStatus(`Something went wrong: ${e?.message || e}`)
  })
})()
