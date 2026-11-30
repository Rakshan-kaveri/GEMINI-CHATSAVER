const isGemini = url => /^https:\/\/gemini\.google\.com\//.test(url || '')

async function main() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  const onGemini = tab && isGemini(tab.url)
  document.getElementById(onGemini ? 'on-chat' : 'off-chat').hidden = false

  const send = async (cmd) => {
    try {
      await chrome.tabs.sendMessage(tab.id, { type: 'gcs-cmd', cmd })
      window.close()
    }
    catch {
      document.querySelector('.hint').textContent = 'Reload the Gemini tab once, then try again.'
    }
  }

  document.getElementById('select')?.addEventListener('click', () => send('open-selector'))
  document.querySelectorAll('[data-cmd]').forEach(b => b.addEventListener('click', () => send(b.dataset.cmd)))
  document.getElementById('open')?.addEventListener('click', () => {
    chrome.tabs.create({ url: 'https://gemini.google.com/app' })
    window.close()
  })
}

main()
