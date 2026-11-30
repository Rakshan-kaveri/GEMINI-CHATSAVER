// ChatSaver for Gemini: background service worker.
// 1. Holds PDF/PNG jobs until the print page picks them up.
// 2. Fetches Gemini images from Google's image CDN (the page itself can't,
//    because of CORS), so they can be embedded in exports.
const jobs = new Map()

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

function allowedImageUrl(url) {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && (u.hostname.endsWith('.googleusercontent.com') || u.hostname === 'googleusercontent.com')
  }
  catch {
    return false
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const fromGemini = sender.tab && sender.url && new URL(sender.url).origin === 'https://gemini.google.com'

  if (message?.type === 'gcs-print' && fromGemini) {
    const id = crypto.randomUUID()
    jobs.set(id, { html: message.html, title: message.title, mode: message.mode, autoClose: message.autoClose })
    setTimeout(() => jobs.delete(id), 5 * 60 * 1000)
    chrome.tabs.create({
      url: chrome.runtime.getURL(`print.html?id=${id}`),
      index: sender.tab.index + 1,
      openerTabId: sender.tab.id,
    })
    sendResponse({ ok: true })
    return
  }

  if (message?.type === 'gcs-get-print' && sender.url?.startsWith(chrome.runtime.getURL('print.html'))) {
    sendResponse(jobs.get(message.id) ?? null)
    return
  }

  if (message?.type === 'gcs-fetch-image' && fromGemini) {
    if (!allowedImageUrl(message.url)) { sendResponse(null); return }
    fetch(message.url, { credentials: 'include' })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status))
        const type = (r.headers.get('content-type') || 'image/png').split(';')[0]
        if (!type.startsWith('image/')) throw new Error('not an image')
        const buf = await r.arrayBuffer()
        sendResponse({ dataUrl: `data:${type};base64,${toBase64(buf)}` })
      })
      .catch(() => sendResponse(null))
    return true
  }
})
