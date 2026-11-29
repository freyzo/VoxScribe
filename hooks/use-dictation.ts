"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { listen } from "@tauri-apps/api/event"
import { useAudioEngine } from "@/hooks/use-audio-engine"
import { preloadWorker, transcribeInWorker } from "@/lib/transcription-worker-client"
import { injectTextIntoActiveApp, preloadTauriInject } from "@/lib/inject-text"
import { setTrayRecording } from "@/lib/tray"
import { logEvent, revealWindow } from "@/lib/tauri"
import { applyDictionary, collapseRepetition, vocabularyFromDictionary } from "@/lib/text-edit"

const MAX_RECORDING_MS = 5 * 60 * 1000

export type DictationPhase = "idle" | "starting" | "recording" | "processing"
export type ModelStatus = "loading" | "ready" | "error"

export interface DictationResult {
  rawText: string
  editedText: string
}

interface DictationOptions {
  /** null until settings are loaded; nothing is preloaded before that. */
  sttModel: string | null
  dictionaryWords: string[]
  onResult: (result: DictationResult) => void
}

/**
 * App-wide dictation controller. Mounted once at the app root so the hotkey
 * works on every page and recording survives page navigation.
 */
export function useDictation(options: DictationOptions) {
  const { audioLevels, duration, error: audioError, startRecording, stopRecording } = useAudioEngine()

  const [phase, setPhaseState] = useState<DictationPhase>("idle")
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [lastText, setLastText] = useState("")
  const [modelStatus, setModelStatus] = useState<ModelStatus>("loading")
  const [modelError, setModelError] = useState<string | null>(null)

  // Latest settings, read at stop time so changes never go stale.
  const optionsRef = useRef(options)
  optionsRef.current = options

  const phaseRef = useRef<DictationPhase>("idle")
  const stopRequestedRef = useRef(false)
  const setPhase = useCallback((next: DictationPhase) => {
    phaseRef.current = next
    setPhaseState(next)
  }, [])

  const stop = useCallback(async () => {
    if (phaseRef.current === "starting") {
      // Key released while the mic was still starting; stop as soon as it is up.
      stopRequestedRef.current = true
      return
    }
    if (phaseRef.current !== "recording") return
    setPhase("processing")
    try {
      const samples = await stopRecording()
      if (!samples || samples.length === 0) {
        logEvent("stop: no audio captured")
        return
      }
      const { sttModel, dictionaryWords, onResult } = optionsRef.current
      if (!sttModel) return
      let rawText: string
      try {
        rawText = collapseRepetition(
          await transcribeInWorker(sttModel, samples, vocabularyFromDictionary(dictionaryWords))
        )
      } catch (err) {
        logEvent(`transcription failed: ${String(err)}`)
        setError(err instanceof Error ? err.message : "Transcription failed")
        return
      }
      if (!rawText) {
        logEvent("transcription: no speech detected")
        setNotice("No speech detected.")
        return
      }
      const editedText = applyDictionary(rawText, dictionaryWords)
      setLastText(editedText)
      onResult({ rawText, editedText })

      const result = await injectTextIntoActiveApp(editedText)
      if (!result.ok) setError(result.message ?? "Failed to type into active app")
      else if (result.message) setNotice(result.message)
    } finally {
      setPhase("idle")
    }
  }, [setPhase, stopRecording])

  const start = useCallback(async () => {
    if (phaseRef.current !== "idle") return
    stopRequestedRef.current = false
    setPhase("starting")
    setError(null)
    setNotice(null)
    const ok = await startRecording()
    if (!ok) {
      logEvent("start: microphone failed to start")
      setPhase("idle")
      return
    }
    setPhase("recording")
    if (stopRequestedRef.current) await stop()
  }, [setPhase, startRecording, stop])

  const toggle = useCallback(() => {
    if (phaseRef.current === "idle") return start()
    return stop()
  }, [start, stop])

  // Errors are shown in our window, which is usually behind the app being dictated into.
  const anyError = error ?? audioError
  useEffect(() => {
    if (anyError) void revealWindow()
  }, [anyError])

  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 4000)
    return () => clearTimeout(t)
  }, [notice])

  useEffect(() => {
    setTrayRecording(phase === "recording")
  }, [phase])

  // Safety net: if the key release is missed, don't keep the mic on forever.
  useEffect(() => {
    if (phase !== "recording") return
    const t = setTimeout(() => {
      logEvent("recording hit the 5 minute limit; stopping")
      void stop()
    }, MAX_RECORDING_MS)
    return () => clearTimeout(t)
  }, [phase, stop])

  // Preload the speech model so the first dictation is fast.
  useEffect(() => {
    if (!options.sttModel) return
    let cancelled = false
    preloadTauriInject()
    setModelStatus("loading")
    setModelError(null)
    preloadWorker(options.sttModel)
      .then(() => {
        if (!cancelled) setModelStatus("ready")
      })
      .catch((err) => {
        if (cancelled) return
        setModelStatus("error")
        setModelError(err instanceof Error ? err.message : String(err))
      })
    return () => {
      cancelled = true
    }
  }, [options.sttModel])

  // In-window hotkey: hold Ctrl+D to record, release to stop.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.key.toLowerCase() !== "d" || e.repeat) return
      const target = e.target as HTMLElement
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable) return
      e.preventDefault()
      start()
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (phaseRef.current !== "recording" && phaseRef.current !== "starting") return
      if (e.key.toLowerCase() === "d" || e.key === "Control") {
        e.preventDefault()
        stop()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    window.addEventListener("keyup", onKeyUp)
    return () => {
      window.removeEventListener("keydown", onKeyDown)
      window.removeEventListener("keyup", onKeyUp)
    }
  }, [start, stop])

  // Global hotkey (Rust emits start/stop on press/release) and tray toggle.
  useEffect(() => {
    let cancelled = false
    const unlisteners: (() => void)[] = []
    const subscribe = async (event: string, handler: () => void) => {
      const unlisten = await listen(event, handler)
      if (cancelled) unlisten()
      else unlisteners.push(unlisten)
    }
    Promise.all([
      subscribe("start_dictation", () => {
        logEvent(`start_dictation received (phase=${phaseRef.current})`)
        void start()
      }),
      subscribe("stop_dictation", () => void stop()),
      subscribe("toggle_dictation", () => void toggle()),
    ]).catch(() => {
      // Not running in Tauri
    })
    return () => {
      cancelled = true
      unlisteners.forEach((u) => u())
    }
  }, [start, stop, toggle])

  return {
    phase,
    audioLevels,
    duration,
    error: anyError,
    notice,
    lastText,
    modelStatus,
    modelError,
    toggle,
  }
}

export type Dictation = ReturnType<typeof useDictation>
