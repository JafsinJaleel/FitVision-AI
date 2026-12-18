/**
 * View-aware squat movement signals for the rep FSM (front + side).
 *
 * @module squatMovementSignals
 */

import { computeSquatAnglesFromSnapshot } from './squatAngles.js'
import { assessSquatCameraView } from './squatCameraView.js'

/** @typedef {import('./squatLandmarks.js').SquatLandmarkSnapshot} SquatLandmarkSnapshot */
/** @typedef {import('./squatCameraView.js').SquatCameraViewKind} SquatCameraViewKind */

export const MOVEMENT_SIGNAL_THRESHOLDS = {
  frontMaxHipDrop: 0.06,
  frontMaxKneeDrop: 0.085,
  frontHipWeight: 0.55,
  sagittalMinHipDrop: 0.028,
  mixedAngleWeight: 0.4,
  mixedDropWeight: 0.6,
}

/**
 * @typedef {Object} SquatMovementSignals
 * @property {boolean} trackingReliable
 * @property {SquatCameraViewKind} view
 * @property {number} viewConfidence
 * @property {'sagittal'|'frontal'|'mixed'} strategy
 * @property {number|null} flexionKneeAngle
 * @property {number|null} extensionKneeAngle
 * @property {number|null} midHipY
 * @property {number|null} midKneeY
 * @property {boolean} leftKneeReliable
 * @property {boolean} rightKneeReliable
 */

export function computeSquatMovementSignals(snapshot, viewHint = {}) {
  const empty = {
    trackingReliable: false,
    view: 'unknown',
    viewConfidence: 0,
    strategy: 'mixed',
    flexionKneeAngle: null,
    extensionKneeAngle: null,
    midHipY: null,
    midKneeY: null,
    leftKneeReliable: false,
    rightKneeReliable: false,
  }

  if (!snapshot?.landmarks || snapshot.selection?.recovering) {
    return empty
  }

  const msg = snapshot.selection?.message
  if (msg === 'no_suitable_central_person' || msg === 'selection_switched') {
    return empty
  }

  const angles = computeSquatAnglesFromSnapshot(snapshot)
  const cameraView = assessSquatCameraView(snapshot.poseLandmarks)
  const view = viewHint.view ?? cameraView.view
  const viewConfidence = viewHint.viewConfidence ?? cameraView.confidence

  const leftOk = angles.reliable.leftKnee
  const rightOk = angles.reliable.rightKnee
  const hasChain = leftOk || rightOk

  if (!hasChain) {
    return { ...empty, view, viewConfidence, midHipY: angles.midHipY }
  }

  const { landmarks } = snapshot
  let midKneeY = null
  if (leftOk && rightOk) {
    midKneeY = (landmarks.leftKnee.y + landmarks.rightKnee.y) / 2
  } else if (leftOk) {
    midKneeY = landmarks.leftKnee.y
  } else if (rightOk) {
    midKneeY = landmarks.rightKnee.y
  }

  const strategy = pickStrategy(view, viewConfidence)

  return {
    trackingReliable: true,
    view,
    viewConfidence,
    strategy,
    flexionKneeAngle: angles.flexionKneeAngle,
    extensionKneeAngle: angles.extensionKneeAngle,
    midHipY: angles.midHipY,
    midKneeY,
    leftKneeReliable: leftOk,
    rightKneeReliable: rightOk,
  }
}

function pickStrategy(view, confidence) {
  if (view === 'side' && confidence >= 0.45) {
    return 'sagittal'
  }
  if (view === 'front' && confidence >= 0.32) {
    return 'frontal'
  }
  if (view === 'angle45' || view === 'unknown') {
    return 'mixed'
  }
  return 'mixed'
}

function blendAngle(a, b, weightA) {
  if (a == null && b == null) {
    return null
  }
  if (a == null) {
    return b
  }
  if (b == null) {
    return a
  }
  return weightA * a + (1 - weightA) * b
}

function buildFrontalAngleProxy({ angles, midHipY, midKneeY, standing }) {
  const t = MOVEMENT_SIGNAL_THRESHOLDS
  let depthScore = 0

  const baselineHip = standing?.hipY ?? null
  const baselineKnee = standing?.kneeY ?? null

  const hipDropNow =
    midHipY != null && baselineHip != null ? midHipY - baselineHip : null
  const kneeDropNow =
    midKneeY != null && baselineKnee != null ? midKneeY - baselineKnee : null

  if (hipDropNow != null && hipDropNow > 0.008) {
    depthScore = Math.max(depthScore, Math.min(1, hipDropNow / t.frontMaxHipDrop))
  }
  if (kneeDropNow != null && kneeDropNow > 0.008) {
    depthScore = Math.max(
      depthScore,
      Math.min(1, (kneeDropNow / t.frontMaxKneeDrop) * (1 - t.frontHipWeight)),
    )
  }

  if (depthScore < 0.08 && angles.flexionKneeAngle != null && angles.flexionKneeAngle < 152) {
    depthScore = Math.max(depthScore, Math.min(1, (152 - angles.flexionKneeAngle) / 50))
  }

  const flexion = 178 - depthScore * 88
  const extension = 175 - depthScore * 42

  return { flexion, extension, depthScore }
}

export function createMovementBaselineStore() {
  let hipY = null
  let kneeY = null
  let view = /** @type {SquatCameraViewKind|null} */ (null)

  /** Standing = highest pose; image y increases downward so track minimum y. */
  function captureStanding(signals) {
    if (signals.midHipY != null) {
      hipY = hipY == null ? signals.midHipY : Math.min(hipY, signals.midHipY)
    }
    if (signals.midKneeY != null) {
      kneeY = kneeY == null ? signals.midKneeY : Math.min(kneeY, signals.midKneeY)
    }
  }

  function seedFromSnapshot(signals) {
    captureStanding(signals)
  }

  function applyBaseline(signals, angles) {
    if (signals.strategy === 'sagittal' && signals.view === 'side') {
      return signals
    }

    if (hipY == null && kneeY == null) {
      return signals
    }

    const proxy = buildFrontalAngleProxy({
      angles,
      midHipY: signals.midHipY,
      midKneeY: signals.midKneeY,
      standing: { hipY, kneeY },
    })

    if (signals.strategy === 'frontal') {
      return {
        ...signals,
        flexionKneeAngle: proxy.flexion,
        extensionKneeAngle: proxy.extension,
      }
    }

    return {
      ...signals,
      flexionKneeAngle: blendAngle(
        angles.flexionKneeAngle,
        proxy.flexion,
        MOVEMENT_SIGNAL_THRESHOLDS.mixedAngleWeight,
      ),
      extensionKneeAngle: blendAngle(
        angles.extensionKneeAngle,
        proxy.extension,
        MOVEMENT_SIGNAL_THRESHOLDS.mixedAngleWeight,
      ),
    }
  }

  function maybeRecalibrateView(nextView, phase) {
    if (phase !== 'standing') {
      return false
    }
    if (view != null && view !== nextView) {
      reset()
      view = nextView
      return true
    }
    view = nextView
    return false
  }

  function reset() {
    hipY = null
    kneeY = null
  }

  function hasBaseline() {
    return hipY != null || kneeY != null
  }

  return {
    captureStanding,
    seedFromSnapshot,
    applyBaseline,
    maybeRecalibrateView,
    reset,
    hasBaseline,
    getView: () => view,
  }
}

export function movementSignalsToCounterAngles(signals, rawAngles) {
  return {
    ...rawAngles,
    flexionKneeAngle: signals.flexionKneeAngle,
    extensionKneeAngle: signals.extensionKneeAngle,
    midHipY: signals.midHipY,
    reliable: {
      ...rawAngles.reliable,
      flexionKnee: signals.flexionKneeAngle != null,
      extensionKnee: signals.extensionKneeAngle != null,
    },
  }
}