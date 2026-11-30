// Offline check: runs the content scripts in jsdom on a Gemini-shaped page.
// Usage: node tests/run.mjs   (needs `npm i jsdom` somewhere on NODE_PATH)
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'

const root = new URL('../extension/', import.meta.url)
const dom = new JSDOM(readFileSync(new URL('fixture.html', import.meta.url), 'utf8'), { url: 'https://gemini.google.com/app/abc123def', runScripts: 'outside-only' })
const w = dom.window
w.structuredClone = structuredClone
w.Blob = Blob
w.Element.prototype.scrollIntoView = () => {}
w.chrome = { storage: { sync: { get: async () => ({}), set: async () => {} } }, runtime: { sendMessage: async () => null, onMessage: { addListener() {} } } }
const downloads = []
for (const f of ['core', 'extract', 'convert', 'exporters']) w.eval(readFileSync(new URL(`src/${f}.js`, root), 'utf8'))
const GCS = w.GCS
const _dl = []
GCS.download = (blob, name) => _dl.push(blob.text().then(text => downloads.push({ name, text })))
const flush = () => Promise.all(_dl.splice(0))
GCS.copyText = async () => true
GCS.loadAllTurns = async () => {}

const assert = (cond, msg) => { if (!cond) { console.error('FAIL', msg); process.exitCode = 1 } else console.log('ok  ', msg) }

const turns = GCS.extractTurns()
const html = turns[0].reply.content.outerHTML
assert(turns.length === 1, 'one turn')
assert(turns[0].prompt.text === 'Explain git rebase\nwith an example', 'prompt lines')
assert(html.includes('class="ce-math" data-tex="a^2+b^2"'), 'inline math')
assert(html.includes('ce-math-block'), 'block math')
assert(html.includes('language-bash') && html.includes('git checkout feature\ngit rebase main'), 'code block')
assert(!html.includes('Export to Sheets') && !html.includes('content_copy'), 'widgets removed')
assert(!html.includes('git-scm.com</'), 'source chips removed from body')
assert(turns[0].reply.sources.length === 2, 'sources collected')
assert(turns[0].reply.images.length === 1 && turns[0].reply.images[0].ai, 'generated image')
assert(turns[0].reply.thoughts?.textContent.includes('explanation of rebase'), 'thoughts')
assert(GCS.getModel() === '2.5 Pro', 'model name')
assert(GCS.getTitle() === 'Test chat', 'title')

await GCS.runExport('markdown'); await flush()
const md = downloads.at(-1)
console.log('\n---- markdown ----\n' + md.text)
assert(md.name === 'Test chat.md', 'md file name')
assert(md.text.includes('$a^2+b^2$') && md.text.includes('$$\n\\int_0^1'), 'md math')
assert(md.text.includes('```bash\ngit checkout feature'), 'md code')
assert(md.text.includes('| **Cmd** | Use \\| pipe |') && md.text.includes('| --- | --- |'), 'md table')
assert(md.text.includes('3. Step **three**') && md.text.includes('   - nested'), 'md lists')
assert(md.text.includes('![Generated image](data:image/png'), 'md image embedded')
assert(md.text.includes('<summary>Show thinking</summary>'), 'md thinking')

await GCS.runExport('text'); await flush()
console.log('\n---- text ----\n' + downloads.at(-1).text.slice(0, 600))
await GCS.runExport('json'); await flush()
const json = JSON.parse(downloads.at(-1).text)
assert(json.messages.length === 2 && json.messages[1].markdown.includes('rebase'), 'json')
await GCS.runExport('html'); await flush()
const out = downloads.at(-1).text
assert(out.startsWith('<!DOCTYPE html>') && out.includes('\\(a^2+b^2\\)') && out.includes('<details class="thoughts">'), 'html doc')
GCS.saveSettings({ include: { prompt: false, reply: true, images: false } })
await GCS.runExport('markdown'); await flush()
assert(!downloads.at(-1).text.includes('Explain git rebase') && !downloads.at(-1).text.includes('data:image'), 'include toggles')

// Write the PDF document for a visual check (see tests/preview.sh).
GCS.saveSettings({ include: { prompt: true, reply: true, images: true }, tableOfContents: false })
let printed = null
w.chrome.runtime.sendMessage = async (m) => { if (m.type === 'gcs-print') printed = m; return null }
await GCS.runExport('pdf')
const { writeFileSync } = await import('node:fs')
const vendor = new URL('vendor/', root).pathname
writeFileSync('/tmp/gcs-pdf.html', printed.html.replace('</head>', `<link rel="stylesheet" href="file://${vendor}katex/katex.min.css"><link rel="stylesheet" href="file://${vendor}hljs-light.css"></head>`).replace('</body>', `<script src="file://${vendor}katex/katex.min.js"></script><script src="file://${vendor}katex/auto-render.min.js"></script><script src="file://${vendor}highlight.min.js"></script><script>renderMathInElement(document.body,{delimiters:[{left:'\\\\[',right:'\\\\]',display:true},{left:'\\\\(',right:'\\\\)',display:false}]});document.querySelectorAll('pre code').forEach(e=>hljs.highlightElement(e))</script></body>`))
assert(printed.mode === 'pdf' && printed.title === 'Test chat', 'pdf job sent')
