<p align="center">
  <img src="src-tauri/icons/128x128@2x.png" alt="Talkie logo" width="140" />
</p>

<h1 align="center">Talkie</h1>

<p align="center">
  <em>Hold Ctrl+D, talk, and your words get typed</em><br />
  <em>Private, on-device voice dictation for macOS</em>
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/freyzo/touch-lock/main/assets/macos.png" alt="macOS" height="28" />
  <a href="https://github.com/freyzo/talkie"><img src="https://img.shields.io/badge/talkie-000000?style=for-the-badge&logo=github&logoColor=white" alt="GitHub" /></a>
  <img src="https://img.shields.io/badge/Tauri_2-24C8DB?style=for-the-badge&logo=tauri&logoColor=white" alt="Tauri 2" />
  <img src="https://img.shields.io/badge/Whisper-on--device-412991?style=for-the-badge" alt="Whisper on-device" />
  <a href="https://freyzo.github.io/talkie/"><img src="https://img.shields.io/badge/Download-C96442?style=for-the-badge&logo=apple&logoColor=white" alt="Download" /></a>
</p>

---

## Problem

You speak about 3x faster than you type, but most dictation tools send every word to a server. That's a bad fit for private notes, code and work messages.

## Why Talkie

- **Nothing leaves your Mac.** Whisper runs on-device. No account, no cloud.
- **Works in any app.** Hold Ctrl+D in Notes, Slack, Terminal or your editor; release and the text is pasted where your cursor is.
- **Learns your words.** The dictionary nudges Whisper toward your spellings and fixes sound-alikes ("Jason" -> `json`, "X P I A" -> `XPIA`).

## How it works

```mermaid
flowchart LR
  A[Hold Ctrl+D] --> B[Rust mic capture<br/>cpal, 16 kHz mono]
  B --> C[Whisper in a Web Worker<br/>tiny.en / small.en]
  C --> D[Cleanup + dictionary]
  D --> E[Paste into the active app<br/>clipboard + Cmd+V]
```

Next.js + React UI in a Tauri 2 webview; Rust handles the hotkey, microphone, paste and SQLite (dictionary and history).

---

## Contact

<p align="center">
  <a href="https://www.linkedin.com/in/freya-zou-068615252/" title="LinkedIn Freya Zou"><img src="https://raw.githubusercontent.com/freyzo/touch-lock/main/assets/social/linkedin.svg" alt="LinkedIn Freya Zou" width="44" height="44" /></a>&nbsp;&nbsp;
  <a href="https://www.youtube.com/channel/UC9pdMpmZ6ZNAakfcZSxaJXQ" title="YouTube"><img src="https://raw.githubusercontent.com/freyzo/touch-lock/main/assets/social/youtube.svg" alt="YouTube" width="44" height="44" /></a>&nbsp;&nbsp;
  <a href="https://freyazou.com" title="freyazou.com"><img src="https://raw.githubusercontent.com/freyzo/touch-lock/main/assets/social/site.svg" alt="freyazou.com" width="44" height="44" /></a>
</p>
