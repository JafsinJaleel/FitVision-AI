import { useCallback, useEffect, useRef, useState } from 'react'

/** @param {number} totalMs */
export function formatElapsedMmSs(totalMs) {
  const safe = Math.max(0, Math.floor(totalMs))
  const totalSec = Math.floor(safe / 1000)
  const minutes = Math.floor(totalSec / 60)
  const seconds = totalSec % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

/**
 * Elapsed timer that starts when `running` becomes true, pauses when `paused` is true,
 * and resets via `reset()`.
 *
 * @param {{ running: boolean, paused: boolean }} options
 */
export function useWorkoutTimer({ running, paused }) {
  const [elapsedMs, setElapsedMs] = useState(0)
  const accumulatedMsRef = useRef(0)
  const segmentStartRef = useRef(null)

  const reset = useCallback(() => {
    accumulatedMsRef.current = 0
    segmentStartRef.current = null
    setElapsedMs(0)
  }, [])

  useEffect(() => {
    if (!running) {
      segmentStartRef.current = null
      return undefined
    }

    if (paused) {
      if (segmentStartRef.current != null) {
        accumulatedMsRef.current += performance.now() - segmentStartRef.current
        segmentStartRef.current = null
      }
      return undefined
    }

    if (segmentStartRef.current == null) {
      segmentStartRef.current = performance.now()
    }

    const tick = () => {
      const segmentStart = segmentStartRef.current
      if (segmentStart == null) {
        return
      }
      setElapsedMs(accumulatedMsRef.current + (performance.now() - segmentStart))
    }

    tick()
    const id = window.setInterval(tick, 200)
    return () => window.clearInterval(id)
  }, [paused, running])

  return {
    elapsedMs,
    elapsedLabel: formatElapsedMmSs(elapsedMs),
    reset,
  }
}