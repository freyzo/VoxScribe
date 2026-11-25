# VoxScribe

Local voice dictation for macOS: hold a hotkey, speak English, and the cleaned-up text is pasted into whatever app you are using.

## Preview

![VoxScribe Preview](public/VoxScribe.gif)

## Why This Project

I built VoxScribe because voice input should be private, fast, and work everywhere — without sending your words to the cloud.
Goal: let users dictate into any app with on-device transcription.

Context:
- The average person types 40 WPM but speaks 130 WPM — voice is 3x faster.
- Cloud-based dictation tools send every word to remote servers, raising privacy concerns for sensitive work.

Sources:
- https://www.ncbi.nlm.nih.gov/pmc/articles/PMC6456571/
- https://hai.stanford.edu/news/speech-faster-typing
- https://www.eff.org/deeplinks/2023/08/your-voice-your-data

## Features

- **English only for now.** Other languages are planned; the language setting lives in `lib/types.ts` (`SourceLanguage`) and the `source_language` history column.
- Hold **Control+D** anywhere (any app, any VoxScribe page) to record; release to transcribe and paste into the focused app.
- On-device speech-to-text with Whisper **tiny.en** (fast) or **small.en** (more accurate), chosen on the Model page.
- Dictionary (similar to Wispr Flow's):
  - Words are passed to Whisper as a prompt (`<|startofprev|>`) so it leans toward your spellings.
  - After transcription, a plain entry is enforced: exact matches get its capitalization, sound-alikes are
    replaced (a Metaphone-style sound key + spelling distance, e.g. "Jason" -> `json`), and acronyms also match
    spelled-out letters ("X P I A" -> `XPIA`).
  - `from -> to` entries replace text.
- History of past dictations grouped by day, with copy and delete.
- Menu bar tray icon with a start/stop dictation item.
- Settings are saved locally; dictionary and history are stored in SQLite.

## Architecture

```text
Mic (native capture in Rust via cpal, resampled to 16 kHz mono)
  -> Web Worker: transformers.js Whisper (tiny.en / small.en)
  -> repetition cleanup + dictionary (lib/text-edit.ts)
  -> Rust command inject_text: clipboard (arboard) + Cmd+V (enigo) into the active app
```

- **Frontend** (Next.js 16 static export, React 19, Tailwind v4) runs inside the Tauri webview.
  `hooks/use-dictation.ts` is mounted once at the app root and owns recording, the hotkey and Tauri events.
- **Speech-to-text** runs in `public/transcription-worker.js` using `@huggingface/transformers`.
  Model weights are downloaded from Hugging Face on first use and cached by the webview.
- **Rust side** (`src-tauri/`, Tauri 2):
  - global shortcut Control+D (`tauri-plugin-global-shortcut`) emits `start_dictation` / `stop_dictation`;
  - `inject_text` hides the window, pastes via clipboard + Cmd+V, then restores the previous clipboard;
  - SQLite (`rusqlite`) stores the dictionary and history in the app data directory (`voxscribe.db`);
  - runs as a macOS accessory app (no Dock icon) so the target app keeps focus.

## Project Structure

```text
app/
├── layout.tsx                  # root layout, fonts, tray init
├── page.tsx                    # app state: settings, dictionary, history, page switching
└── globals.css                 # design tokens
components/
├── app-sidebar.tsx             # navigation (Home, Dictionary, Model)
├── home-page.tsx               # recording status, waveform, history
├── dictionary-page.tsx         # dictionary words and replacements
├── model-page.tsx              # speech model picker
├── waveform-visualizer.tsx     # canvas audio bars
├── error-boundary.tsx
├── tray-init.tsx
└── ui/                         # button, input, scroll-area
hooks/
├── use-dictation.ts            # global dictation controller (hotkey, Tauri events, pipeline)
└── use-audio-engine.ts         # mic capture (native in the app, Web Audio in a browser)
lib/
├── text-edit.ts                # repetition cleanup, dictionary rules
├── transcription-worker-client.ts
├── settings.ts                 # localStorage settings
├── db.ts                       # SQLite commands (Tauri)
├── inject-text.ts              # paste into the active app
├── tray.ts, tauri.ts, types.ts, utils.ts
public/
└── transcription-worker.js     # Whisper Web Worker
scripts/
└── wait-dev-server.mjs         # starts Next dev server for tauri dev
src-tauri/
├── src/lib.rs                  # commands, global shortcut, inject_text
├── src/db.rs                   # SQLite
├── src/recorder.rs             # native microphone capture (cpal)
├── capabilities/default.json
├── Info.plist                  # microphone usage description
└── tauri.conf.json
```

## Run

Requirements: Node.js, pnpm, and Rust (for Tauri).

```bash
pnpm install
pnpm tauri:dev     # run the desktop app in development
pnpm tauri:build   # build VoxScribe.app
pnpm typecheck     # TypeScript check
```

`pnpm dev` runs only the web UI in a browser; pasting into other apps needs the desktop app.

**The first dictation needs internet**: the Whisper model (~40 MB for tiny.en, ~250 MB for small.en) is downloaded from Hugging Face and then cached.

## macOS permissions

1. **Microphone**: macOS asks the first time you record. If you denied it, enable VoxScribe under System Settings → Privacy & Security → Microphone.
2. **Accessibility**: required to paste into other apps. Add the app under System Settings → Privacy & Security → Accessibility.
   - Dev build: click **+**, press Cmd+Shift+G, go to `src-tauri/target/debug` and select **voxscribe**.
   - Built app: add **VoxScribe**.
   - Easiest: click **Open Settings** on the Home banner; macOS adds VoxScribe to the list and you switch it on.
   - `pnpm tauri:build` signs the app with a local self-signed certificate (`scripts/macos-sign.sh`, created on
     first run in `~/Library/Application Support/VoxScribe-signing`). The stable signature means macOS keeps the
     Microphone and Accessibility permissions across rebuilds. It is not a Developer ID, so it's for local use only.
3. VoxScribe has no Dock icon. Open its window from the menu bar tray icon. Closing the window only hides it;
   Ctrl+D keeps working. Quit from the tray menu.
