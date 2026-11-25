"use client"

/**
 * Runs transcription in a Web Worker so the main thread (UI) stays responsive.
 * Each request gets an id so concurrent preload/transcribe replies are never crossed.
 */

type Pending = { resolve: (value: string) => void; reject: (err: Error) => void }

let worker: Worker | null = null
let nextId = 1
const pending = new Map<number, Pending>()

function rejectAll(err: Error) {
  for (const p of pending.values()) p.reject(err)
  pending.clear()
}

function getWorker(): Worker {
  if (worker) return worker
  try {
    worker = new Worker("/transcription-worker.js", { type: "module" })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    throw new Error("Could not load transcription worker: " + msg)
  }
  worker.addEventListener("message", (e: MessageEvent) => {
    const { id, type, text, message } = e.data || {}
    if (id == null) {
      // Uncaught worker error without a request id: fail everything in flight.
      if (type === "error") rejectAll(new Error(message || "Transcription worker failed"))
      return
    }
    const p = pending.get(id)
    if (!p) return
    pending.delete(id)
    if (type === "error") p.reject(new Error(message || "Transcription failed"))
    else p.resolve(text != null ? String(text) : "")
  })
  worker.addEventListener("error", (ev: ErrorEvent) => {
    const detail = ev?.message || (ev?.filename ? `${ev.filename}:${ev.lineno ?? ""}` : "")
    rejectAll(
      new Error(detail ? `Transcription worker failed: ${detail}` : "Transcription worker failed. Check the console or try again.")
    )
  })
  return worker
}

function request(message: Record<string, unknown>, transfer: Transferable[] = []): Promise<string> {
  if (typeof window === "undefined") return Promise.resolve("")
  return new Promise((resolve, reject) => {
    let w: Worker
    try {
      w = getWorker()
    } catch (e) {
      reject(e instanceof Error ? e : new Error(String(e)))
      return
    }
    const id = nextId++
    pending.set(id, { resolve, reject })
    w.postMessage({ ...message, id }, transfer)
  })
}

/**
 * Load the Whisper model in the background so the first dictation doesn't wait.
 * Safe to call repeatedly; the worker shares one in-flight load per model.
 */
export async function preloadWorker(modelId: string): Promise<void> {
  await request({ type: "preload", modelId })
}

/** `vocabulary` (dictionary words) is passed to Whisper as a prompt to bias it toward those spellings. */
export function transcribeInWorker(modelId: string, audio: Float32Array, vocabulary: string[] = []): Promise<string> {
  return request({ type: "transcribe", modelId, audio, vocabulary }, [audio.buffer])
}
