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
</p>

```bash
git clone https://github.com/freyzo/talkie && cd talkie
pnpm install && pnpm tauri:build
cp -R src-tauri/target/release/bundle/macos/Talkie.app /Applications/
```

Needs macOS, Node.js, pnpm and Rust. The first dictation downloads the Whisper model (~40 MB), then it works offline.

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

## Demo

<p align="center">
  <img src="public/Talkie.gif" alt="Talkie demo — hold Ctrl+D, speak, and the text is pasted" width="640" />
</p>

## Usage

| You want | Do this |
| --- | --- |
| Dictate into any app | Hold **Ctrl+D**, speak, release |
| Start / stop without the hotkey | Menu bar icon → **Start / stop dictation** |
| Open the window | Menu bar icon → **Show Talkie** |
| Faster or more accurate | **Model** page: `tiny.en` (fast) or `small.en` (accurate) |
| Teach it a word | **Dictionary** page: add `XPIA`, or `jason -> Jason` |
| Copy an old dictation | **Home** → history |
| Quit | Menu bar icon → **Quit Talkie** |

**Before you start**

- **Microphone:** macOS asks the first time you record.
- **Accessibility:** needed to paste. Click **Open Settings** on the Home banner and switch Talkie on.
- Talkie lives in the menu bar (no Dock icon). Closing the window only hides it; Ctrl+D keeps working.
- English only for now.
- Builds are signed with a local certificate (`scripts/macos-sign.sh`) so macOS keeps permissions across rebuilds. It isn't a Developer ID, so it's for your own Mac.
- To update, quit Talkie from the menu bar and `rm -rf /Applications/Talkie.app` before copying the new build.

## Develop

```bash
pnpm tauri:dev     # desktop app with hot reload
pnpm typecheck
```

For Accessibility in dev, add `src-tauri/target/debug/talkie` under Privacy & Security → Accessibility.

## Troubleshooting

`tail -20 ~/Library/Logs/Talkie/talkie.log` shows each step of a dictation.

| Log / symptom | Meaning and fix |
| --- | --- |
| No `hotkey: pressed` line when you press Control+D | Another app (or another Talkie copy) owns Control+D. Quit it and reopen Talkie. |
| `start_recording -> Err(...)` | Microphone is blocked or missing. Enable Talkie under Privacy & Security → Microphone. |
| `inject_text: blocked, accessibility not trusted` | Turn on Talkie under Privacy & Security → Accessibility. |
| Accessibility looks on but paste is still blocked | The entry belongs to an older build. Run `tccutil reset Accessibility app.voxscribe`, reopen Talkie, and switch it on again. |
| `inject_text: ... -> Ok(())` but nothing appears | The target app ignored Cmd+V (for example a secure password field). The text is still on Home to copy. |

---

## Contact

<p align="center">
  <a href="https://www.youtube.com/channel/UC9pdMpmZ6ZNAakfcZSxaJXQ" title="YouTube"><img src="https://raw.githubusercontent.com/freyzo/touch-lock/main/assets/social/youtube.svg" alt="YouTube" width="44" height="44" /></a>
</p>
