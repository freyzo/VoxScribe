"use client"

import { useState } from "react"
import { WaveformVisualizer } from "@/components/waveform-visualizer"
import type { HistoryEntry } from "@/lib/types"
import type { Dictation } from "@/hooks/use-dictation"
import { ScrollArea } from "@/components/ui/scroll-area"
import { X, Clock, Copy, Check, Keyboard, Trash2 } from "lucide-react"

interface HomePageProps {
  dictation: Dictation
  history: HistoryEntry[]
  sttModel: string
  onDeleteHistory: (id: string) => void
}

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

/** Group label by local calendar day ("TODAY", "YESTERDAY", or the date). */
function dayLabel(date: Date, now: Date): string {
  const diffDays = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000)
  if (diffDays === 0) return "TODAY"
  if (diffDays === 1) return "YESTERDAY"
  return date.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" }).toUpperCase()
}

export function HomePage({ dictation, history, sttModel, onDeleteHistory }: HomePageProps) {
  const { phase, audioLevels, duration, error, notice, lastText, modelStatus, modelError } = dictation
  const [showBanner, setShowBanner] = useState(true)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const handleCopy = async (text: string, id: string) => {
    await navigator.clipboard.writeText(text)
    setCopiedId(id)
    setTimeout(() => setCopiedId(null), 2000)
  }

  // Group history by date
  const now = new Date()
  const groupedHistory = history.reduce<Record<string, HistoryEntry[]>>((groups, entry) => {
    const label = dayLabel(new Date(entry.timestamp), now)

    if (!groups[label]) groups[label] = []
    groups[label].push(entry)
    return groups
  }, {})

  const isRecording = phase === "recording"

  return (
    <ScrollArea className="h-full min-h-0 flex-1">
      <div className="mx-auto min-h-full max-w-[860px] px-8 py-8">
        {/* Header */}
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground text-balance">
            Welcome back
          </h1>
        </div>

        {/* Recording banner / CTA */}
        {showBanner && (
          <div className="relative mt-6 overflow-hidden rounded-xl border border-border bg-banner p-6">
            <button
              onClick={() => setShowBanner(false)}
              className="absolute right-4 top-4 text-muted-foreground hover:text-foreground"
              aria-label="Dismiss banner"
            >
              <X className="size-5" />
            </button>
            <div className="flex items-center gap-8">
              <div className="flex flex-1 flex-col gap-3">
                <h2 className="text-xl font-semibold text-banner-foreground text-pretty">
                  Start dictating anywhere
                </h2>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  <strong>Hold</strong> <kbd className="rounded border border-border bg-muted px-1 font-mono text-xs">Ctrl+D</kbd> to record; <strong>release</strong> to stop and paste. Text is always typed into the active app (Notes, Terminal, etc.).
                </p>
                <div className="flex items-center gap-3 pt-1">
                  <Keyboard className="size-4 text-muted-foreground" />
                  <span className="text-sm text-muted-foreground">Text is typed into the focused app when you stop.</span>
                </div>
                {modelStatus === "loading" && (
                  <p className="text-xs text-blue-400">
                    Loading {sttModel} model (the first run downloads it from Hugging Face)...
                  </p>
                )}
                {modelStatus === "error" && modelError && (
                  <p className="text-xs text-red-400">
                    Model error: {modelError}
                  </p>
                )}
                <div className="flex items-center gap-4 pt-2">
                  <div className="flex flex-col gap-2">
                    <span className="text-sm font-medium text-foreground">
                      {phase === "idle"
                        ? "Hold Ctrl+D to start"
                        : phase === "starting"
                          ? "Starting microphone..."
                          : isRecording
                            ? "Listening... (release Ctrl+D to stop)"
                            : "Transcribing..."}
                    </span>
                    {isRecording && (
                      <span className="text-xs text-muted-foreground font-mono">
                        {Math.floor(duration / 60)}:{(duration % 60).toString().padStart(2, "0")}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              {/* Waveform */}
              <div className="hidden h-16 w-48 md:block">
                <WaveformVisualizer
                  levels={audioLevels}
                  isRecording={isRecording}
                  variant="bars"
                />
              </div>
            </div>
          </div>
        )}

        {/* Status */}
        {notice && (
          <div className="mt-4 rounded-lg border border-green-500/30 bg-green-500/5 px-4 py-2">
            <p className="text-xs text-green-400">{notice}</p>
          </div>
        )}

        {/* Error display */}
        {error && (
          <div className="mt-4 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3">
            <p className="text-sm text-destructive whitespace-pre-line">{error}</p>
          </div>
        )}

        {/* Latest text */}
        {lastText && phase === "idle" && (
          <div className="mt-4 flex max-h-48 flex-col gap-3 overflow-y-auto rounded-lg border border-border bg-card p-4">
            <div className="flex min-w-0 flex-1 items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm leading-relaxed text-foreground">{lastText}</p>
              </div>
              <button
                onClick={() => handleCopy(lastText, "latest")}
                className="shrink-0 text-muted-foreground hover:text-foreground"
                aria-label="Copy text"
              >
                {copiedId === "latest" ? <Check className="size-4" /> : <Copy className="size-4" />}
              </button>
            </div>
          </div>
        )}

        {/* History */}
        {Object.keys(groupedHistory).length > 0 && (
          <div className="mt-10 flex flex-col gap-8">
            {Object.entries(groupedHistory).map(([dateLabel, entries]) => (
              <div key={dateLabel}>
                <p className="mb-4 text-xs font-semibold tracking-widest text-muted-foreground">
                  {dateLabel}
                </p>
                <div className="flex flex-col gap-0">
                  {entries.map((entry, index) => {
                    const timeStr = new Date(entry.timestamp).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                    const displayText = entry.editedText || entry.rawText
                    return (
                      <div
                        key={`${dateLabel}-${entry.id}-${index}`}
                        className="flex gap-6 border-t border-border py-5"
                      >
                        <div className="flex items-start gap-1.5 pt-0.5 text-sm text-muted-foreground shrink-0 w-20">
                          <Clock className="size-3.5 mt-0.5" />
                          <span>{timeStr}</span>
                        </div>
                        <div className="flex min-w-0 flex-1 flex-col gap-2">
                          <div className="flex min-w-0 flex-1 items-start justify-between gap-3">
                            <p className="max-h-32 min-w-0 flex-1 overflow-y-auto text-sm leading-relaxed text-foreground">
                              {displayText}
                            </p>
                            <button
                              onClick={() => handleCopy(displayText, entry.id)}
                              className="shrink-0 text-muted-foreground hover:text-foreground"
                            >
                              {copiedId === entry.id ? <Check className="size-4" /> : <Copy className="size-4" />}
                            </button>
                            <button
                              onClick={() => onDeleteHistory(entry.id)}
                              className="shrink-0 text-muted-foreground hover:text-destructive"
                              aria-label="Delete entry"
                            >
                              <Trash2 className="size-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Empty state */}
        {history.length === 0 && (
          <div className="mt-16 flex flex-col items-center justify-center gap-3 text-center">
            <div className="size-12 rounded-full bg-muted flex items-center justify-center">
              <Clock className="size-5 text-muted-foreground" />
            </div>
            <p className="text-sm text-muted-foreground">
              Your dictation history will appear here
            </p>
          </div>
        )}
      </div>
    </ScrollArea>
  )
}
