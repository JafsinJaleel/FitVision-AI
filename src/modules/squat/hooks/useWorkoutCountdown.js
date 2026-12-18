import { useCallback, useEffect, useRef, useState } from 'react'
import {
  disposeCountdownAudio,
  playCountdownStart,
  playCountdownTick,
} from '../lib/countdownSounds.js'

const COUNTDOWN_SECONDS = 3
const TICK_MS = 1000
const HEALTH_POLL_MS = 100
const START_DISPLAY_MS = 700

/**
 * @typedef {3|2|1|'start'|null} CountdownDisplay
 */

/**
 * @param {object} options
 * @param {() => boolean} options.isHealthy Selected person visible with required landmarks.
 * @param {() => void} [options.onComplete] Fires after START is shown and start sound plays.
 * @param {() => void} [options.onCancel] Fires when tracking fails or countdown is stopped.
 */
export function useWorkoutCountdown({ isHealthy, onComplete, onCancel }) {
  const [active, setActive] = useState(false)
  /** @type {[CountdownDisplay, import('react').Dispatch<import('react').SetStateAction<CountdownDisplay>>]} */
  const [displayToken, setDisplayToken] = useState(null)

  const timeoutsRef = useRef([])
  const healthIntervalRef = useRef(null)
  const activeRef = useRef(false)
  const isHealthyRef = useRef(isHealthy)
  const onCompleteRef = useRef(onComplete)
  const onCancelRef = useRef(onCancel)

  useEffect(() => {
    isHealthyRef.current = isHealthy
  }, [isHealthy])

  useEffect(() => {
    onCompleteRef.current = onComplete
    onCancelRef.current = onCancel
  }, [onCancel, onComplete])

  const clearTimers = useCallback(() => {
    for (const id of timeoutsRef.current) {
      window.clearTimeout(id)
    }
    timeoutsRef.current = []
    if (healthIntervalRef.current != null) {
      window.clearInterval(healthIntervalRef.current)
      healthIntervalRef.current = null
    }
  }, [])

  const cancelCountdown = useCallback(() => {
    if (!activeRef.current) {
      return
    }
    activeRef.current = false
    clearTimers()
    setActive(false)
    setDisplayToken(null)
    onCancelRef.current?.()
  }, [clearTimers])

  const startCountdown = useCallback(() => {
    if (activeRef.current) {
      return
    }
    if (!isHealthyRef.current()) {
      return
    }

    clearTimers()
    activeRef.current = true
    setActive(true)
    setDisplayToken(COUNTDOWN_SECONDS)
    playCountdownTick()

    healthIntervalRef.current = window.setInterval(() => {
      if (!activeRef.current) {
        return
      }
      if (!isHealthyRef.current()) {
        cancelCountdown()
      }
    }, HEALTH_POLL_MS)

    const scheduleStep = (nextDisplay, delayMs) => {
      const id = window.setTimeout(() => {
        if (!activeRef.current) {
          return
        }
        if (!isHealthyRef.current()) {
          cancelCountdown()
          return
        }

        if (typeof nextDisplay === 'number' && nextDisplay >= 1) {
          setDisplayToken(/** @type {3|2|1} */ (nextDisplay))
          playCountdownTick()
          scheduleStep(nextDisplay - 1, TICK_MS)
          return
        }

        setDisplayToken('start')
        playCountdownStart()

        const completeId = window.setTimeout(() => {
          if (!activeRef.current) {
            return
          }
          activeRef.current = false
          clearTimers()
          setActive(false)
          setDisplayToken(null)
          onCompleteRef.current?.()
        }, START_DISPLAY_MS)
        timeoutsRef.current.push(completeId)
      }, delayMs)
      timeoutsRef.current.push(id)
    }

    scheduleStep(COUNTDOWN_SECONDS - 1, TICK_MS)
  }, [cancelCountdown, clearTimers])

  useEffect(() => {
    return () => {
      clearTimers()
      activeRef.current = false
      disposeCountdownAudio()
    }
  }, [clearTimers])

  return {
    active,
    displayToken,
    startCountdown,
    cancelCountdown,
  }
}