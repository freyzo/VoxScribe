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
    const icon = new Uint8Array(await (await fetch("/tray-icon.png")).arrayBuffer())

    // Reuse the tray across webview reloads instead of adding a second icon.
    let tray = await TrayIcon.getById("voxscribe")
    if (tray) {
      await tray.setMenu(menu)
      await tray.setIcon(icon)
    } else {
      tray = await TrayIcon.new({
        id: "voxscribe",
        icon,
        iconAsTemplate: true,
        tooltip: "VoxScribe",
        menu,
        showMenuOnLeftClick: true,
      })
    }
    await tray.setIconAsTemplate(true)
    const t = tray
    trayRef = { setTooltip: (text) => t.setTooltip(text), setTitle: (text) => t.setTitle(text) }
  } catch (e) {
    console.warn("Tray init failed:", e)
  }
}
