"use client"

import { useState, useCallback, useEffect } from "react"
import { AppSidebar, type PageId } from "@/components/app-sidebar"
import { HomePage } from "@/components/home-page"
import { DictionaryPage, type DictionaryWord } from "@/components/dictionary-page"
import { StylePage } from "@/components/style-page"
import { ModelsPage } from "@/components/models-page"
import { AppErrorBoundary } from "@/components/error-boundary"
import type { HistoryEntry, SourceLanguage } from "@/lib/types"
import type { EditMode, Tone } from "@/lib/text-edit"
import { dbDictList, dbDictAdd, dbDictDelete, dbHistoryList, dbHistoryAdd } from "@/lib/db"
import { useDictation, type DictationResult } from "@/hooks/use-dictation"
import { SOURCE_LANGUAGE } from "@/lib/types"

export default function FlowApp() {
  const [activePage, setActivePage] = useState<PageId>("home")

  useEffect(() => {
    const el = document.getElementById("app-loading")
    if (el) el.style.display = "none"
  }, [])

  // History state (shared across pages)
  const [history, setHistory] = useState<HistoryEntry[]>([])

  // Dictionary state
  const [words, setWords] = useState<DictionaryWord[]>([])

  // Style settings
  const [editMode, setEditMode] = useState<EditMode>("light")
  const [tone, setTone] = useState<Tone>("professional")
  const [customPrompt, setCustomPrompt] = useState("")
  const [sttModel, setSttModel] = useState("whisper-tiny")
  const [llmModel, setLlmModel] = useState("phi-3-mini")
  const [editStrength, setEditStrength] = useState(50)

  // Load dictionary + history from SQLite on mount
  useEffect(() => {
    dbDictList()
      .then((rows) => {
        setWords(
          rows.map((r) => ({
            id: String(r.id),
            word: r.word,
            type: r.type as "manual" | "learned",
            createdAt: new Date(r.createdAt),
          }))
        )
      })
      .catch(() => {}) // not in Tauri — keep empty

    dbHistoryList(200)
      .then((rows) => {
        setHistory(
          rows.map((r) => ({
            id: String(r.id),
            rawText: r.rawText,
            editedText: r.editedText,
            editMode: r.editMode as EditMode,
            timestamp: new Date(r.timestamp),
            sourceLanguage: r.sourceLanguage as SourceLanguage,
          }))
        )
      })
      .catch(() => {})
  }, [])

  const handleAddWord = useCallback((word: string) => {
    // Optimistic update + persist to DB
    const tempId = Date.now().toString()
    setWords((prev) => [
      { id: tempId, word, type: "manual", createdAt: new Date() },
      ...prev,
    ])
    dbDictAdd(word, "manual")
      .then((row) => {
        // Replace temp id with real DB id
        setWords((prev) =>
          prev.map((w) => (w.id === tempId ? { ...w, id: String(row.id) } : w))
        )
      })
      .catch(() => {})
  }, [])

  const handleDeleteWord = useCallback((id: string) => {
    setWords((prev) => prev.filter((w) => w.id !== id))
    dbDictDelete(Number(id)).catch(() => {})
  }, [])

  const handleResult = useCallback(({ rawText, editedText, editMode }: DictationResult) => {
    const tempId = crypto.randomUUID()
    setHistory((prev) => [
      { id: tempId, rawText, editedText, editMode, timestamp: new Date(), sourceLanguage: SOURCE_LANGUAGE },
      ...prev,
    ])
    dbHistoryAdd(rawText, editedText, editMode, SOURCE_LANGUAGE)
      .then((row) => {
        setHistory((prev) => prev.map((h) => (h.id === tempId ? { ...h, id: String(row.id) } : h)))
      })
      .catch(() => {})
  }, [])

  const dictation = useDictation({
    sttModel,
    editMode,
    tone,
    dictionaryWords: words.map((w) => w.word),
    onResult: handleResult,
  })

  return (
    <AppErrorBoundary>
      <main className="flex h-screen bg-background">
        <AppSidebar activePage={activePage} onPageChange={setActivePage} />

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {activePage === "home" && (
          <HomePage dictation={dictation} history={history} sttModel={sttModel} />
        )}

        {activePage === "dictionary" && (
          <DictionaryPage
            words={words}
            onAddWord={handleAddWord}
            onDeleteWord={handleDeleteWord}
          />
        )}

        {activePage === "style" && (
          <StylePage
            editMode={editMode}
            onEditModeChange={setEditMode}
            tone={tone}
            onToneChange={setTone}
            customPrompt={customPrompt}
            onCustomPromptChange={setCustomPrompt}
            sttModel={sttModel}
            onSttModelChange={setSttModel}
            llmModel={llmModel}
            onLlmModelChange={setLlmModel}
            editStrength={editStrength}
            onEditStrengthChange={setEditStrength}
          />
        )}

        {activePage === "models" && (
          <ModelsPage
            sttModel={sttModel}
            onSttModelChange={setSttModel}
            llmModel={llmModel}
            onLlmModelChange={setLlmModel}
          />
        )}
        </div>
      </main>
    </AppErrorBoundary>
  )
}
