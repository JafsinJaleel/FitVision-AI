import { useCallback, useEffect, useRef, useState } from 'react'
import { formatElapsedMmSs } from './useWorkoutTimer.js'

/**
 * Wall-clock rest countdown with pause support and visibility refresh.
 *
 * @param {{ active: boolean, durationMs: number, paused: boolean, onComplete?: () => void }} options
 */
export function useRestTimer({ active, durationMs, paused, onComplete }) {
  const [remainingMs, setRemainingMs] = useState(durationMs)
  const endAtRef = useRef(null)
  const pausedRemainingRef = useRef(durationMs)
  const completedRef = useRef(false)
  const onCompleteRef = useRef(onComplete)

  useEffect(() => {
    onCompleteRef.current = onComplete
  }, [onComplete])

  const readRemaining = useCallback(() => {
    if (endAtRef.current == null) {
      return pausedRemainingRef.current
    }
    return Math.max(0, endAtRef.current - performance.now())
  }, [])

  useEffect(() => {
    if (!active) {
      endAtRef.current = null
      completedRef.current = false
      pausedRemainingRef.current = durationMs
      return undefined
    }

    completedRef.current = false
    endAtRef.current = performance.now() + durationMs
    pausedRemainingRef.current = durationMs

    const refresh = () => {
      if (!active || completedRef.current) {
        return
      }
      if (paused) {
        if (endAtRef.current != null) {
          pausedRemainingRef.current = Math.max(0, endAtRef.current - performance.now())
          endAtRef.current = null
        }
        setRemainingMs(pausedRemainingRef.current)
        return
      }
      if (endAtRef.current == null) {
        endAtRef.current = performance.now() + pausedRemainingRef.current
      }
      const left = readRemaining()
      setRemainingMs(left)
      if (left <= 0 && !completedRef.current) {
        completedRef.current = true
        onCompleteRef.current?.()
      }
    }

    refresh()
    const id = window.setInterval(refresh, 250)
    const onVisibility = () => refresh()
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [active, durationMs, paused, readRemaining])

  return {
    remainingMs,
    remainingLabel: formatElapsedMmSs(remainingMs),
  }
}