"use client"

import { isTauri } from "@/lib/tauri"

/**
 * Menu bar tray for the desktop app. Creates the tray icon and updates the tooltip while recording.
 */

let trayRef: { setTooltip: (t: string) => Promise<void>; setTitle: (t: string | null) => Promise<void> } | null = null
let initPromise: Promise<void> | null = null

export function setTrayRecording(recording: boolean): void {
  if (!trayRef) return
  trayRef.setTooltip(recording ? "VoxScribe – Listening…" : "VoxScribe").catch(() => {})
  // Visible in the menu bar while another app is focused.
  trayRef.setTitle(recording ? "● Rec" : null).catch(() => {})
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
    const { defaultWindowIcon } = await import("@tauri-apps/api/app")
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

    // Reuse the tray across webview reloads instead of adding a second icon.
    let tray = await TrayIcon.getById("voxscribe")
    if (tray) {
      await tray.setMenu(menu)
    } else {
      const icon = await defaultWindowIcon()
      tray = await TrayIcon.new({
        id: "voxscribe",
        icon: icon ?? undefined,
        tooltip: "VoxScribe",
        menu,
        showMenuOnLeftClick: true,
      })
    }
    const t = tray
    trayRef = { setTooltip: (text) => t.setTooltip(text), setTitle: (text) => t.setTitle(text) }
  } catch (e) {
    console.warn("Tray init failed:", e)
  }
}
