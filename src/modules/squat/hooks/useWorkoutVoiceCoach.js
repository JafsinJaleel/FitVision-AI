import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { SQUAT_MOVEMENT_PHASE } from '../lib/squatMovementBridge.js'
import { createSpeechQueue, preloadCoachVoices } from '../lib/speechSynthesisCoach.js'

/**
 * Workout voice: form corrections jump the queue; movement cues stay secondary.
 */
export function useWorkoutVoiceCoach({ enabled, movementBridge, sessionRef }) {
  const queueRef = useRef(null)
  const enabledRef = useRef(enabled)
  const introSpokenRef = useRef(false)
  const restHalfSpokenRef = useRef(false)
  const restTenSpokenRef = useRef(false)
  const lastMovementPhaseRef = useRef('')
  const lastFormSpeechAtRef = useRef(0)
  /** @type {import('react').MutableRefObject<Map<string, number>>} */
  const issueSpeakAtRef = useRef(new Map())

  if (queueRef.current == null) {
    queueRef.current = createSpeechQueue({ rate: 0.92, pitch: 1.05 })
  }

  const resumeSynth = useCallback(() => {
    if (typeof window === 'undefined') {
      return
    }
    window.speechSynthesis?.resume()
  }, [])

  useEffect(() => {
    enabledRef.current = enabled
    if (!enabled) {
      introSpokenRef.current = false
      restHalfSpokenRef.current = false
      restTenSpokenRef.current = false
      queueRef.current?.reset()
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
        queueRef.current?.enqueue(
          'Workout started. Keep your full body in frame. Three practice squats first.',
          { category: 'system', issueId: 'intro_1', force: true },
        )
        queueRef.current?.enqueue(
          'Breathe in on the way down, breathe out on the way up. I will correct your posture as you move.',
          { category: 'system', issueId: 'intro_2', force: true },
        )
      }, 350)
    }

    return undefined
  }, [enabled, resumeSynth, sessionRef])

  const speak = useCallback(
    (text, { category = 'encouragement', issueId = null, minGapMs = 0, interrupt = false } = {}) => {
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
      if (category === 'correction') {
        lastFormSpeechAtRef.current = now
      }

      const isCorrection = category === 'correction'
      queueRef.current?.enqueue(text, {
        priority: isCorrection,
        category,
        issueId,
        force: isCorrection || interrupt,
      })
    },
    [resumeSynth],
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
      return isCamera ? 7000 : 4000
    }

    movementBridge.register({
      onMovementPhase: (phase) => {
        if (!enabledRef.current) {
          return
        }
        const session = sessionRef.current
        if (!session || session.paused || session.ended || session.workoutPhase === 'rest') {
          return
        }
        if (phase === lastMovementPhaseRef.current) {
          return
        }
        lastMovementPhaseRef.current = phase

        const recentFormCue = performance.now() - lastFormSpeechAtRef.current < 2800
        if (recentFormCue) {
          return
        }

        const say = (/** @type {Parameters<typeof speak>[0]} */ text, opts) => speakRef.current(text, opts)

        if (phase === SQUAT_MOVEMENT_PHASE.descending) {
          say('Breathe in.', { category: 'breathing', issueId: 'breath_in', minGapMs: 1200 })
        } else if (phase === SQUAT_MOVEMENT_PHASE.ascending) {
          say('Breathe out.', { category: 'breathing', issueId: 'breath_out', minGapMs: 1200 })
        }
      },
      onRepRegistered: () => {
        if (!enabledRef.current) {
          return
        }
        speakRef.current('Good rep.', { category: 'encouragement', issueId: 'rep_ok', minGapMs: 1200 })
      },
      onRepRejected: ({ message }) => {
        if (!enabledRef.current || !message) {
          return
        }
        speakRef.current(message, {
          category: 'correction',
          issueId: 'rep_rejected',
          interrupt: true,
        })
      },
      onFormCorrection: ({ issueId, message, priority }) => {
        if (!enabledRef.current || !message) {
          return
        }
        const isPraise = message.includes("that's better")
        const isCamera =
          typeof issueId === 'string' &&
          (issueId.startsWith('camera_') || issueId === 'camera_position')
        const gap = formCorrectionGap(issueId, isCamera)

        if (issueId && issueId !== lastIssueId && lastIssueId && !isPraise) {
          queueRef.current?.clearIssue(lastIssueId)
        }
        lastIssueId = issueId ?? message

        speakRef.current(message, {
          category: isPraise ? 'encouragement' : 'correction',
          issueId: issueId ?? 'form',
          minGapMs: isPraise ? 0 : gap,
          interrupt: Boolean(priority) && !isPraise,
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
  }, [movementBridge, sessionRef])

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

  return { speakWorkout: speak, resumeWorkoutVoice: resumeSynth }
}