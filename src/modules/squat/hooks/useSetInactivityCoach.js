import { useEffect, useRef } from 'react'
import { SQUAT_MOVEMENT_PHASE } from '../lib/squatMovementBridge.js'

/**
 * Prompt user to continue when standing idle too long between reps.
 */
export function useSetInactivityCoach({ enabled, sessionRef, speak }) {
  const lastReminderAtRef = useRef(0)

  useEffect(() => {
    if (!enabled) {
      return undefined
    }

    const id = window.setInterval(() => {
      const session = sessionRef.current
      if (!session?.workoutActive || session.paused || session.ended) {
        return
      }
      if (session.workoutPhase === 'rest' || session.workoutPhase === 'completed') {
        return
      }
      if (session.workoutPhase === 'workout' && session.setRepsInSet >= session.repsPerSet) {
        return
      }
      const practiceTarget = session.practiceRepTarget ?? session.plan?.practiceReps ?? 3
      if (session.workoutPhase === 'practice' && session.practiceReps >= practiceTarget) {
        return
      }
      if (session.movementPhase !== SQUAT_MOVEMENT_PHASE.standing) {
        return
      }
      const idleMs = performance.now() - session.lastActivityMsRef.current
      if (idleMs < session.plan.inactivityReminderMs) {
        return
      }
      if (performance.now() - lastReminderAtRef.current < session.plan.inactivityVoiceCooldownMs) {
        return
      }

      lastReminderAtRef.current = performance.now()
      speak('You have been resting for a few seconds. Please continue your workout.', {
        category: 'system',
        issueId: 'inactivity',
        minGapMs: session.plan.inactivityVoiceCooldownMs,
      })
    }, 800)

    return () => window.clearInterval(id)
  }, [enabled, sessionRef, speak])
}