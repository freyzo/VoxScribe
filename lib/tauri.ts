/** True when running inside the Tauri desktop app (withGlobalTauri is off, so check the internals object). */
export function isTauri(): boolean {
  if (typeof window === "undefined") return false
  return "__TAURI_INTERNALS__" in window
}

/** Bring the VoxScribe window to the front (e.g. to show an error while another app is focused). */
export async function revealWindow(): Promise<void> {
  if (!isTauri()) return
  try {
    const { getCurrentWindow } = await import("@tauri-apps/api/window")
    const win = getCurrentWindow()
    await win.show()
    await win.setFocus()
  } catch {
    // ignore
  }
}

/** Whether macOS lets VoxScribe paste into other apps. Always true outside Tauri. */
export async function isAccessibilityTrusted(): Promise<boolean> {
  if (!isTauri()) return true
  try {
    const { invoke } = await import("@tauri-apps/api/core")
    return await invoke<boolean>("accessibility_trusted")
  } catch {
    return true
  }
}

export async function openAccessibilitySettings(): Promise<void> {
  if (!isTauri()) return
  const { invoke } = await import("@tauri-apps/api/core")
  await invoke("open_accessibility_settings").catch(() => {})
}

/** Why the global Ctrl+D hotkey is unavailable, or null if it works. */
export async function getHotkeyError(): Promise<string | null> {
  if (!isTauri()) return null
  try {
    const { invoke } = await import("@tauri-apps/api/core")
    return (await invoke<string | null>("hotkey_error")) ?? null
  } catch {
    return null
  }
}

/** Write a line to the app log (~/Library/Logs/VoxScribe/voxscribe.log). */
export function logEvent(message: string): void {
  if (!isTauri()) return
  import("@tauri-apps/api/core")
    .then(({ invoke }) => invoke("log_event", { message }))
    .catch(() => {})
}
