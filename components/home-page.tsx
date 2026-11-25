"use client"

import { useEffect, useState } from "react"
import { getHotkeyError, isAccessibilityTrusted, openAccessibilitySettings } from "@/lib/tauri"
import { WaveformVisualizer } from "@/components/waveform-visualizer"
import type { HistoryEntry } from "@/lib/types"
import type { Dictation } from "@/hooks/use-dictation"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Clock, Copy, Check, Trash2 } from "lucide-react"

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
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [canPaste, setCanPaste] = useState(true)
  const [hotkeyError, setHotkeyError] = useState<string | null>(null)
  useEffect(() => {
    getHotkeyError().then(setHotkeyError)
  }, [])

  // Re-check until permission is granted (macOS doesn't notify us when it changes).
  useEffect(() => {
    let active = true
    const check = () => isAccessibilityTrusted().then((ok) => active && setCanPaste(ok))
    check()
    const id = setInterval(check, 2000)
    return () => {
      active = false
      clearInterval(id)
    }
  }, [])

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
        {hotkeyError && (
          <div className="mb-4 rounded-xl border border-destructive/30 bg-destructive/5 p-4">
            <p className="text-sm text-foreground">{hotkeyError}</p>
          </div>
        )}

        {!canPaste && (
          <div className="mb-4 flex items-center justify-between gap-4 rounded-xl border border-destructive/30 bg-destructive/5 p-4">
            <p className="text-sm text-foreground">
              Turn on <strong>Accessibility</strong> for VoxScribe so it can paste into other apps.
            </p>
            <button
              onClick={() => void openAccessibilitySettings()}
              className="shrink-0 rounded-full bg-primary px-4 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Open Settings
            </button>
          </div>
        )}

        {/* Dictation status */}
        <div className="flex items-center gap-8 rounded-xl border border-border bg-banner p-6 glass:border-white/70 glass:bg-white/55 glass:shadow-sm glass:backdrop-blur-xl">
          <div className="flex flex-1 flex-col gap-2">
            <h2 className="font-serif text-2xl font-medium text-banner-foreground">
              {phase === "idle"
                ? "Hold Ctrl+D to dictate"
                : phase === "starting"
                  ? "Starting microphone…"
                  : isRecording
                    ? "Listening…"
                    : "Transcribing…"}
            </h2>
            <p className="text-sm text-muted-foreground">
              {isRecording
                ? `${Math.floor(duration / 60)}:${(duration % 60).toString().padStart(2, "0")} · release to paste`
                : "Release to paste into the active app."}
            </p>
            {modelStatus === "loading" && (
              <p className="text-xs text-muted-foreground">
                Loading the {sttModel === "whisper-small" ? "Small" : "Tiny"} speech model (first use downloads it)…
              </p>
            )}
            {modelStatus === "error" && modelError && (
              <p className="text-xs text-destructive">Model error: {modelError}</p>
            )}
          </div>
          <div className="hidden h-16 w-48 md:block">
            <WaveformVisualizer levels={audioLevels} isRecording={isRecording} />
          </div>
        </div>

        {/* Status */}
        {notice && (
          <div className="mt-4 rounded-lg border border-green-700/30 bg-green-700/5 px-4 py-2">
            <p className="text-xs text-green-700">{notice}</p>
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
          <div className="mt-4 flex max-h-48 flex-col gap-3 overflow-y-auto rounded-lg border border-border bg-card p-4 glass:border-white/70 glass:bg-white/55 glass:shadow-sm glass:backdrop-blur-xl">
            <div className="flex min-w-0 flex-1 items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-serif text-base leading-relaxed text-foreground">{lastText}</p>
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
                            <p className="max-h-32 min-w-0 flex-1 overflow-y-auto font-serif text-base leading-relaxed text-foreground">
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

      </div>
    </ScrollArea>
  )
}
