// Runs in the page's own (MAIN) world. Gemini's generated images are blob:
// URLs owned by the page; drawing them to a canvas here is always allowed,
// so the content script asks this helper when its own canvas copy fails.
(() => {
  if (window.__gcsPageHelper) return
  window.__gcsPageHelper = true

  function toData(img) {
    const w = img.naturalWidth
    const h = img.naturalHeight
    if (!w || !h) return null
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    c.getContext('2d').drawImage(img, 0, 0)
    return w * h > 400000 ? c.toDataURL('image/jpeg', 0.92) : c.toDataURL('image/png')
  }

  window.addEventListener('message', (e) => {
    const d = e.data
    if (e.source !== window || !d || d.source !== 'gcs-iso' || d.type !== 'img') return
    let data = null
    try {
      const img = Array.from(document.images).find(i => (i.currentSrc || i.src) === d.src)
      if (img) data = toData(img)
    }
    catch { /* tainted */ }
    window.postMessage({ source: 'gcs-main', type: 'img', id: d.id, data }, location.origin)
  })
})()
