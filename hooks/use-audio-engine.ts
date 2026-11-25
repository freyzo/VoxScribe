"use client"

import { useState, useRef, useCallback, useEffect } from "react"
import { isTauri } from "@/lib/tauri"

export interface AudioEngineState {
  audioLevels: number[]
  duration: number
  error: string | null
}

export interface AudioEngineActions {
  /** Resolves true once the mic is capturing, false if it could not start. */
  startRecording: () => Promise<boolean>
  /** Stops recording and returns 16 kHz mono samples (null if nothing was captured). */
  stopRecording: () => Promise<Float32Array | null>
}

/**
 * In the desktop app the microphone is recorded natively (src-tauri/src/recorder.rs), which keeps
 * working while the window is hidden. In a plain browser it falls back to Web Audio.
 */

export function useAudioEngine(): AudioEngineState & AudioEngineActions {
  const [audioLevels, setAudioLevels] = useState<number[]>(Array(64).fill(0))
  const [duration, setDuration] = useState(0)
  const [error, setError] = useState<string | null>(null)

  const mediaStreamRef = useRef<MediaStream | null>(null)
  const audioContextRef = useRef<AudioContext | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const processorRef = useRef<ScriptProcessorNode | null>(null)
  const audioChunksRef = useRef<Float32Array[]>([])
  const animationFrameRef = useRef<number | null>(null)
  const durationIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const startTimeRef = useRef<number>(0)
  const nativeRef = useRef(false)
  const unlistenLevelRef = useRef<(() => void) | null>(null)

  const startTimer = useCallback(() => {
    startTimeRef.current = Date.now()
    setDuration(0)
    durationIntervalRef.current = setInterval(() => {
      setDuration(Math.floor((Date.now() - startTimeRef.current) / 1000))
    }, 100)
  }, [])

  const updateLevels = useCallback(() => {
    if (!analyserRef.current) return

    const analyser = analyserRef.current
    const dataArray = new Uint8Array(analyser.frequencyBinCount)
    analyser.getByteFrequencyData(dataArray)

    // Extract frequency bands for waveform visualization
    const bands = 64
    const bandSize = Math.floor(dataArray.length / bands)
    const newLevels: number[] = []
    for (let i = 0; i < bands; i++) {
      let bandSum = 0
      for (let j = 0; j < bandSize; j++) {
        bandSum += dataArray[i * bandSize + j]
      }
      newLevels.push((bandSum / bandSize) / 255)
    }
    setAudioLevels(newLevels)

    animationFrameRef.current = requestAnimationFrame(updateLevels)
  }, [])

  const startRecording = useCallback(async (): Promise<boolean> => {
    setError(null)
    if (isTauri()) {
      try {
        const { invoke } = await import("@tauri-apps/api/core")
        const { listen } = await import("@tauri-apps/api/event")
        unlistenLevelRef.current = await listen<number>("audio_level", (e) => {
          const level = Math.min(1, e.payload * 6)
          setAudioLevels((prev) => [...prev.slice(1), level])
        })
        await invoke("start_recording")
        nativeRef.current = true
        startTimer()
        return true
      } catch (err) {
        unlistenLevelRef.current?.()
        unlistenLevelRef.current = null
        setError(String(err))
        return false
      }
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          sampleRate: 16000,
        },
      })

      mediaStreamRef.current = stream

      const audioContext = new AudioContext({ sampleRate: 16000 })
      audioContextRef.current = audioContext

      const source = audioContext.createMediaStreamSource(stream)
      const analyser = audioContext.createAnalyser()
      analyser.fftSize = 256
      analyser.smoothingTimeConstant = 0.8
      analyserRef.current = analyser

      // Use ScriptProcessor for raw audio data capture
      const processor = audioContext.createScriptProcessor(4096, 1, 1)
      processorRef.current = processor

      audioChunksRef.current = []

      processor.onaudioprocess = (event) => {
        const inputData = event.inputBuffer.getChannelData(0)
        audioChunksRef.current.push(new Float32Array(inputData))
      }

      source.connect(analyser)
      analyser.connect(processor)
      processor.connect(audioContext.destination)

      updateLevels()
      startTimer()
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to access microphone")
      return false
    }
  }, [updateLevels, startTimer])

  const stopRecording = useCallback(async (): Promise<Float32Array | null> => {
    // Stop animation frame
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current)
      animationFrameRef.current = null
    }

    // Stop duration timer
    if (durationIntervalRef.current) {
      clearInterval(durationIntervalRef.current)
      durationIntervalRef.current = null
    }

    // Stop media stream
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop())
      mediaStreamRef.current = null
    }

    // Disconnect nodes
    if (processorRef.current) {
      processorRef.current.disconnect()
      processorRef.current = null
    }

    // Close audio context
    if (audioContextRef.current) {
      audioContextRef.current.close()
      audioContextRef.current = null
    }

    analyserRef.current = null
    setAudioLevels(Array(64).fill(0))

    if (nativeRef.current) {
      nativeRef.current = false
      unlistenLevelRef.current?.()
      unlistenLevelRef.current = null
      try {
        const { invoke } = await import("@tauri-apps/api/core")
        const buffer = await invoke<ArrayBuffer>("stop_recording")
        const samples = new Float32Array(buffer)
        return samples.length > 0 ? samples : null
      } catch (err) {
        setError(String(err))
        return null
      }
    }

    if (audioChunksRef.current.length === 0) return null

    const totalLength = audioChunksRef.current.reduce(
      (acc, chunk) => acc + chunk.length,
      0
    )
    const result = new Float32Array(totalLength)
    let offset = 0
    for (const chunk of audioChunksRef.current) {
      result.set(chunk, offset)
      offset += chunk.length
    }
    audioChunksRef.current = []
    return result
  }, [])

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current)
      }
      if (durationIntervalRef.current) {
        clearInterval(durationIntervalRef.current)
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop())
      }
      if (audioContextRef.current) {
        audioContextRef.current.close()
      }
      unlistenLevelRef.current?.()
    }
  }, [])

  return {
    audioLevels,
    duration,
    error,
    startRecording,
    stopRecording,
  }
}
