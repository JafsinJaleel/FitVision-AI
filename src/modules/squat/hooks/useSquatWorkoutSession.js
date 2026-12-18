import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  analyzeSquatFormForRep,
  FORM_COACHING_LINES,
  summarizePracticeAssessment,
} from '../lib/squatFormAnalyzer.js'
import {
  createSquatMovementEventBridge,
  SQUAT_MOVEMENT_PHASE,
} from '../lib/squatMovementBridge.js'
import { validateOfficialRep, validatePracticeRep } from '../lib/squatRepValidation.js'
import { DEFAULT_WORKOUT_PLAN } from '../lib/squatWorkoutConfig.js'
import { useRestTimer } from './useRestTimer.js'
import { useWorkoutTimer } from './useWorkoutTimer.js'

export const PRACTICE_REP_TARGET = DEFAULT_WORKOUT_PLAN.practiceReps

/**
 * @typedef {'practice'|'workout'|'rest'|'completed'} WorkoutPhaseMode
 */

export function useSquatWorkoutSession(planOverrides = {}) {
  const plan = useMemo(
    () => ({ ...DEFAULT_WORKOUT_PLAN, ...planOverrides }),
    [planOverrides],
  )

  const [workoutActive, setWorkoutActive] = useState(false)
  const [paused, setPaused] = useState(false)
  const [ended, setEnded] = useState(false)
  const [movementPhase, setMovementPhase] = useState(SQUAT_MOVEMENT_PHASE.idle)
  const [workoutPhase, setWorkoutPhase] = useState(/** @type {WorkoutPhaseMode} */ ('practice'))
  const [practiceReps, setPracticeReps] = useState(0)
  const [practiceComplete, setPracticeComplete] = useState(false)
  const [practiceAssessment, setPracticeAssessment] = useState(null)
  const [setRepsInSet, setSetRepsInSet] = useState(0)
  const [totalOfficialReps, setTotalOfficialReps] = useState(0)
  const [currentSet, setCurrentSet] = useState(1)
  const [calibrationMessage, setCalibrationMessage] = useState('')
  const [postureFeedback, setPostureFeedback] = useState('')
  const [lastRepVerdict, setLastRepVerdict] = useState(null)
  const [repEngineResetKey, setRepEngineResetKey] = useState(0)

  const practiceCountRef = useRef(0)
  const practiceReportsRef = useRef([])
  const setCompletionLatchRef = useRef(false)
  const lastActivityMsRef = useRef(0)
  const movementBridgeRef = useRef(null)
  const calibrationTimerRef = useRef(null)
  const runtimeRef = useRef({})

  if (movementBridgeRef.current === null) {
    movementBridgeRef.current = createSquatMovementEventBridge()
  }

  const emitPhase = useCallback((phase) => {
    setWorkoutPhase(phase)
    movementBridgeRef.current?.emitWorkoutPhaseChange(phase)
  }, [])

  const completeWorkout = useCallback(() => {
    emitPhase('completed')
    setWorkoutActive(false)
    setPaused(false)
    setEnded(true)
    setMovementPhase(SQUAT_MOVEMENT_PHASE.idle)
    setRepEngineResetKey((key) => key + 1)
  }, [emitPhase])

  const advanceAfterRest = useCallback(() => {
    setCompletionLatchRef.current = false
    if (currentSet >= plan.totalSets) {
      completeWorkout()
      return
    }
    setCurrentSet((set) => set + 1)
    setSetRepsInSet(0)
    emitPhase('workout')
    setRepEngineResetKey((key) => key + 1)
    lastActivityMsRef.current = performance.now()
  }, [completeWorkout, currentSet, emitPhase, plan.totalSets])

  const { remainingLabel: restRemainingLabel, remainingMs: restRemainingMs } = useRestTimer({
    active: workoutPhase === 'rest' && workoutActive && !ended,
    durationMs: plan.restDurationMs,
    paused,
    onComplete: advanceAfterRest,
  })

  useEffect(() => {
    const bridge = movementBridgeRef.current
    bridge.register({
      onMovementPhase: (phase) => {
        setMovementPhase(phase)
        if (phase !== SQUAT_MOVEMENT_PHASE.standing) {
          lastActivityMsRef.current = performance.now()
        }
      },
    })
  }, [])

  const finishSet = useCallback(() => {
    if (setCompletionLatchRef.current) {
      return
    }
    setCompletionLatchRef.current = true
    if (currentSet >= plan.totalSets) {
      emitPhase('rest')
      return
    }
    emitPhase('rest')
  }, [currentSet, emitPhase, plan.totalSets])

  useLayoutEffect(() => {
    runtimeRef.current = {
      workoutActive,
      ended,
      paused,
      workoutPhase,
      practiceComplete,
      practiceReps,
      practiceRepTarget: plan.practiceReps,
      setRepsInSet,
      totalOfficialReps,
      currentSet,
      plan,
      restRemainingMs,
      movementPhase,
      repsPerSet: plan.repsPerSet,
      lastActivityMsRef,
    }
  }, [
    currentSet,
    ended,
    movementPhase,
    paused,
    plan,
    practiceComplete,
    practiceReps,
    restRemainingMs,
    setRepsInSet,
    totalOfficialReps,
    workoutActive,
    workoutPhase,
  ])

  const speakFormTipFromRep = useCallback((form) => {
    const bridge = movementBridgeRef.current
    if (!bridge) {
      return
    }
    if (form.cameraRepositionNeeded && form.summary) {
      bridge.emitFormCorrection?.({
        issueId: 'camera_position',
        message: form.summary,
        priority: true,
      })
      return
    }
    const top = form.issues?.[0]
    if (!top) {
      if (!form.depthReached && form.trackingAdequate) {
        bridge.emitFormCorrection?.({
          issueId: 'depth_shallow',
          message: FORM_COACHING_LINES.depth_shallow,
          priority: true,
        })
      }
      return
    }
    const issueId = top.issueId ?? top.id
    const message =
      top.correctionText ?? top.correction ?? FORM_COACHING_LINES[issueId]
    if (message) {
      bridge.emitFormCorrection?.({
        issueId: issueId ?? 'form_tip',
        message,
        priority: true,
      })
    }
  }, [])

  const handleFsmRep = useCallback((snapshot) => {
      const runtime = runtimeRef.current
      if (!runtime.workoutActive || runtime.ended || runtime.paused) {
        return
      }
      if (runtime.workoutPhase === 'rest' || runtime.workoutPhase === 'completed') {
        return
      }

      const form = analyzeSquatFormForRep(snapshot)
      setPostureFeedback(form.summary)
      movementBridgeRef.current?.emitFormFeedback({ message: form.summary })

      const inPractice = runtime.workoutPhase === 'practice' || !runtime.practiceComplete

      if (inPractice) {
        if (practiceCountRef.current >= runtime.plan.practiceReps) {
          return
        }
        const validation = validatePracticeRep(form)
        if (!validation.accepted) {
          setLastRepVerdict({ type: 'rejected', message: validation.message })
          movementBridgeRef.current?.emitRepRejected({
            message: validation.message,
            code: validation.code,
          })
          speakFormTipFromRep(form)
          return
        }

        practiceCountRef.current += 1
        practiceReportsRef.current.push(form)
        setPracticeReps(practiceCountRef.current)
        setLastRepVerdict({ type: 'accepted', message: validation.message })
        lastActivityMsRef.current = performance.now()
        speakFormTipFromRep(form)

        if (practiceCountRef.current >= runtime.plan.practiceReps) {
          const assessment = summarizePracticeAssessment(practiceReportsRef.current)
          setPracticeAssessment(assessment)
          setPracticeComplete(true)
          setCalibrationMessage(assessment.narrative)
          emitPhase('workout')
          if (calibrationTimerRef.current != null) {
            window.clearTimeout(calibrationTimerRef.current)
          }
          calibrationTimerRef.current = window.setTimeout(() => {
            setCalibrationMessage('')
            calibrationTimerRef.current = null
          }, 5000)
        }
        return
      }

      if (runtime.setRepsInSet >= runtime.plan.repsPerSet || setCompletionLatchRef.current) {
        return
      }

      const validation = validateOfficialRep(form, { fsmDepthAchieved: true })
      if (!validation.accepted) {
        setLastRepVerdict({ type: 'rejected', message: validation.message })
        movementBridgeRef.current?.emitRepRejected({
          message: validation.message,
          code: validation.code,
        })
        speakFormTipFromRep(form)
        return
      }

      const nextSetCount = runtime.setRepsInSet + 1
      const nextTotal = runtime.totalOfficialReps + 1
      setSetRepsInSet(nextSetCount)
      setTotalOfficialReps(nextTotal)
      setLastRepVerdict({ type: 'accepted', message: validation.message })
      lastActivityMsRef.current = performance.now()
      movementBridgeRef.current?.emitRepRegistered({
        official: true,
        setReps: nextSetCount,
        totalReps: nextTotal,
      })

      if (nextSetCount >= runtime.plan.repsPerSet) {
        if (runtime.currentSet >= runtime.plan.totalSets) {
          completeWorkout()
        } else {
          finishSet()
        }
      }
    }, [completeWorkout, emitPhase, finishSet, speakFormTipFromRep])

  const { elapsedLabel, reset: resetTimer } = useWorkoutTimer({
    running: workoutActive && !ended,
    paused,
  })

  const beginWorkout = useCallback(() => {
    practiceCountRef.current = 0
    practiceReportsRef.current = []
    setPracticeReps(0)
    setPracticeComplete(false)
    setPracticeAssessment(null)
    setSetRepsInSet(0)
    setTotalOfficialReps(0)
    setCalibrationMessage('')
    setPostureFeedback('')
    setLastRepVerdict(null)
    setCurrentSet(1)
    setEnded(false)
    setPaused(false)
    setMovementPhase(SQUAT_MOVEMENT_PHASE.standing)
    setCompletionLatchRef.current = false
    lastActivityMsRef.current = performance.now()
    resetTimer()
    setWorkoutActive(true)
    emitPhase('practice')
    setRepEngineResetKey((key) => key + 1)
  }, [emitPhase, resetTimer])

  const pauseWorkout = useCallback(() => {
    setPaused(true)
  }, [])

  const resumeWorkout = useCallback(() => {
    setPaused(false)
    lastActivityMsRef.current = performance.now()
  }, [])

  const endWorkout = useCallback(() => {
    completeWorkout()
    if (calibrationTimerRef.current != null) {
      window.clearTimeout(calibrationTimerRef.current)
      calibrationTimerRef.current = null
    }
  }, [completeWorkout])

  const resetSession = useCallback(() => {
    setWorkoutActive(false)
    setPaused(false)
    setEnded(false)
    setMovementPhase(SQUAT_MOVEMENT_PHASE.idle)
    practiceCountRef.current = 0
    practiceReportsRef.current = []
    setPracticeReps(0)
    setPracticeComplete(false)
    setPracticeAssessment(null)
    setSetRepsInSet(0)
    setTotalOfficialReps(0)
    setCalibrationMessage('')
    setPostureFeedback('')
    setLastRepVerdict(null)
    setCurrentSet(1)
    setCompletionLatchRef.current = false
    emitPhase('practice')
    resetTimer()
    setRepEngineResetKey((key) => key + 1)
    if (calibrationTimerRef.current != null) {
      window.clearTimeout(calibrationTimerRef.current)
      calibrationTimerRef.current = null
    }
  }, [emitPhase, resetTimer])

  return {
    workoutActive,
    paused,
    ended,
    workoutPhase,
    movementPhase,
    practiceReps,
    practiceComplete,
    practiceRepTarget: plan.practiceReps,
    practiceAssessment,
    setRepsInSet,
    repsPerSet: plan.repsPerSet,
    totalOfficialReps,
    totalSets: plan.totalSets,
    officialReps: totalOfficialReps,
    calibrationMessage,
    postureFeedback,
    lastRepVerdict,
    currentSet,
    elapsedLabel,
    restRemainingLabel,
    restRemainingMs,
    repEngineResetKey,
    plan,
    lastActivityMsRef,
    handleFsmRep,
    getMovementBridge: () => movementBridgeRef.current,
    beginWorkout,
    pauseWorkout,
    resumeWorkout,
    endWorkout,
    resetSession,
  }
}