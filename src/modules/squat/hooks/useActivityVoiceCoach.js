import { useEffect, useRef } from 'react'
import { SQUAT_MOVEMENT_PHASE } from '../lib/squatMovementBridge.js'
import {
  ACTIVITY_STATES,
  ACTIVITY_MONITOR_CONFIG,
  ACTIVITY_VOICE_CONFIG,
} from '../exerciseValidation/config/activityVoiceConfig.js'
import { SPEECH_PRIORITY } from '../lib/speechSynthesisCoach.js'

/**
 * Idle rest reminders and wrong-exercise guidance from live activity state.
 */
export function useActivityVoiceCoach({
  enabled,
  sessionRef,
  speak,
  speechQueueRef,
}) {
  const lastReminderAtRef = useRef(0)
  const wrongExerciseIntroSpokenRef = useRef(false)
  const squatTechniqueSpokenRef = useRef(false)
  const lastActivityStateRef = useRef(ACTIVITY_STATES.idle)
  const wrongExerciseCooldownAtRef = useRef(0)
  const partialCooldownAtRef = useRef(0)
  const ambiguousCooldownAtRef = useRef(0)
  const idleSinceRef = useRef(0)
  const otherActivityStreakRef = useRef(0)

  useEffect(() => {
    if (!enabled) {
      wrongExerciseIntroSpokenRef.current = false
      squatTechniqueSpokenRef.current = false
      lastActivityStateRef.current = ACTIVITY_STATES.idle
      idleSinceRef.current = 0
      otherActivityStreakRef.current = 0
      return undefined
    }

    const cfg = ACTIVITY_VOICE_CONFIG
    const monCfg = ACTIVITY_MONITOR_CONFIG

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

      const activityState = session.activityStateRef?.current ?? ACTIVITY_STATES.idle
      const prev = lastActivityStateRef.current
      if (activityState !== prev) {
        if (
          activityState === ACTIVITY_STATES.squat_valid ||
          activityState === ACTIVITY_STATES.squat_incomplete
        ) {
          wrongExerciseIntroSpokenRef.current = false
          otherActivityStreakRef.current = 0
          speechQueueRef?.current?.dropStaleMessages?.((item) => {
            return !item.issueId?.startsWith('activity_')
          })
        }
        if (activityState !== ACTIVITY_STATES.other_activity) {
          otherActivityStreakRef.current = 0
        }
        const standingPhase =
          session.movementPhase === SQUAT_MOVEMENT_PHASE.standing
        const softRestState =
          activityState === ACTIVITY_STATES.ambiguous ||
          activityState === ACTIVITY_STATES.squat_valid
        if (activityState !== ACTIVITY_STATES.idle && !(standingPhase && softRestState)) {
          idleSinceRef.current = 0
        }
        lastActivityStateRef.current = activityState
      }

      const now = performance.now()
      const validateStillOther = () =>
        sessionRef.current?.activityStateRef?.current === ACTIVITY_STATES.other_activity
      const validateStillPartial = () =>
        sessionRef.current?.activityStateRef?.current === ACTIVITY_STATES.partial_activity
      const validateStillAmbiguous = () =>
        sessionRef.current?.activityStateRef?.current === ACTIVITY_STATES.ambiguous
      const validateStillIdle = () => {
        const s = sessionRef.current
        if (!s || s.movementPhase !== SQUAT_MOVEMENT_PHASE.standing) {
          return false
        }
        const state = s.activityStateRef?.current ?? ACTIVITY_STATES.idle
        return (
          state === ACTIVITY_STATES.idle ||
          state === ACTIVITY_STATES.ambiguous ||
          state === ACTIVITY_STATES.squat_valid
        )
      }

      if (activityState === ACTIVITY_STATES.partial_activity) {
        if (now - partialCooldownAtRef.current < monCfg.partialActivityVoiceCooldownMs) {
          return
        }
        partialCooldownAtRef.current = now
        speak(cfg.messages.wrongExerciseShort, {
          category: 'wrongExercise',
          issueId: 'activity_partial',
          minGapMs: monCfg.partialActivityVoiceCooldownMs,
          priorityLevel: SPEECH_PRIORITY.wrongExercise - 10,
          interrupt: true,
          validate: validateStillPartial,
        })
        return
      }

      if (activityState === ACTIVITY_STATES.ambiguous) {
        if (now - ambiguousCooldownAtRef.current < monCfg.ambiguousVoiceCooldownMs) {
          return
        }
        ambiguousCooldownAtRef.current = now
        speak(cfg.messages.ambiguousActivity, {
          category: 'system',
          issueId: 'activity_ambiguous',
          minGapMs: monCfg.ambiguousVoiceCooldownMs,
          priorityLevel: SPEECH_PRIORITY.system - 5,
          validate: validateStillAmbiguous,
        })
        return
      }

      if (activityState === ACTIVITY_STATES.other_activity) {
        otherActivityStreakRef.current += 1
        if (otherActivityStreakRef.current < monCfg.otherActivityVoiceConfirmTicks) {
          return
        }
        if (now - wrongExerciseCooldownAtRef.current < cfg.wrongExerciseCooldownMs) {
          return
        }
        wrongExerciseCooldownAtRef.current = now

        if (!wrongExerciseIntroSpokenRef.current) {
          wrongExerciseIntroSpokenRef.current = true
          speak(cfg.messages.wrongExerciseIntro, {
            category: 'wrongExercise',
            issueId: 'activity_wrong_intro',
            minGapMs: cfg.wrongExerciseCooldownMs,
            priorityLevel: SPEECH_PRIORITY.wrongExercise,
            interrupt: true,
            validate: validateStillOther,
          })
          if (!squatTechniqueSpokenRef.current) {
            squatTechniqueSpokenRef.current = true
            window.setTimeout(() => {
              if (!enabled || !validateStillOther()) {
                return
              }
              speak(cfg.messages.squatTechnique, {
                category: 'wrongExercise',
                issueId: 'activity_squat_technique',
                minGapMs: 1200,
                priorityLevel: SPEECH_PRIORITY.wrongExercise - 5,
                validate: validateStillOther,
              })
            }, 900)
          }
        } else {
          speak(cfg.messages.wrongExerciseShort, {
            category: 'wrongExercise',
            issueId: 'activity_wrong_short',
            minGapMs: cfg.wrongExerciseShortCooldownMs,
            priorityLevel: SPEECH_PRIORITY.wrongExercise,
            validate: validateStillOther,
          })
        }
        return
      }

      const standingBetweenReps =
        session.movementPhase === SQUAT_MOVEMENT_PHASE.standing
      const restEligibleState =
        activityState === ACTIVITY_STATES.idle ||
        activityState === ACTIVITY_STATES.ambiguous ||
        activityState === ACTIVITY_STATES.squat_valid

      if (!standingBetweenReps || !restEligibleState) {
        idleSinceRef.current = 0
        return
      }

      const lastActivityAt = session.lastActivityMsRef?.current ?? 0
      const inactiveMs = lastActivityAt > 0 ? now - lastActivityAt : 0
      if (idleSinceRef.current === 0) {
        idleSinceRef.current =
          activityState === ACTIVITY_STATES.idle
            ? now
            : lastActivityAt > 0
              ? lastActivityAt
              : now
      }
      const idleMs = Math.max(now - idleSinceRef.current, inactiveMs)
      const threshold = session.plan.inactivityReminderMs ?? 6000
      if (idleMs < threshold) {
        return
      }
      if (now - lastReminderAtRef.current < (session.plan.inactivityVoiceCooldownMs ?? 8000)) {
        return
      }

      lastReminderAtRef.current = now
      speak(cfg.messages.restIdle, {
        category: 'restReminder',
        issueId: 'inactivity',
        minGapMs: session.plan.inactivityVoiceCooldownMs ?? cfg.restReminderCooldownMs,
        priorityLevel: SPEECH_PRIORITY.restReminder,
        validate: validateStillIdle,
      })
    }, 800)

    return () => window.clearInterval(id)
  }, [enabled, sessionRef, speak, speechQueueRef])
}