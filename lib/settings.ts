export type SttModel = "whisper-tiny" | "whisper-small"

export interface Settings {
  sttModel: SttModel
}

export const DEFAULT_SETTINGS: Settings = {
  sttModel: "whisper-tiny",
}

// Pre-rename key; changing it would drop users' saved settings.
const STORAGE_KEY = "voxscribe.settings"
const STT_MODELS: SttModel[] = ["whisper-tiny", "whisper-small"]

export function loadSettings(): Settings {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}")
    const sttModel = STT_MODELS.includes(stored.sttModel) ? stored.sttModel : DEFAULT_SETTINGS.sttModel
    return { sttModel }
  } catch {
    return DEFAULT_SETTINGS
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // Storage unavailable; settings only last for this session.
  }
}
