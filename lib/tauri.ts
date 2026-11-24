/** True when running inside the Tauri desktop app (withGlobalTauri is off, so check the internals object). */
export function isTauri(): boolean {
  if (typeof window === "undefined") return false
  return "__TAURI_INTERNALS__" in window
}
