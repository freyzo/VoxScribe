"use client"

import { useState, useCallback, useEffect } from "react"
import { AppSidebar, type PageId } from "@/components/app-sidebar"
import { HomePage } from "@/components/home-page"
import { DictionaryPage, type DictionaryWord } from "@/components/dictionary-page"
import { StylePage } from "@/components/style-page"
import { AppErrorBoundary } from "@/components/error-boundary"
import { SOURCE_LANGUAGE, type HistoryEntry, type SourceLanguage } from "@/lib/types"
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from "@/lib/settings"
import { dbDictList, dbDictAdd, dbDictDelete, dbHistoryList, dbHistoryAdd, dbHistoryDelete, parseDbTimestamp, type DbHistoryEntry } from "@/lib/db"
import { useDictation, type DictationResult } from "@/hooks/use-dictation"

const LOCAL_ID_PREFIX = "local-"

function historyFromDb(r: DbHistoryEntry): HistoryEntry {
  return {
    id: String(r.id),
    rawText: r.rawText,
    editedText: r.editedText,
    editMode: r.editMode,
    timestamp: parseDbTimestamp(r.timestamp),
    sourceLanguage: r.sourceLanguage as SourceLanguage,
  }
}

export default function VoxScribeApp() {
  const [activePage, setActivePage] = useState<PageId>("home")

  useEffect(() => {
    const el = document.getElementById("app-loading")
    if (el) el.style.display = "none"
  }, [])

  // History state (shared across pages)
  const [history, setHistory] = useState<HistoryEntry[]>([])

  // Dictionary state
  const [words, setWords] = useState<DictionaryWord[]>([])

  // Style settings, persisted in localStorage. null until loaded so we don't preload the wrong model.
  const [storedSettings, setStoredSettings] = useState<Settings | null>(null)
  const settings = storedSettings ?? DEFAULT_SETTINGS
  useEffect(() => setStoredSettings(loadSettings()), [])

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setStoredSettings((prev) => ({ ...(prev ?? DEFAULT_SETTINGS), ...patch }))
  }, [])
  useEffect(() => {
    if (storedSettings) saveSettings(storedSettings)
  }, [storedSettings])

  // Load dictionary + history from SQLite on mount
  useEffect(() => {
    dbDictList()
      .then((rows) => {
        setWords(
          rows.map((r) => ({
            id: String(r.id),
            word: r.word,
            type: r.type as "manual" | "learned",
            createdAt: parseDbTimestamp(r.createdAt),
          }))
        )
      })
      .catch(() => {}) // not in Tauri — keep empty

    dbHistoryList(200)
      .then((rows) => setHistory(rows.map(historyFromDb)))
      .catch(() => {})
  }, [])

  const handleAddWord = useCallback(async (word: string) => {
    // Wait for the DB id so the word can be deleted right away.
    let entry: DictionaryWord
    try {
      const row = await dbDictAdd(word, "manual")
      entry = { id: String(row.id), word: row.word, type: "manual", createdAt: parseDbTimestamp(row.createdAt) }
    } catch {
      // Not in Tauri: keep it in memory only.
      entry = { id: `${LOCAL_ID_PREFIX}${crypto.randomUUID()}`, word, type: "manual", createdAt: new Date() }
    }
    setWords((prev) => [entry, ...prev.filter((w) => w.id !== entry.id)])
  }, [])

  const handleDeleteWord = useCallback((id: string) => {
    setWords((prev) => prev.filter((w) => w.id !== id))
    if (!id.startsWith(LOCAL_ID_PREFIX)) dbDictDelete(Number(id)).catch(() => {})
  }, [])

  const handleResult = useCallback(async ({ rawText, editedText, editMode }: DictationResult) => {
    // Wait for the DB id so the entry can be deleted right away.
    let entry: HistoryEntry
    try {
      entry = historyFromDb(await dbHistoryAdd(rawText, editedText, editMode, SOURCE_LANGUAGE))
    } catch {
      // Not in Tauri: keep it in memory only.
      entry = {
        id: `${LOCAL_ID_PREFIX}${crypto.randomUUID()}`,
        rawText,
        editedText,
        editMode,
        timestamp: new Date(),
        sourceLanguage: SOURCE_LANGUAGE,
      }
    }
    setHistory((prev) => [entry, ...prev])
  }, [])

  const handleDeleteHistory = useCallback((id: string) => {
    setHistory((prev) => prev.filter((h) => h.id !== id))
    if (!id.startsWith(LOCAL_ID_PREFIX)) dbHistoryDelete(Number(id)).catch(() => {})
  }, [])

  const dictation = useDictation({
    sttModel: storedSettings?.sttModel ?? null,
    editMode: settings.editMode,
    tone: settings.tone,
    dictionaryWords: words.map((w) => w.word),
    onResult: handleResult,
  })

  return (
    <AppErrorBoundary>
      <main className="flex h-screen bg-background">
        <AppSidebar activePage={activePage} onPageChange={setActivePage} />

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {activePage === "home" && (
          <HomePage
            dictation={dictation}
            history={history}
            sttModel={settings.sttModel}
            onDeleteHistory={handleDeleteHistory}
          />
        )}

        {activePage === "dictionary" && (
          <DictionaryPage
            words={words}
            onAddWord={handleAddWord}
            onDeleteWord={handleDeleteWord}
          />
        )}

        {activePage === "style" && (
          <StylePage settings={settings} onChange={updateSettings} />
        )}
        </div>
      </main>
    </AppErrorBoundary>
  )
}
