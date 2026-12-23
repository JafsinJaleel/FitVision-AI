import { useEffect, useRef } from 'react'
import { createSquatRepCounter, REP_REJECTION_CODES } from '../lib/squatRepCounter.js'
import { evaluateWorkoutRepTracking } from '../lib/squatWorkoutTracking.js'
import { analyzeSquatFormFrame, createFormIssueTracker } from '../lib/squatFormAnalyzer.js'
import { DEFAULT_SQUAT_FORM_THRESHOLDS } from '../lib/squatFormConfig.js'
import { createFormMetricsStore } from '../lib/formMetricsStore.js'
import { createFormCoachController } from '../lib/squatFormCoachController.js'
import { assessSquatCameraView, checkLabel } from '../lib/squatCameraView.js'

function mergeCameraViewAssessment(raw, smoothed) {
  if (!raw) {
    return raw
  }
  if (smoothed.confidence < 0.2) {
    return raw
  }
  return {
    ...raw,
    view: smoothed.view,
    confidence: Math.max(smoothed.confidence, raw.confidence * 0.85),
  }
}
import {
  computeSquatMovementSignals,
  createMovementBaselineStore,
  movementSignalsToCounterAngles,
} from '../lib/squatMovementSignals.js'
import { createSquatViewSmoother } from '../lib/squatViewSmoother.js'
import { createFormOverlayDisplayStore } from '../lib/formOverlayDisplay.js'
import {
  classifySquatRepCycle,
  createRepCycleBuffer,
  createValidationFeedbackPolicy,
  validationRepRejectPayload,
  createActivityStateMonitor,
  ACTIVITY_STATES,
} from '../exerciseValidation/index.js'
import { shouldCountRepWithFsmDepth } from '../exerciseValidation/lib/squatRepFsmSync.js'
import { computeBodyMotionFeatures } from '../exerciseValidation/lib/activityKinematics.js'

const REP_REJECT_MESSAGES = {
  [REP_REJECTION_CODES.insufficient_depth]: 'Try to reach a bit more depth before coming back up.',
  [REP_REJECTION_CODES.movement_incomplete]: 'Finish the full squat before standing.',
  [REP_REJECTION_CODES.tracking_interrupted]: 'Tracking was lost — hold steady in frame.',
  [REP_REJECTION_CODES.duration_invalid]: 'Move at a steady, controlled pace.',
  [REP_REJECTION_CODES.duplicate_suppressed]: '',
  [REP_REJECTION_CODES.landmarks_unreliable]: '',
}

/**
 * @param {object} params
 * @param {import('react').RefObject<{ current: import('../lib/squatLandmarks.js').SquatLandmarkSnapshot|null }|null>} params.snapshotRef
 * @param {boolean} params.active
 * @param {number} params.resetKey
 * @param {{ emitMovementPhase: Function, emitRepRejected?: Function, emitFormCorrection?: Function }|null|undefined} params.movementBridge
 * @param {import('react').RefObject<((snapshot: import('../lib/squatLandmarks.js').SquatLandmarkSnapshot) => void)|null>} params.onRepRef
 * @param {import('react').MutableRefObject<{ issueIndices: Set<number>, formOk: boolean, diagnostics: object|null, viewLabel?: string, viewConfidence?: number, availableChecks?: string[] }|null>} [params.formOverlayRef]
 * @param {import('react').MutableRefObject<object|null>} [params.repDiagnosticsRef]
 * @param {import('react').MutableRefObject<{ current: Record<string, unknown> }|null>} [params.sessionRef]
 * @param {import('react').MutableRefObject<boolean>} [params.workoutTrackingHealthyRef]
 * @param {import('react').MutableRefObject<Record<string, unknown>|null>} [params.analyzerDiagnosticRef]
 */
export function useSquatRepAnalyzer({
  snapshotRef,
  active,
  resetKey,
  movementBridge,
  onRepRef,
  formOverlayRef,
  repDiagnosticsRef,
  sessionRef,
  workoutTrackingHealthyRef,
  analyzerDiagnosticRef,
}) {
  const counterRef = useRef(null)
  const rafRef = useRef(0)
  const identityResetLatchRef = useRef(false)
  const movementBridgeRef = useRef(movementBridge)
  const formTrackerRef = useRef(null)
  const metricsRef = useRef(null)
  const coachRef = useRef(null)
  const baselineRef = useRef(null)
  const viewSmootherRef = useRef(null)
  const lastFlexionRef = useRef(null)
  const lastFlexionTsRef = useRef(null)
  const overlayDisplayRef = useRef(null)
  const repCycleBufferRef = useRef(null)
  const validationFeedbackPolicyRef = useRef(null)
  const lastClassificationRef = useRef(null)
  const lastClassificationTsRef = useRef(0)
  const activityMonitorRef = useRef(null)
  const prevMotionRef = useRef(null)
  const prevSnapshotRef = useRef(null)
  const movementPhaseSinceRef = useRef(0)
  const lastCoachPhaseRef = useRef('standing')

  useEffect(() => {
    movementBridgeRef.current = movementBridge
  }, [movementBridge])

  if (counterRef.current == null) {
    counterRef.current = createSquatRepCounter()
  }
  if (formTrackerRef.current == null) {
    formTrackerRef.current = createFormIssueTracker()
  }
  if (metricsRef.current == null) {
    metricsRef.current = createFormMetricsStore()
  }
  if (coachRef.current == null) {
    coachRef.current = createFormCoachController()
  }
  if (baselineRef.current == null) {
    baselineRef.current = createMovementBaselineStore()
  }
  if (viewSmootherRef.current == null) {
    viewSmootherRef.current = createSquatViewSmoother()
  }
  if (overlayDisplayRef.current == null) {
    overlayDisplayRef.current = createFormOverlayDisplayStore()
  }
  if (repCycleBufferRef.current == null) {
    repCycleBufferRef.current = createRepCycleBuffer()
  }
  if (validationFeedbackPolicyRef.current == null) {
    validationFeedbackPolicyRef.current = createValidationFeedbackPolicy()
  }
  if (activityMonitorRef.current == null) {
    activityMonitorRef.current = createActivityStateMonitor()
  }

  useEffect(() => {
    counterRef.current?.reset()
    formTrackerRef.current?.reset()
    metricsRef.current?.reset()
    coachRef.current?.reset()
    baselineRef.current?.reset()
    viewSmootherRef.current?.reset()
    overlayDisplayRef.current?.reset()
    repCycleBufferRef.current?.reset()
    validationFeedbackPolicyRef.current?.reset()
    lastClassificationRef.current = null
    lastClassificationTsRef.current = 0
    activityMonitorRef.current?.reset()
    prevMotionRef.current = null
    prevSnapshotRef.current = null
    movementPhaseSinceRef.current = 0
    lastCoachPhaseRef.current = 'standing'
    identityResetLatchRef.current = false
    lastFlexionRef.current = null
    lastFlexionTsRef.current = null
    if (formOverlayRef) {
      formOverlayRef.current = {
        issueIndices: new Set(),
        formOk: true,
        diagnostics: null,
        viewLabel: '',
        viewConfidence: 0,
        availableChecks: [],
      }
    }
    if (repDiagnosticsRef) {
      repDiagnosticsRef.current = null
    }
    if (workoutTrackingHealthyRef) {
      workoutTrackingHealthyRef.current = false
    }
  }, [resetKey, formOverlayRef, repDiagnosticsRef, workoutTrackingHealthyRef])

  useEffect(() => {
    if (!active) {
      return undefined
    }

    const tick = () => {
      const liveRef = snapshotRef.current
      const snapshot = liveRef?.current ?? null
      const timestampMs =
        typeof snapshot?.timestampMs === 'number' ? snapshot.timestampMs : performance.now()

      if (snapshot?.selection?.message === 'selection_switched') {
        if (!identityResetLatchRef.current) {
          identityResetLatchRef.current = true
          counterRef.current?.reset()
          counterRef.current?.resetMovementBaseline()
          formTrackerRef.current?.reset()
          metricsRef.current?.reset()
          coachRef.current?.reset()
          baselineRef.current?.reset()
          viewSmootherRef.current?.reset()
          overlayDisplayRef.current?.reset()
          repCycleBufferRef.current?.reset()
          validationFeedbackPolicyRef.current?.reset()
          lastClassificationRef.current = null
          lastClassificationTsRef.current = 0
          activityMonitorRef.current?.reset()
          prevMotionRef.current = null
          prevSnapshotRef.current = null
        }
      } else if (identityResetLatchRef.current) {
        identityResetLatchRef.current = false
      }

      const session = sessionRef?.current
      const coachingAllowed =
        session?.workoutActive &&
        !session?.paused &&
        !session?.ended &&
        session?.workoutPhase !== 'rest' &&
        session?.workoutPhase !== 'completed'

      const { trackingReliable, angles: rawAngles } = evaluateWorkoutRepTracking(snapshot)

      const phase = counterRef.current.getPhase()

      if (snapshot?.poseLandmarks?.length) {
        viewSmootherRef.current.update(assessSquatCameraView(snapshot.poseLandmarks))
      }
      const smoothedView = viewSmootherRef.current.get()

      if (baselineRef.current.maybeRecalibrateView(smoothedView.view, phase)) {
        counterRef.current.resetMovementBaseline()
        baselineRef.current.reset()
      }

      const movementSignals = computeSquatMovementSignals(snapshot, smoothedView)

      if (phase === 'standing' && movementSignals.trackingReliable) {
        baselineRef.current.captureStanding(movementSignals)
      } else if (movementSignals.trackingReliable && !baselineRef.current.hasBaseline()) {
        baselineRef.current.seedFromSnapshot(movementSignals)
      }

      const adjustedSignals = baselineRef.current.applyBaseline(movementSignals, rawAngles)
      const counterAngles = movementSignalsToCounterAngles(adjustedSignals, rawAngles)
      const fsmReliable = trackingReliable && counterAngles.reliable.flexionKnee

      const lm = snapshot?.landmarks
      const hipMidY =
        lm?.leftHip?.y != null && lm?.rightHip?.y != null
          ? (lm.leftHip.y + lm.rightHip.y) / 2
          : null
      const flexion = counterAngles.flexionKneeAngle ?? rawAngles.flexionKneeAngle
      let motionScore = 0
      const prevMotion = prevMotionRef.current
      if (prevMotion && hipMidY != null && flexion != null) {
        const dy = Math.abs(hipMidY - prevMotion.hipMidY)
        const dk = Math.abs(flexion - prevMotion.flexion) / 180
        motionScore = dy * 1.6 + dk * 0.35
      }
      if (hipMidY != null && flexion != null) {
        prevMotionRef.current = { hipMidY, flexion }
      }

      const bodyMotion = computeBodyMotionFeatures(snapshot, prevSnapshotRef.current)
      if (snapshot) {
        prevSnapshotRef.current = snapshot
      }

      activityMonitorRef.current.push({
        timestampMs,
        trackingReliable,
        movementPhase: phase,
        flexionKneeAngle: flexion ?? null,
        leftKneeAngle: rawAngles.leftKneeAngle ?? null,
        rightKneeAngle: rawAngles.rightKneeAngle ?? null,
        hipMidY,
        motionScore,
        viewConfidence: smoothedView.confidence,
        view: smoothedView.view,
        upperBodyMotion: bodyMotion.upperBodyMotion,
        lowerBodyMotion: bodyMotion.lowerBodyMotion,
        torsoMotion: bodyMotion.torsoMotion,
        wristY: bodyMotion.wristY,
      })
      const activityState = activityMonitorRef.current.getState()
      if (sessionRef?.current?.activityStateRef) {
        sessionRef.current.activityStateRef.current = activityState
      }
      if (
        sessionRef?.current?.lastActivityMsRef &&
        activityState !== ACTIVITY_STATES.idle &&
        activityState !== ACTIVITY_STATES.tracking_lost
      ) {
        sessionRef.current.lastActivityMsRef.current = timestampMs
      }

      let descentSpeedDegPerSec = null
      if (
        counterAngles.flexionKneeAngle != null &&
        lastFlexionRef.current != null &&
        lastFlexionTsRef.current != null
      ) {
        const dt = timestampMs - lastFlexionTsRef.current
        if (dt > 8 && dt < 200) {
          const delta = lastFlexionRef.current - counterAngles.flexionKneeAngle
          descentSpeedDegPerSec = (delta / dt) * 1000
        }
      }
      if (counterAngles.flexionKneeAngle != null) {
        lastFlexionRef.current = counterAngles.flexionKneeAngle
        lastFlexionTsRef.current = timestampMs
      }

      const rawCameraView = snapshot?.poseLandmarks?.length
        ? assessSquatCameraView(snapshot.poseLandmarks)
        : null
      const formFrameActive = analyzeSquatFormFrame(snapshot, {
        movementPhase: phase,
        descentSpeedDegPerSec,
        metrics: metricsRef.current,
        cameraView: mergeCameraViewAssessment(rawCameraView, smoothedView),
      })

      if (!trackingReliable) {
        const overlayStable = overlayDisplayRef.current.update(null, timestampMs)
        if (formOverlayRef) {
          formOverlayRef.current = {
            issueIndices: overlayStable.issueIndices,
            formOk: !overlayStable.hasActiveIssue,
            diagnostics: counterRef.current.getLastDiagnostics(),
            viewLabel: formFrameActive.cameraView?.label ?? '',
            viewConfidence: smoothedView.confidence,
            availableChecks: [],
          }
        }
        if (workoutTrackingHealthyRef) {
          workoutTrackingHealthyRef.current = false
        }
      } else {
        if (workoutTrackingHealthyRef) {
          workoutTrackingHealthyRef.current = true
        }
        formTrackerRef.current.update(formFrameActive.issues, timestampMs)
        const confirmed = formTrackerRef.current.getConfirmedIssues(timestampMs)
        const displayIssue = coachRef.current.pickDisplayIssue(confirmed, phase)
        const overlayStable = overlayDisplayRef.current.update(displayIssue, timestampMs)
        const improving = formTrackerRef.current.isIssueImproving(timestampMs)

        const diag = counterRef.current.getLastDiagnostics()
        if (repDiagnosticsRef) {
          repDiagnosticsRef.current = {
            ...diag,
            view: smoothedView.view,
            strategy: adjustedSignals.strategy,
          }
        }
        if (formOverlayRef) {
          formOverlayRef.current = {
            issueIndices: overlayStable.issueIndices,
            formOk: !overlayStable.hasActiveIssue,
            diagnostics: diag,
            viewLabel: formFrameActive.cameraView?.label ?? '',
            viewConfidence: smoothedView.confidence,
            availableChecks: (formFrameActive.cameraView?.availableChecks ?? []).map(checkLabel),
          }
        }

        if (phase !== lastCoachPhaseRef.current) {
          movementPhaseSinceRef.current = timestampMs
          lastCoachPhaseRef.current = phase
        }
        const phaseAgeMs = timestampMs - movementPhaseSinceRef.current
        const squatMovementPhase =
          phase === 'descending' || phase === 'bottom' || phase === 'ascending'
        const squatLikeActivity =
          activityState === ACTIVITY_STATES.squat_valid ||
          activityState === ACTIVITY_STATES.squat_incomplete ||
          squatMovementPhase
        const allowSquatFormVoice =
          squatLikeActivity &&
          activityState !== ACTIVITY_STATES.partial_activity &&
          activityState !== ACTIVITY_STATES.other_activity &&
          activityState !== ACTIVITY_STATES.tracking_lost &&
          (phase === 'standing' || phaseAgeMs >= (DEFAULT_SQUAT_FORM_THRESHOLDS.coachRepPhaseDwellMs ?? 280))

        if (coachingAllowed && allowSquatFormVoice) {
          const lastClass = lastClassificationRef.current
          const classAgeMs = timestampMs - lastClassificationTsRef.current
          const blockUnlikely =
            lastClass?.label === 'squat_unlikely' && classAgeMs < 10_000
          const allowPosturePraise =
            !blockUnlikely &&
            (phase !== 'standing' ||
              (lastClass?.label === 'squat_valid' && classAgeMs < 8000))

          const speech = coachRef.current.tick({
            timestampMs,
            trackingAdequate: formFrameActive.trackingAdequate,
            coachingAllowed: true,
            confirmedIssues: confirmed,
            issueImproving: improving,
            movementPhase: phase,
            allowPosturePraise,
          })
          if (speech && speech.type !== 'silence' && speech.message) {
            movementBridgeRef.current?.emitFormCorrection?.({
              issueId: speech.issueId ?? speech.type,
              message: speech.message,
              priority: speech.priority ?? speech.type === 'correction',
              validPhases: speech.validPhases ?? null,
              shortCue: speech.shortCue === true,
              movementPhase: phase,
            })
          }
        }
      }

      const { events } = counterRef.current.update(counterAngles, timestampMs, fsmReliable)
      const phaseAfterFsm = counterRef.current.getPhase()

      const cycleBuffer = repCycleBufferRef.current
      const bridge = movementBridgeRef.current
      for (const event of events) {
        if (event.type === 'phase') {
          if (event.phase === 'descending' && !cycleBuffer?.isActive()) {
            cycleBuffer?.beginCycle(timestampMs, event.phase)
          }
          bridge?.emitMovementPhase(event.phase)
        } else if (event.type === 'rep' && snapshot) {
          const diag = counterRef.current.getLastDiagnostics()
          const depthFlags = counterRef.current.getDepthFlags()
          const classification = classifySquatRepCycle(
            cycleBuffer.getEvidence(diag, depthFlags),
          )
          const allowRepCount = shouldCountRepWithFsmDepth(classification, depthFlags)
          cycleBuffer.endCycle()
          lastClassificationRef.current = classification
          lastClassificationTsRef.current = timestampMs

          if (allowRepCount) {
            bridge?.emitValidatedSquatRep?.({
              snapshot,
              classification: {
                ...classification,
                allowRepCount: true,
                depthFlags,
              },
            })
          } else {
            const policy = validationFeedbackPolicyRef.current
            if (policy?.shouldEmit(classification, timestampMs)) {
              bridge?.emitRepRejected?.(validationRepRejectPayload(classification))
            }
          }
        } else if (event.type === 'rep_attempt' && !event.accepted && event.code) {
          const msg = REP_REJECT_MESSAGES[event.code]
          if (msg) {
            bridge?.emitRepRejected?.({
              message: msg,
              code: event.code,
              detail: event.detail,
            })
          }
        }
      }

      if (
        cycleBuffer?.isActive() &&
        trackingReliable &&
        snapshot?.poseLandmarks?.length
      ) {
        cycleBuffer.push({
          timestampMs,
          phase: phaseAfterFsm,
          snapshot,
          rawAngles,
          movementSignals: adjustedSignals,
          viewState: {
            view: smoothedView.view,
            confidence: smoothedView.confidence,
            strategy: adjustedSignals.strategy,
          },
        })
      }

      if (
        phaseAfterFsm === 'standing' &&
        cycleBuffer?.isActive() &&
        !events.some((event) => event.type === 'rep')
      ) {
        cycleBuffer.endCycle()
        cycleBuffer.reset()
      }

      if (import.meta.env.DEV && analyzerDiagnosticRef) {
        const depthFlags = counterRef.current.getDepthFlags()
        const classification = lastClassificationRef.current
        analyzerDiagnosticRef.current = {
          updatedAt: timestampMs,
          trackingReliable,
          fsmReliable,
          fsmPhase: phaseAfterFsm,
          activityState,
          activityDebug: activityMonitorRef.current.getDebugSnapshot(),
          repCycle: cycleBuffer?.getDebugSnapshot?.() ?? null,
          classificationLabel: classification?.label ?? null,
          classificationAllowRep: classification?.allowRepCount ?? null,
          classificationReasons: classification?.reasons ?? null,
          classificationAgeMs:
            lastClassificationTsRef.current > 0
              ? Math.round(timestampMs - lastClassificationTsRef.current)
              : null,
          angles: {
            leftKnee: rawAngles?.leftKneeAngle ?? null,
            rightKnee: rawAngles?.rightKneeAngle ?? null,
            flexionKnee: counterAngles?.flexionKneeAngle ?? rawAngles?.flexionKneeAngle ?? null,
          },
          depth: { ...depthFlags },
          fsmDiagnostic: counterRef.current.getLastDiagnostics(),
          view: smoothedView.view,
          viewConfidence: smoothedView.confidence,
          cameraViewLabel: formOverlayRef?.current?.viewLabel ?? null,
          formOk: formOverlayRef?.current?.formOk ?? null,
          activeCoachIssue: coachRef.current.getActiveIssueId?.() ?? null,
          strategy: adjustedSignals?.strategy ?? null,
        }
      }

      rafRef.current = requestAnimationFrame(tick)
    }

    rafRef.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafRef.current)
  }, [
    active,
    analyzerDiagnosticRef,
    formOverlayRef,
    onRepRef,
    repDiagnosticsRef,
    sessionRef,
    snapshotRef,
    workoutTrackingHealthyRef,
  ])
}