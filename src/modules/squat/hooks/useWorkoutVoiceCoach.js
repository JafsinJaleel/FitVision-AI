import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { SQUAT_MOVEMENT_PHASE } from '../lib/squatMovementBridge.js'
import { ACTIVITY_STATES } from '../exerciseValidation/config/activityVoiceConfig.js'
import {
  ISSUE_SPEECH_PRIORITY,
} from '../lib/squatFormCoachController.js'
import { createPhaseValidate, PHASE_BREATH_CUE } from '../lib/squatPhaseVoice.js'
import { preloadCoachVoices, SPEECH_PRIORITY } from '../lib/speechSynthesisCoach.js'

/**
 * Workout voice: form corrections jump the queue; movement cues stay secondary.
 */
/**
 * @param {object} params
 * @param {import('react').RefObject<ReturnType<typeof createSpeechQueue>|null>} params.speechQueueRef
 */
export function useWorkoutVoiceCoach({ enabled, movementBridge, sessionRef, speechQueueRef }) {
  const enabledRef = useRef(enabled)
  const lastPausedRef = useRef(false)
  const introSpokenRef = useRef(false)
  const restHalfSpokenRef = useRef(false)
  const restTenSpokenRef = useRef(false)
  const lastMovementPhaseRef = useRef('')
  const lastFormSpeechAtRef = useRef(0)
  /** @type {import('react').MutableRefObject<Map<string, number>>} */
  const issueSpeakAtRef = useRef(new Map())

  const queue = useCallback(() => speechQueueRef?.current ?? null, [speechQueueRef])

  const getMovementPhase = useCallback(
    () => sessionRef.current?.movementPhase ?? SQUAT_MOVEMENT_PHASE.idle,
    [sessionRef],
  )

  const resumeSynth = useCallback(() => {
    if (typeof window === 'undefined') {
      return
    }
    window.speechSynthesis?.resume()
  }, [])

  /**
   * @param {string} issueId
   * @param {boolean} isCamera
   */
  const issuePriorityLevel = (issueId, isCamera) => {
    if (isCamera) {
      return SPEECH_PRIORITY.tracking
    }
    const rank = ISSUE_SPEECH_PRIORITY[issueId] ?? 40
    return Math.min(
      SPEECH_PRIORITY.tracking - 2,
      SPEECH_PRIORITY.correction + Math.round(rank / 15),
    )
  }

  useEffect(() => {
    enabledRef.current = enabled
    if (!enabled) {
      introSpokenRef.current = false
      restHalfSpokenRef.current = false
      restTenSpokenRef.current = false
      queue()?.cancelOwner('workout')
      return undefined
    }
    resumeSynth()
    preloadCoachVoices().then(() => resumeSynth())

    const session = sessionRef.current
    if (session?.workoutPhase === 'practice' && !introSpokenRef.current) {
      introSpokenRef.current = true
      window.setTimeout(() => {
        if (!enabledRef.current) {
          return
        }
        resumeSynth()
        queue()?.enqueue(
          'Workout started. We will do three practice squats first.',
          { category: 'system', owner: 'workout', issueId: 'intro_1', force: true },
        )
        queue()?.enqueue(
          'I will give quick form cues while you move and fuller tips when you stand.',
          { category: 'system', owner: 'workout', issueId: 'intro_2', force: true },
        )
      }, 350)
    }

    return undefined
  }, [enabled, queue, resumeSynth, sessionRef])

  useEffect(() => {
    if (!enabled) {
      lastPausedRef.current = false
      return undefined
    }
    const id = window.setInterval(() => {
      const paused = sessionRef.current?.paused ?? false
      if (paused && !lastPausedRef.current) {
        queue()?.pausePlayback()
      } else if (!paused && lastPausedRef.current) {
        queue()?.resumePlayback()
      }
      lastPausedRef.current = paused
    }, 250)
    return () => window.clearInterval(id)
  }, [enabled, queue, sessionRef])

  const speak = useCallback(
    (
      text,
      {
        category = 'encouragement',
        issueId = null,
        minGapMs = 0,
        interrupt = false,
        priorityLevel = null,
        validate = null,
        validPhases = null,
        shortCue = false,
        delivery = null,
      } = {},
    ) => {
      if (!enabledRef.current || !text) {
        return
      }
      resumeSynth()
      const key = issueId ?? `${category}:${text.slice(0, 48)}`
      const now = performance.now()
      const lastAt = issueSpeakAtRef.current.get(key) ?? 0
      if (minGapMs > 0 && now - lastAt < minGapMs) {
        return
      }
      issueSpeakAtRef.current.set(key, now)
      if (category === 'correction' || category === 'tracking' || category === 'wrongExercise') {
        lastFormSpeechAtRef.current = now
      }

      const isCorrection = category === 'correction' || category === 'tracking'
      const phaseValidate =
        validate ?? createPhaseValidate(getMovementPhase, validPhases ?? undefined)

      queue()?.enqueue(text, {
        category,
        owner: 'workout',
        issueId,
        force: isCorrection || interrupt,
        interrupt: isCorrection || interrupt,
        priorityLevel: priorityLevel ?? undefined,
        validate: phaseValidate,
        validPhases: validPhases ?? undefined,
        shortCue,
        delivery:
          delivery ??
          (category === 'breathing'
            ? 'breathing'
            : shortCue
              ? 'cue'
              : 'instruction'),
      })
    },
    [getMovementPhase, queue, resumeSynth],
  )

  const speakRef = useRef(speak)
  useLayoutEffect(() => {
    speakRef.current = speak
  }, [speak])

  useEffect(() => {
    if (!movementBridge) {
      return undefined
    }

    let lastIssueId = ''
    let lastWorkoutPhase = ''

    const formCorrectionGap = (issueId, isCamera) => {
      if (!issueId || issueId !== lastIssueId) {
        return 0
      }
      return isCamera ? 6000 : 3200
    }

    movementBridge.register({
      onMovementPhase: (phase) => {
        queue()?.dropPhaseStale?.(phase)
        if (!enabledRef.current) {
          return
        }
        const session = sessionRef.current
        if (!session || session.paused || session.ended || session.workoutPhase === 'rest') {
          return
        }
        const activity = session.activityStateRef?.current
        if (
          activity === ACTIVITY_STATES.partial_activity ||
          activity === ACTIVITY_STATES.other_activity
        ) {
          return
        }
        if (phase === lastMovementPhaseRef.current) {
          return
        }
        lastMovementPhaseRef.current = phase

        const say = (/** @type {Parameters<typeof speak>[0]} */ text, opts) => speakRef.current(text, opts)
        const breathText = PHASE_BREATH_CUE[phase]
        if (!breathText) {
          return
        }

        if (phase === SQUAT_MOVEMENT_PHASE.descending) {
          say(breathText, {
            category: 'breathing',
            issueId: 'breath_in',
            minGapMs: 1100,
            delivery: 'breathing',
            validPhases: [SQUAT_MOVEMENT_PHASE.descending],
          })
        } else if (phase === SQUAT_MOVEMENT_PHASE.bottom) {
          say(breathText, {
            category: 'breathing',
            issueId: 'breath_hold',
            minGapMs: 1600,
            delivery: 'breathing',
            validPhases: [SQUAT_MOVEMENT_PHASE.bottom],
          })
        } else if (phase === SQUAT_MOVEMENT_PHASE.ascending) {
          say(breathText, {
            category: 'breathing',
            issueId: 'breath_out',
            minGapMs: 1100,
            delivery: 'breathing',
            validPhases: [SQUAT_MOVEMENT_PHASE.ascending],
          })
        }
      },
      onRepRegistered: (payload) => {
        if (!enabledRef.current || payload?.official !== true) {
          return
        }
        speakRef.current('Good work. Keep going.', {
          category: 'encouragement',
          issueId: 'rep_ok',
          minGapMs: 2000,
          delivery: 'cue',
          validPhases: [
            SQUAT_MOVEMENT_PHASE.ascending,
            SQUAT_MOVEMENT_PHASE.standing,
          ],
        })
      },
      onRepRejected: ({ message, code }) => {
        if (!enabledRef.current || !message) {
          return
        }
        const isExerciseValidation = code === 'exercise_validation'
        const isDepth = code === 'depth'
        const shortMessage = isDepth
          ? 'Go a little deeper.'
          : isExerciseValidation && message.length > 48
            ? 'That rep did not count. Focus on a full squat.'
            : message.length > 52
              ? `${message.slice(0, 50).trim()}…`
              : message
        speakRef.current(shortMessage, {
          category: 'correction',
          issueId: isExerciseValidation
            ? 'exercise_validation'
            : isDepth
              ? 'depth_shallow'
              : `rep_rejected_${code ?? 'generic'}`,
          interrupt: isExerciseValidation || isDepth,
          minGapMs: isExerciseValidation ? 4500 : 1800,
          delivery: 'cue',
          validPhases: [
            SQUAT_MOVEMENT_PHASE.standing,
            SQUAT_MOVEMENT_PHASE.ascending,
            SQUAT_MOVEMENT_PHASE.bottom,
          ],
        })
      },
      onFormCorrection: ({
        issueId,
        message,
        priority,
        validPhases = null,
        shortCue = false,
      }) => {
        if (!enabledRef.current || !message) {
          return
        }
        const isPraise =
          message.includes('better') || message.startsWith('Good.')
        const isCamera =
          typeof issueId === 'string' &&
          (issueId.startsWith('camera_') || issueId === 'camera_position')
        const gap =
          formCorrectionGap(issueId, isCamera) ||
          (isCamera ? 6000 : issueId === lastIssueId ? 6000 : 0)

        if (issueId && issueId !== lastIssueId && lastIssueId && !isPraise) {
          queue()?.clearIssue(lastIssueId)
        }
        lastIssueId = issueId ?? message

        speakRef.current(message, {
          category: isPraise ? 'encouragement' : isCamera ? 'tracking' : 'correction',
          issueId: issueId ?? 'form',
          minGapMs: isPraise ? 1800 : gap,
          interrupt: Boolean(priority) && !isPraise,
          priorityLevel: issuePriorityLevel(issueId ?? '', isCamera),
          validPhases: validPhases ?? undefined,
          shortCue: shortCue && !isCamera,
        })
      },
      onWorkoutPhaseChange: (phase) => {
        if (!enabledRef.current) {
          lastWorkoutPhase = phase
          return
        }
        const prev = lastWorkoutPhase
        lastWorkoutPhase = phase
        lastMovementPhaseRef.current = ''
        queue()?.dropPhaseStale?.(SQUAT_MOVEMENT_PHASE.standing)

        if (phase === 'workout' && prev === 'practice') {
          speakRef.current('Practice complete. Official set begins now.', {
            category: 'system',
            issueId: 'official_start',
          })
        }

        if (phase === 'rest') {
          restHalfSpokenRef.current = false
          restTenSpokenRef.current = false
          const session = sessionRef.current
          const mins = session?.plan?.restDurationMs
            ? Math.max(1, Math.round(session.plan.restDurationMs / 60_000))
            : 1
          speakRef.current(
            `Set complete. Rest for ${mins} minute${mins === 1 ? '' : 's'}, then we start the next set.`,
            { category: 'system', issueId: 'rest_start' },
          )
        }

        if (phase === 'workout' && prev === 'rest') {
          speakRef.current(
            'Rest is over. Face the camera and begin your next set when you are ready.',
            { category: 'system', issueId: 'rest_done' },
          )
        }
      },
    })

    return undefined
  }, [getMovementPhase, movementBridge, queue, sessionRef])

  useEffect(() => {
    if (!enabled) {
      return undefined
    }
    const id = window.setInterval(() => {
      const session = sessionRef.current
      if (!session || session.workoutPhase !== 'rest' || session.paused || session.ended) {
        return
      }
      const remaining = session.restRemainingMs ?? 0
      if (remaining > 0 && remaining <= 30_000 && !restHalfSpokenRef.current) {
        restHalfSpokenRef.current = true
        speakRef.current('Thirty seconds of rest remaining.', { category: 'system', issueId: 'rest_30' })
      }
      if (remaining > 0 && remaining <= 10_000 && !restTenSpokenRef.current) {
        restTenSpokenRef.current = true
        speakRef.current('Ten seconds. Get ready to squat again.', { category: 'system', issueId: 'rest_10' })
      }
    }, 1000)

    return () => window.clearInterval(id)
  }, [enabled, sessionRef])

  return { speakWorkout: speak, resumeWorkoutVoice: resumeSynth, speechQueueRef }
}