"use client"

import { cn } from "@/lib/utils"
import { ScrollArea } from "@/components/ui/scroll-area"
import { FileText, Wand2, Sparkles, MessageSquare, Briefcase, Minimize2, Zap, Gauge } from "lucide-react"
import type { EditMode, Tone } from "@/lib/text-edit"
import type { Settings, SttModel } from "@/lib/settings"

interface StylePageProps {
  settings: Settings
  onChange: (patch: Partial<Settings>) => void
}

type Option<T> = { value: T; label: string; description: string; icon: React.ComponentType<{ className?: string }> }

const sttModels: Option<SttModel>[] = [
  { value: "whisper-tiny", label: "Whisper Tiny", description: "Fastest. ~40 MB download on first use.", icon: Zap },
  { value: "whisper-small", label: "Whisper Small", description: "More accurate, slower. ~250 MB download.", icon: Gauge },
]

const editModes: Option<EditMode>[] = [
  { value: "raw", label: "Raw", description: "No editing, exact transcription", icon: FileText },
  { value: "light", label: "Light Edit", description: "Fix capitalization, punctuation and filler words", icon: Wand2 },
  { value: "aggressive", label: "Rewrite", description: "Light edit plus filler-phrase removal and tone", icon: Sparkles },
]

const tones: Option<Tone>[] = [
  { value: "casual", label: "Casual", description: "Keep your wording", icon: MessageSquare },
  { value: "professional", label: "Professional", description: "Swap casual words for formal ones", icon: Briefcase },
  { value: "concise", label: "Concise", description: "Shorten wordy phrases", icon: Minimize2 },
]

function OptionGroup<T extends string>({
  title,
  options,
  value,
  onChange,
}: {
  title: string
  options: Option<T>[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <section className="mt-8">
      <h2 className="text-sm font-semibold text-foreground uppercase tracking-wider">{title}</h2>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {options.map((option) => {
          const Icon = option.icon
          const isActive = value === option.value
          return (
            <button
              key={option.value}
              onClick={() => onChange(option.value)}
              className={cn(
                "flex flex-col items-start gap-2 rounded-xl border p-4 text-left transition-all",
                isActive ? "border-foreground bg-card shadow-sm" : "border-border bg-card hover:border-muted-foreground/30"
              )}
            >
              <div className="flex items-center gap-2">
                <Icon className={cn("size-4", isActive ? "text-foreground" : "text-muted-foreground")} />
                <span className={cn("text-sm font-medium", isActive ? "text-foreground" : "text-muted-foreground")}>
                  {option.label}
                </span>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">{option.description}</p>
            </button>
          )
        })}
      </div>
    </section>
  )
}

export function StylePage({ settings, onChange }: StylePageProps) {
  return (
    <ScrollArea className="h-full min-h-0 flex-1">
      <div className="mx-auto min-h-full max-w-[860px] px-8 py-8">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Style</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Choose the English speech model and how VoxScribe cleans up your text. Editing is rule-based and runs locally.
        </p>

        <OptionGroup
          title="Speech model (English)"
          options={sttModels}
          value={settings.sttModel}
          onChange={(sttModel) => onChange({ sttModel })}
        />

        <OptionGroup
          title="Edit mode"
          options={editModes}
          value={settings.editMode}
          onChange={(editMode) => onChange({ editMode })}
        />

        {settings.editMode === "aggressive" && (
          <OptionGroup title="Tone" options={tones} value={settings.tone} onChange={(tone) => onChange({ tone })} />
        )}
      </div>
    </ScrollArea>
  )
}
