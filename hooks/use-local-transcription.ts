"use client"

import { useState, useCallback, useRef } from "react"
// Lazy-load transformers only when loadModel/transcribeAudio is used (home uses worker, so main thread never loads this).

import { applyLightEdit, applyAggressiveRewrite, collapseRepetition, type EditMode, type Tone } from "@/lib/text-edit"
export type { EditMode, Tone } from "@/lib/text-edit"

interface SpeechRecognitionEvent {
  resultIndex: number
  results: SpeechRecognitionResultList
}

interface SpeechRecognitionErrorEvent {
  error: string
  message: string
}

interface SpeechRecognition extends EventTarget {
  continuous: boolean
  interimResults: boolean
  lang: string
  start(): void
  stop(): void
  abort(): void
  onresult: ((event: SpeechRecognitionEvent) => void) | null
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null
  onend: (() => void) | null
  onstart: (() => void) | null
}

declare global {
  interface Window {
    SpeechRecognition: new () => SpeechRecognition
    webkitSpeechRecognition: new () => SpeechRecognition
  }
}

export interface LocalTranscriptionState {
  rawText: string
  editedText: string
  isTranscribing: boolean
  isEditing: boolean
  interimText: string
  editMode: EditMode
  tone: Tone
  customPrompt: string
  isModelLoading: boolean
  modelError: string | null
}

export interface LocalTranscriptionActions {
  startTranscription: () => void
  stopTranscription: () => string
  transcribeAudio: (audio: Float32Array) => Promise<string>
  setEditMode: (mode: EditMode) => void
  setTone: (tone: Tone) => void
  setCustomPrompt: (prompt: string) => void
  processEdit: (text: string) => Promise<string>
  clearTranscript: () => void
  setRawText: (text: string) => void
  setEditedText: (text: string) => void
  loadModel: (modelId: string) => Promise<void>
}

const STT_MODEL_IDS: Record<string, string> = {
  "whisper-tiny": "Xenova/whisper-tiny.en",
  "whisper-base": "Xenova/whisper-base.en",
  "whisper-small": "Xenova/whisper-small.en",
  "whisper-medium": "Xenova/whisper-medium.en",
}

export function useLocalTranscription(modelId: string = "whisper-tiny"): LocalTranscriptionState & LocalTranscriptionActions {
  const [rawText, setRawText] = useState("")
  const [editedText, setEditedText] = useState("")
  const [isTranscribing, setIsTranscribing] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [interimText, setInterimText] = useState("")
  const [editMode, setEditMode] = useState<EditMode>("light")
  const [tone, setTone] = useState<Tone>("professional")
  const [customPrompt, setCustomPrompt] = useState("")
  const [isModelLoading, setIsModelLoading] = useState(false)
  const [modelError, setModelError] = useState<string | null>(null)

  const recognitionRef = useRef<SpeechRecognition | null>(null)
  const finalTranscriptRef = useRef("")
  const pipelineRef = useRef<((audio: Float32Array, opts: object) => Promise<unknown>) | null>(null)
  const currentModelIdRef = useRef<string>("")

  const loadModel = useCallback(async (modelId: string) => {
    const hfModelId = STT_MODEL_IDS[modelId] ?? STT_MODEL_IDS["whisper-tiny"]
    if (pipelineRef.current && currentModelIdRef.current === modelId) return

    setIsModelLoading(true)
    setModelError(null)

    try {
      const { pipeline } = await import("@huggingface/transformers")
      console.log(`Loading STT model: ${modelId} (${hfModelId})`)
      const pipe = await pipeline("automatic-speech-recognition", hfModelId, {
        progress_callback: (progress: unknown) => {
          const p = progress as { progress?: number }
          if (p?.progress != null) console.log("Model load progress:", Math.round(p.progress * 100), "%")
        },
      })
      pipelineRef.current = pipe as (audio: Float32Array, opts: object) => Promise<unknown>
      currentModelIdRef.current = modelId
      console.log("STT model loaded successfully")
    } catch (error) {
      console.error("Failed to load STT model:", error)
      setModelError(error instanceof Error ? error.message : "Failed to load model")
    } finally {
      setIsModelLoading(false)
    }
  }, [])

  const startTranscription = useCallback(() => {
    setModelError(null)
    setIsTranscribing(true)
    finalTranscriptRef.current = ""
    setInterimText("Listening...")
  }, [])

  const stopTranscription = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.stop()
      recognitionRef.current = null
    }
    setIsTranscribing(false)
    setInterimText("")
    return ""
  }, [])

  const transcribeAudio = useCallback(
    async (audio: Float32Array): Promise<string> => {
      if (!pipelineRef.current) {
        await loadModel(modelId)
        if (!pipelineRef.current) return ""
      }
      try {
        const result = await pipelineRef.current(audio, { chunk_length_s: 30, stride_length_s: 5 })
        const out = Array.isArray(result) ? result[0] : result
        let text = out?.text != null ? String(out.text).trim() : ""
        // Whisper returns [BLANK_AUDIO] for silent or undetectable speech — treat as empty
        if (text === "[BLANK_AUDIO]" || !text.replace(/\[\s*BLANK_AUDIO\s*\]/i, "").trim()) {
          setModelError("No speech detected. Try speaking again.")
          return ""
        }
        setModelError(null)
        return collapseRepetition(text)
      } catch (error) {
        console.error("Transcription error:", error)
        setModelError(error instanceof Error ? error.message : "Transcription failed")
        return ""
      }
    },
    [modelId, loadModel]
  )

  const processEdit = useCallback(
    async (text: string): Promise<string> => {
      if (!text.trim()) return text
      if (editMode === "raw") {
        setEditedText(text)
        return text
      }

      setIsEditing(true)

      // MVP: no artificial delay — keep latency low until text shows in other apps
      // await new Promise((resolve) => setTimeout(resolve, 300 + Math.random() * 400))

      let result: string
      if (editMode === "light") {
        result = applyLightEdit(text)
      } else {
        result = applyAggressiveRewrite(text, tone)
      }

      setEditedText(result)
      setIsEditing(false)
      return result
    },
    [editMode, tone]
  )

  const clearTranscript = useCallback(() => {
    setRawText("")
    setEditedText("")
    setInterimText("")
    finalTranscriptRef.current = ""
  }, [])

  return {
    rawText,
    editedText,
    isTranscribing,
    isEditing,
    interimText,
    editMode,
    tone,
    customPrompt,
    isModelLoading,
    modelError,
    startTranscription,
    stopTranscription,
    transcribeAudio,
    setEditMode,
    setTone,
    setCustomPrompt,
    processEdit,
    clearTranscript,
    setRawText,
    setEditedText,
    loadModel,
  }
}
