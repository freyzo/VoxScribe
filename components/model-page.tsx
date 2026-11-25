"use client"

import { cn } from "@/lib/utils"
import { ScrollArea } from "@/components/ui/scroll-area"
import type { Settings, SttModel } from "@/lib/settings"

interface ModelPageProps {
  settings: Settings
  onChange: (patch: Partial<Settings>) => void
}

const models: { value: SttModel; label: string; description: string }[] = [
  { value: "whisper-tiny", label: "Whisper Tiny", description: "Fastest. ~40 MB download on first use." },
  { value: "whisper-small", label: "Whisper Small", description: "More accurate, slower. ~250 MB download." },
]

export function ModelPage({ settings, onChange }: ModelPageProps) {
  return (
    <ScrollArea className="h-full min-h-0 flex-1">
      <div className="mx-auto min-h-full max-w-[860px] px-8 py-8">
        <h1 className="font-serif text-3xl font-medium text-foreground">Model</h1>

        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {models.map((model) => {
            const isActive = settings.sttModel === model.value
            return (
              <button
                key={model.value}
                onClick={() => onChange({ sttModel: model.value })}
                className={cn(
                  "flex flex-col items-start gap-1.5 rounded-xl border bg-card p-4 text-left transition-all glass:bg-white/55 glass:backdrop-blur-xl",
                  isActive ? "border-primary shadow-sm" : "border-border hover:border-muted-foreground/30"
                )}
              >
                <span className={cn("text-sm font-medium", isActive ? "text-foreground" : "text-muted-foreground")}>
                  {model.label}
                </span>
                <p className="text-xs leading-relaxed text-muted-foreground">{model.description}</p>
              </button>
            )
          })}
        </div>
      </div>
    </ScrollArea>
  )
}
