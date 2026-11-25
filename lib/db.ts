"use client"

import { isTauri } from "@/lib/tauri"

/**
 * TypeScript bridge to the SQLite database via Tauri commands.
 * Outside Tauri, list calls return empty results and writes reject.
 */

let invokePromise: Promise<typeof import("@tauri-apps/api/core")> | null = null
async function getInvoke() {
  if (!invokePromise) invokePromise = import("@tauri-apps/api/core")
  return (await invokePromise).invoke
}

/**
 * Parse a timestamp from SQLite. New rows are ISO 8601 UTC ("...Z"); older rows used
 * datetime('now') ("YYYY-MM-DD HH:MM:SS", UTC without a zone marker), so treat those as UTC too.
 */
export function parseDbTimestamp(value: string): Date {
  const hasZone = /(?:[zZ]|[+-]\d\d:?\d\d)$/.test(value)
  return new Date(hasZone ? value : value.replace(" ", "T") + "Z")
}

// --- Dictionary types ---
export interface DbDictionaryWord {
  id: number
  word: string
  type: string // "manual" | "learned"
  createdAt: string
}

// --- History types ---
export interface DbHistoryEntry {
  id: number
  rawText: string
  editedText: string
  editMode: string
  timestamp: string
  sourceLanguage: string
}

// --- Dictionary API ---
export async function dbDictList(): Promise<DbDictionaryWord[]> {
  if (!isTauri()) return []
  const invoke = await getInvoke()
  return invoke("dict_list")
}

export async function dbDictAdd(word: string, wordType: string = "manual"): Promise<DbDictionaryWord> {
  const invoke = await getInvoke()
  return invoke("dict_add", { word, wordType })
}

export async function dbDictDelete(id: number): Promise<void> {
  const invoke = await getInvoke()
  return invoke("dict_delete", { id })
}

// --- History API ---
export async function dbHistoryList(limit: number = 200): Promise<DbHistoryEntry[]> {
  if (!isTauri()) return []
  const invoke = await getInvoke()
  return invoke("history_list", { limit })
}

export async function dbHistoryAdd(
  rawText: string,
  editedText: string,
  sourceLanguage: string = "en"
): Promise<DbHistoryEntry> {
  const invoke = await getInvoke()
  // The edit_mode column is kept for existing rows; editing modes were removed.
  return invoke("history_add", { rawText, editedText, editMode: "raw", sourceLanguage })
}

export async function dbHistoryDelete(id: number): Promise<void> {
  const invoke = await getInvoke()
  return invoke("history_delete", { id })
}
