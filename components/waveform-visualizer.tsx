"use client"

import { useRef, useEffect, useCallback } from "react"
import { cn } from "@/lib/utils"

interface WaveformVisualizerProps {
  levels: number[]
  isRecording: boolean
  className?: string
}

export function WaveformVisualizer({
  levels,
  isRecording,
  className,
}: WaveformVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const animationRef = useRef<number | null>(null)
  const smoothLevelsRef = useRef<number[]>(Array(64).fill(0))

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext("2d")
    if (!ctx) return

    const dpr = window.devicePixelRatio || 1
    const rect = canvas.getBoundingClientRect()
    // Reallocating the canvas every frame is expensive; only do it when the size changes.
    const w = Math.round(rect.width * dpr)
    const h = Math.round(rect.height * dpr)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const width = rect.width
    const height = rect.height

    ctx.clearRect(0, 0, width, height)

    // Smooth the levels
    const smoothing = 0.15
    for (let i = 0; i < levels.length; i++) {
      smoothLevelsRef.current[i] =
        smoothLevelsRef.current[i] * (1 - smoothing) + levels[i] * smoothing
    }

    const smoothLevels = smoothLevelsRef.current

    drawBars(ctx, smoothLevels, width, height, isRecording)

    // Keep animating only while recording or while bars are still settling.
    const settling = smoothLevels.some((l) => l > 0.001)
    animationRef.current = isRecording || settling ? requestAnimationFrame(draw) : null
  }, [levels, isRecording])

  useEffect(() => {
    animationRef.current = requestAnimationFrame(draw)
    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current)
      }
    }
  }, [draw])

  return (
    <canvas
      ref={canvasRef}
      className={cn("h-full w-full", className)}
      aria-label={isRecording ? "Audio waveform - recording active" : "Audio waveform - idle"}
      role="img"
    />
  )
}

function drawBars(
  ctx: CanvasRenderingContext2D,
  levels: number[],
  width: number,
  height: number,
  isRecording: boolean
) {
  const barCount = Math.min(levels.length, 48)
  const gap = 2
  const barWidth = (width - gap * (barCount - 1)) / barCount
  const centerY = height / 2

  for (let i = 0; i < barCount; i++) {
    const level = isRecording ? levels[i] || 0 : 0
    const minBarHeight = 2
    const barHeight = Math.max(minBarHeight, level * height * 0.8)

    const x = i * (barWidth + gap)
    const y = centerY - barHeight / 2

    // Accent color (#C96442); louder bars are more opaque
    const intensity = Math.min(1, level * 2)
    const r = 201
    const g = 100
    const b = 66
    const alpha = isRecording ? 0.35 + intensity * 0.65 : 0.15

    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${alpha})`
    ctx.beginPath()
    const radius = Math.max(0, Math.min(barWidth / 2, barHeight / 2, 3))
    ctx.roundRect(x, y, barWidth, barHeight, radius)
    ctx.fill()

    // Glow effect for active bars
    if (isRecording && level > 0.3) {
      ctx.shadowColor = `rgba(${r}, ${g}, ${b}, 0.5)`
      ctx.shadowBlur = 8
      ctx.fill()
      ctx.shadowBlur = 0
    }
  }
}
