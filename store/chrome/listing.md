# Chrome Web Store: submission text

The name and short description come from `extension/manifest.json`. Upload `gemini-chatsaver.zip` (`npm run zip`).

## Category

Productivity

## Description

```
ChatSaver saves your Google Gemini chats as clean, good-looking PDF files, and also as Markdown, HTML, plain text, JSON or a PNG screenshot. It is free, has no usage limits, and works entirely inside your browser.

HOW IT WORKS
• An Export button appears in Gemini's top bar on every chat.
• Choose "Download PDF" to save the whole chat in one click, or "Select messages…" to choose exactly what goes in.
• The PDF opens in your browser's print dialog: pick "Save as PDF" and you're done.

PICK EXACTLY WHAT YOU WANT
• Tick the messages to include, or Shift+Click to select a range.
• For each message, switch your Prompt, Gemini's Reply and its Images on or off.
• Include switches (Prompts · Replies · Images) set a part for every message at once, and also apply to the one-click exports.
• Long chats are loaded completely before exporting, not just the part on screen.
• Auto-scan keeps the list up to date as new replies arrive and when you switch chats.

BEAUTIFUL PDFS
• Math formulas rendered properly (KaTeX).
• Syntax-highlighted code blocks and tables.
• Your uploaded photos and Gemini-generated images are included.
• Gemini's thinking process and sources (optional).
• Works with Hindi, Kannada, Chinese, Japanese, Arabic, emoji and other languages.
• Page size (A4, Letter, Legal, A3, A5), margins, font and font size.
• Light or dark PDF, table of contents, page break per prompt, page numbers.
• Show or hide the title, date, model name, chat link, role labels and icons.

OTHER FORMATS
• Markdown (.md) with images embedded or as a .zip, HTML, JSON, plain text, PNG and Copy as text.
• Custom file names with the chat title, date and time.

PRIVATE BY DESIGN
• No account, no sign-up, no ads, no tracking, no analytics.
• Nothing is sent to any server. Your chats never leave your browser.
• Open source under the MIT license: https://github.com/Rakshan-kaveri/GEMINI-CHATSAVER

ChatSaver is an independent project and is not affiliated with, endorsed by or sponsored by Google. Gemini is a trademark of Google LLC.
```

## Single purpose

Save the Gemini chat the user has open as a file (PDF, Markdown, HTML, Text, JSON or PNG).

## Permission justifications

- **storage**: saves the user's export settings (file-name format, PDF options, include toggles).
- **Host permission `https://*.googleusercontent.com/*`**: Gemini serves uploaded images from this Google domain. The extension downloads the images of the chat being exported so they can be embedded in the file. Without it the page's CORS rules block the images.
- **webRequest**: read-only. Gemini's uploaded-image links redirect once before the image; the extension reads the redirect target of those image requests (only on `*.googleusercontent.com`) so it can download the image itself. No request is blocked or changed.
- **Host permission `https://gemini.google.com/*`**: the page the extension works on (also needed so redirect events of Gemini's image loads are visible to the extension).
- **Content script on `https://gemini.google.com/*`**: adds the Export button and reads the open chat when the user exports.
- **Remote code**: none. KaTeX, highlight.js, snapdom and JSZip are bundled in the package.

## Data usage

Does not collect or transmit any user data. Privacy policy: https://github.com/Rakshan-kaveri/GEMINI-CHATSAVER/blob/main/PRIVACY.md

## Assets to prepare

- Icon 128×128: `extension/icons/icon128.png`
- Screenshots 1280×800 (at least 1): take them on gemini.google.com with the menu and the side panel open.
- Small promo tile 440×280 (optional).
