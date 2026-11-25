"use client"

import { isTauri } from "@/lib/tauri"

/**
 * Menu bar tray for the desktop app. While recording, the logo turns orange and its bars animate.
 */

type Tray = import("@tauri-apps/api/tray").TrayIcon

const RECORDING_FRAMES = 6
const FRAME_MS = 140

let tray: Tray | null = null
let idleIcon: Uint8Array | null = null
let recordingFrames: Uint8Array[] = []
let animation: ReturnType<typeof setInterval> | null = null
let initPromise: Promise<void> | null = null
// Icon calls are async IPC; run them in order so a quick start/stop can't leave the wrong icon.
let queue: Promise<unknown> = Promise.resolve()
const enqueue = (op: () => Promise<unknown>) => {
  queue = queue.then(op).catch(() => {})
}

async function loadPng(path: string): Promise<Uint8Array> {
  return new Uint8Array(await (await fetch(path)).arrayBuffer())
}

export function setTrayRecording(recording: boolean): void {
  const t = tray
  if (!t || !idleIcon) return
  enqueue(() => t.setTooltip(recording ? "VoxScribe – Listening…" : "VoxScribe"))
  if (animation) {
    clearInterval(animation)
    animation = null
  }
  if (recording && recordingFrames.length) {
    let frame = 0
    // Colored frames, so turn off template tinting while they play.
    enqueue(() => t.setIconAsTemplate(false))
    enqueue(() => t.setIcon(recordingFrames[0]))
    let pending = false
    animation = setInterval(() => {
      // If macOS is slow to apply icons, skip frames instead of queueing them up.
      if (pending) return
      pending = true
      frame = (frame + 1) % recordingFrames.length
      const next = recordingFrames[frame]
      enqueue(() => t.setIcon(next).finally(() => (pending = false)))
    }, FRAME_MS)
  } else {
    const icon = idleIcon
    enqueue(() => t.setIcon(icon))
    enqueue(() => t.setIconAsTemplate(true))
  }
}

export function initTray(): Promise<void> {
  if (!isTauri()) return Promise.resolve()
  if (!initPromise) initPromise = createTray()
  return initPromise
}

async function createTray(): Promise<void> {
  try {
    const { invoke } = await import("@tauri-apps/api/core")
    const { TrayIcon } = await import("@tauri-apps/api/tray")
    const { Menu } = await import("@tauri-apps/api/menu")
    const { getCurrentWindow } = await import("@tauri-apps/api/window")
    const { emit } = await import("@tauri-apps/api/event")

    const menu = await Menu.new({
      items: [
        { id: "dictation", text: "Start / stop dictation", action: () => emit("toggle_dictation") },
        {
          id: "show",
          text: "Show VoxScribe",
          action: () => {
            const win = getCurrentWindow()
            win.show().then(() => win.setFocus()).catch(() => {})
          },
        },
        { id: "quit", text: "Quit VoxScribe", action: () => invoke("exit_app") },
      ],
    })

    // Same logo as the sidebar, as a template image so macOS tints it for light/dark menu bars.
    const icon = await loadPng("/tray-icon.png")
    idleIcon = icon
    recordingFrames = await Promise.all(
      Array.from({ length: RECORDING_FRAMES }, (_, i) => loadPng(`/tray-recording-${i}.png`))
    )

    // Reuse the tray across webview reloads instead of adding a second icon.
    let existing = await TrayIcon.getById("voxscribe")
    if (existing) {
      await existing.setMenu(menu)
      await existing.setIcon(icon)
      await existing.setTitle(null)
    } else {
      existing = await TrayIcon.new({
        id: "voxscribe",
        icon,
        iconAsTemplate: true,
        tooltip: "VoxScribe",
        menu,
        showMenuOnLeftClick: true,
      })
    }
    await existing.setIconAsTemplate(true)
    tray = existing
  } catch (e) {
    console.warn("Tray init failed:", e)
  }
}
