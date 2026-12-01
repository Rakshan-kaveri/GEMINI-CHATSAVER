> [!IMPORTANT]
> **This project has moved.** ChatSaver for Gemini is now part of **[ChatBinder](https://github.com/Rakshan-kaveri/ChatBinder)**, a single extension that saves both **ChatGPT** and **Gemini** chats. Get the latest version, install steps and updates there:
> **[⬇️ Download ChatBinder.zip](https://github.com/Rakshan-kaveri/ChatBinder/raw/main/download/ChatBinder.zip)**
>
> This repository is kept for reference and won't receive updates.

# ChatSaver for Gemini: Gemini to PDF, Markdown & more

A Chrome extension that saves your Google Gemini chats as **PDF**, Markdown, HTML, Text, JSON or PNG.
It is the Gemini version of [ChatSaver for ChatGPT](https://github.com/Rakshan-kaveri/GPT-CHATSAVER), with the same options.

- **Unlimited.** No daily quota, no trial counter, no account.
- **Feels like part of Gemini:** an **Export** button sits in Gemini's top bar (next to the ⋮ menu), with a Gemini-style menu, side panel and settings dialog that follow Gemini's light and dark themes.
- **Pick exactly what goes in:** choose messages in the side panel, and for each one switch **Prompt**, **Reply** and **Images** on or off. **Include** chips do the same for every message at once.
- **Whole chat, not just what's on screen:** Gemini only keeps the latest turns of a long chat on the page; ChatSaver scrolls back and loads all of them before exporting.
- **Auto-scan:** the panel picks up new replies once they finish and reloads when you switch chats.
- **Images included:** your uploaded photos and Gemini-generated images go into the export. The panel shows thumbnails, with an **AI** badge on generated ones.
- **Good-looking PDFs:** math (KaTeX), syntax-highlighted code, tables, thinking process, sources, and Hindi/Kannada/CJK/emoji text.
- **No ads or paywall.** Everything runs in your browser and nothing is sent to any server.

## Install (Load unpacked)

1. Download this repo: **Code → Download ZIP** and unzip it, or `git clone` it.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the **`extension`** folder inside the repo.
4. Open (or reload) a chat on [gemini.google.com](https://gemini.google.com).

There is no build step: the `extension` folder is the extension.

## How to use

- **Export** (Gemini top bar) opens a menu with:
  - **Select messages…**: opens the side panel. Tick the turns you want, pick PDF / Markdown / HTML / Text / JSON / PNG, and press **Export**. Shift+Click selects a range, and clicking a message expands its preview.
  - **Prompt / Reply / Images** (under each message): leave out your question, Gemini's answer or the pictures for that message only.
  - **Include: Prompts · Replies · Images** (top of the panel): set a part for every message at once. One-click exports from the menu follow these too, so with Prompts off, **Download PDF** gives you only Gemini's answers.
  - **Auto-scan** (switch in the panel): new replies are added after they finish, and the panel follows you when you switch chats.
  - **Download PDF**, **Markdown**, **HTML**, **JSON**, **Plain text**, **Screenshot (PNG)** and **Copy as text** export the whole chat in one click.
  - **Export settings**.
- If Gemini's layout has no room in the top bar, a small **Export** button appears at the top right instead.
- **Toolbar icon**: the same actions from the extension popup.

PDFs open in a print tab. Set the destination to **Save as PDF** once; Chrome remembers it after that. The file is named after the chat, using your file-name format.

### Settings

Open them from ⚙ in the panel, or from **Export → Export settings**:

- **General:** file-name format (`{title}`, `{date}`, `{time}`, `{timestamp}`, `{chat_id}`, `{model}`), export thinking process, export sources, prompt headings (Markdown), metadata (front matter / meta tags), images in Markdown & JSON (embed as base64, separate files in a .zip, or leave out)
- **PDF page:** page size (A4 / Letter / Legal / A3 / A5), margins, font and font size, dark mode, include images, page break per prompt, table of contents, remove page numbers
- **Header:** chat title, export date, model name, link to the chat (each can be turned off)
- **Messages:** role labels with your own names ("You" / "Gemini"), remove icons
- **Behaviour:** show or hide the fallback Export button, auto-close the print tab

## Privacy

ChatSaver collects no data. Everything runs in your browser. See [PRIVACY.md](PRIVACY.md).

## Development

```bash
npm install
npm test          # runs the content scripts in jsdom against a Gemini-shaped page
npm run zip       # packs extension/ into gemini-chatsaver.zip for the Chrome Web Store
```

### How it works

- `extension/manifest.json` (MV3) injects the content scripts into `gemini.google.com`.
- `src/extract.js` reads the open chat from the page (Gemini has no public chat API) and turns each reply into a clean tree: paragraphs, lists, tables, code, math (from KaTeX's `data-math`), images. Long chats are loaded fully by scrolling the history to the top first.
- `src/convert.js` writes Markdown, plain text and the styled HTML document; `src/exporters.js` handles images, file names and downloads.
- Gemini enforces Trusted Types, so the UI (`src/ui.js`) is built with DOM APIs only, never `innerHTML`.
- Images: generated `blob:` images are captured with a canvas (falling back to a tiny helper in the page's own world, `src/page-helper.js`). Uploaded photos are `lh3.googleusercontent.com/gg/...` links that Google only lets through as `<img>` loads, so the content script loads the full-size version as an image, `background.js` notes where Google redirects it (`webRequest`, read-only) and downloads that final `/rd-gg/...` URL. That's why the extension asks for the `webRequest` permission and access to `*.googleusercontent.com`.
- PDF and PNG: the document is handed to `print.html`, an extension page that renders math and code with the bundled KaTeX and highlight.js, then opens Chrome's print dialog (PDF) or captures the page with snapdom (PNG). No remote code is loaded.

## Credits & license

MIT License. See [LICENSE](LICENSE). Bundled: [KaTeX](https://katex.org) (MIT), [highlight.js](https://highlightjs.org) (BSD-3), [snapdom](https://github.com/zumerlab/snapdom) (MIT), [JSZip](https://stuk.github.io/jszip/) (MIT).

Not affiliated with, endorsed by or sponsored by Google. Gemini is a trademark of Google LLC.
