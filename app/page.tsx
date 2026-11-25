"use client"

import { useState, useCallback, useEffect } from "react"
import { AppSidebar, type PageId } from "@/components/app-sidebar"
import { HomePage } from "@/components/home-page"
import { DictionaryPage, type DictionaryWord } from "@/components/dictionary-page"
import { ModelPage } from "@/components/model-page"
import { AppErrorBoundary } from "@/components/error-boundary"
import { SOURCE_LANGUAGE, type HistoryEntry, type SourceLanguage } from "@/lib/types"
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from "@/lib/settings"
import { dbDictList, dbDictAdd, dbDictDelete, dbHistoryList, dbHistoryAdd, dbHistoryDelete, parseDbTimestamp, type DbHistoryEntry } from "@/lib/db"
import { useDictation, type DictationResult } from "@/hooks/use-dictation"
import { isTauri, logEvent } from "@/lib/tauri"

const LOCAL_ID_PREFIX = "local-"
const HISTORY_LIMIT = 200

function historyFromDb(r: DbHistoryEntry): HistoryEntry {
  return {
    id: String(r.id),
    rawText: r.rawText,
    editedText: r.editedText,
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

  // Settings, persisted in localStorage. null until loaded so we don't preload the wrong model.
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
            createdAt: parseDbTimestamp(r.createdAt),
          }))
        )
      })
      .catch(() => {}) // not in Tauri — keep empty

    dbHistoryList(HISTORY_LIMIT)
      .then((rows) => setHistory(rows.map(historyFromDb)))
      .catch(() => {})
  }, [])

  const handleAddWord = useCallback(async (word: string) => {
    // Wait for the DB id so the word can be deleted right away.
    let entry: DictionaryWord
    try {
      const row = await dbDictAdd(word, "manual")
      entry = { id: String(row.id), word: row.word, createdAt: parseDbTimestamp(row.createdAt) }
    } catch (err) {
      // In the app a failed save must not look saved; in a plain browser keep it in memory.
      if (isTauri()) {
        logEvent(`dict_add failed: ${String(err)}`)
        return
      }
      entry = { id: `${LOCAL_ID_PREFIX}${crypto.randomUUID()}`, word, createdAt: new Date() }
    }
    setWords((prev) => [entry, ...prev.filter((w) => w.id !== entry.id)])
  }, [])

  const handleDeleteWord = useCallback((id: string) => {
    setWords((prev) => prev.filter((w) => w.id !== id))
    if (!id.startsWith(LOCAL_ID_PREFIX)) dbDictDelete(Number(id)).catch(() => {})
  }, [])

  const handleResult = useCallback(async ({ rawText, editedText }: DictationResult) => {
    // Wait for the DB id so the entry can be deleted right away.
    let entry: HistoryEntry
    try {
      entry = historyFromDb(await dbHistoryAdd(rawText, editedText, SOURCE_LANGUAGE))
    } catch (err) {
      // Still show it this session; outside the app history is never saved.
      if (isTauri()) logEvent(`history_add failed: ${String(err)}`)
      entry = {
        id: `${LOCAL_ID_PREFIX}${crypto.randomUUID()}`,
        rawText,
        editedText,
        timestamp: new Date(),
        sourceLanguage: SOURCE_LANGUAGE,
      }
    }
    setHistory((prev) => [entry, ...prev].slice(0, HISTORY_LIMIT))
  }, [])

  const handleDeleteHistory = useCallback((id: string) => {
    setHistory((prev) => prev.filter((h) => h.id !== id))
    if (!id.startsWith(LOCAL_ID_PREFIX)) dbHistoryDelete(Number(id)).catch(() => {})
  }, [])

  const dictation = useDictation({
    sttModel: storedSettings?.sttModel ?? null,
    dictionaryWords: words.map((w) => w.word),
    onResult: handleResult,
  })

  return (
    <AppErrorBoundary>
      <main className="relative flex h-screen bg-background glass:bg-transparent">
        {/* The title bar is transparent in the app; this strip keeps the window draggable. */}
        <div data-tauri-drag-region className="absolute inset-x-0 top-0 z-10 h-7" />
        <AppSidebar activePage={activePage} onPageChange={setActivePage} />

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden glass:bg-background/75">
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

        {activePage === "model" && (
          <ModelPage settings={settings} onChange={updateSettings} />
        )}
        </div>
      </main>
    </AppErrorBoundary>
  )
}
