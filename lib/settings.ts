import type { EditMode, Tone } from "@/lib/text-edit"

export type SttModel = "whisper-tiny" | "whisper-small"

export interface Settings {
  sttModel: SttModel
  editMode: EditMode
  tone: Tone
}

export const DEFAULT_SETTINGS: Settings = {
  sttModel: "whisper-tiny",
  editMode: "light",
  tone: "professional",
}

const STORAGE_KEY = "voxscribe.settings"
const STT_MODELS: SttModel[] = ["whisper-tiny", "whisper-small"]
const EDIT_MODES: EditMode[] = ["raw", "light", "aggressive"]
const TONES: Tone[] = ["casual", "professional", "concise"]

function pick<T>(value: unknown, allowed: T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback
}

export function loadSettings(): Settings {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}")
    return {
      sttModel: pick(stored.sttModel, STT_MODELS, DEFAULT_SETTINGS.sttModel),
      editMode: pick(stored.editMode, EDIT_MODES, DEFAULT_SETTINGS.editMode),
      tone: pick(stored.tone, TONES, DEFAULT_SETTINGS.tone),
    }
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
