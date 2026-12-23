/**
 * Rule-based squat intent classification from kinematic features.
 *
 * @module squatIntentClassifier
 */

import { EXERCISE_VALIDATION_CONFIG as CFG, VALIDATION_USER_MESSAGES } from '../config/exerciseValidationConfig.js'
import { extractSquatKinematicFeatures } from './squatKinematicFeatures.js'

/**
 * @typedef {'squat_valid'|'squat_incomplete'|'squat_unlikely'|'ambiguous'|'idle'} SquatIntentLabel
 */

/**
 * @typedef {Object} SquatClassificationResult
 * @property {SquatIntentLabel} label
 * @property {number} confidence
 * @property {number} squatLikeScore
 * @property {string[]} reasons
 * @property {string} userMessage
 * @property {boolean} allowPositiveFeedback
 * @property {boolean} allowRepCount
 */

/**
 * @param {Parameters<typeof extractSquatKinematicFeatures>[0]} evidence
 * @returns {SquatClassificationResult}
 */
export function classifySquatRepCycle(evidence) {
  const features = extractSquatKinematicFeatures(evidence)
  /** @type {string[]} */
  const reasons = []

  if (features.frameCount < CFG.minFramesInCycle) {
    return result('ambiguous', 0.32, 0.2, ['too_few_frames'], VALIDATION_USER_MESSAGES.ambiguous)
  }

  if (
    features.durationMs < CFG.minCycleDurationMs ||
    features.durationMs > CFG.maxCycleDurationMs
  ) {
    if (features.durationMs < CFG.minCycleDurationMs) {
      reasons.push('cycle_too_short')
      return result('idle', 0.4, 0.15, reasons, VALIDATION_USER_MESSAGES.idle, false, false)
    }
    reasons.push('cycle_too_long')
    return result('squat_unlikely', 0.45, 0.2, reasons, VALIDATION_USER_MESSAGES.squat_unlikely)
  }

  const viewMinConf = minViewConfidence(features.view)
  if (features.viewConfidence < viewMinConf) {
    reasons.push('low_view_confidence')
    return result('ambiguous', 0.38, 0.25, reasons, VALIDATION_USER_MESSAGES.ambiguous)
  }

  if (
    features.wristYRange >= 0.038 &&
    features.peakKneeFlexionDeg < 22 &&
    features.kneeAngleDelta < 20
  ) {
    reasons.push('upper_body_dominant_motion')
    return result(
      'squat_unlikely',
      0.56,
      0.2,
      reasons,
      VALIDATION_USER_MESSAGES.squat_unlikely,
    )
  }

  if (!features.hasSequence) {
    reasons.push('invalid_phase_sequence')
    return result('squat_unlikely', 0.5, 0.22, reasons, VALIDATION_USER_MESSAGES.squat_unlikely)
  }

  if (features.ankleSpanJitter > CFG.maxAnkleSpanJitter) {
    reasons.push('unstable_stance')
    return result('squat_unlikely', 0.52, 0.28, reasons, VALIDATION_USER_MESSAGES.squat_unlikely)
  }

  if (features.maxAsymmetry >= CFG.lungeAsymmetryDeg) {
    reasons.push('lunge_like_asymmetry')
    return result(
      'squat_unlikely',
      0.58,
      0.25,
      reasons,
      VALIDATION_USER_MESSAGES.squat_unlikely,
    )
  }

  if (
    features.hipAngleDelta >= CFG.hingeHipDeltaMinDeg &&
    features.peakKneeFlexionDeg < CFG.hingeKneeDeltaMaxDeg
  ) {
    reasons.push('hip_hinge_without_knee_flexion')
    return result(
      'squat_unlikely',
      0.6,
      0.2,
      reasons,
      VALIDATION_USER_MESSAGES.squat_unlikely,
    )
  }

  const requiredFlex = requiredPeakFlexion(features.view)
  const frontRealKneeOk =
    features.view !== 'front' ||
    (features.flexionLeft != null &&
      features.flexionRight != null &&
      features.flexionLeft >= CFG.minBilateralRealKneeDeltaFront &&
      features.flexionRight >= CFG.minBilateralRealKneeDeltaFront)

  if (!frontRealKneeOk) {
    reasons.push('front_view_insufficient_real_knee_flexion')
    if (
      features.kneeYRange > 0.03 &&
      features.peakKneeFlexionDeg < requiredFlex &&
      features.kneeAngleDelta < CFG.minPeakKneeFlexionDegMixed
    ) {
      return result(
        'squat_unlikely',
        0.55,
        0.26,
        reasons,
        VALIDATION_USER_MESSAGES.squat_unlikely,
      )
    }
    return result('ambiguous', 0.42, 0.3, reasons, VALIDATION_USER_MESSAGES.ambiguous)
  }

  const depthOk =
    features.minKneeAngleObserved != null &&
    features.minKneeAngleObserved <= CFG.minBottomKneeAngleDeg + 12
  const flexionOk = features.peakKneeFlexionDeg >= requiredFlex

  const sagittalEvidence =
    features.view === 'side' || features.strategy === 'sagittal'
      ? features.kneeAngleDelta >= requiredFlex * 0.85
      : features.kneeAngleDelta >= requiredFlex * 0.65

  const hipEvidence =
    features.hipDropNorm >= 0.035 ||
    features.hipYRange >= 0.028 ||
    features.hipAngleDelta >= 18

  if (!flexionOk || !sagittalEvidence) {
    reasons.push('insufficient_knee_flexion_or_depth')
    if (flexionOk || sagittalEvidence || features.depthAchievedFsm) {
      return result(
        'squat_incomplete',
        0.52,
        0.48,
        reasons,
        VALIDATION_USER_MESSAGES.squat_incomplete,
        false,
        false,
      )
    }
    return result(
      'squat_unlikely',
      0.48,
      0.35,
      reasons,
      VALIDATION_USER_MESSAGES.squat_unlikely,
    )
  }

  if (!depthOk && !features.depthAchievedFsm) {
    reasons.push('shallow_bottom')
    return result(
      'squat_incomplete',
      0.55,
      0.5,
      reasons,
      VALIDATION_USER_MESSAGES.squat_incomplete,
      false,
      false,
    )
  }

  if (!hipEvidence && features.view !== 'side' && !features.depthAchievedFsm) {
    reasons.push('insufficient_hip_involvement')
    return result('ambiguous', 0.44, 0.4, reasons, VALIDATION_USER_MESSAGES.ambiguous)
  }

  if (features.maxAsymmetry > CFG.maxBilateralKneeAsymmetryDeg) {
    reasons.push('knee_asymmetry')
    return result(
      'squat_incomplete',
      0.5,
      0.45,
      reasons,
      VALIDATION_USER_MESSAGES.squat_incomplete,
      false,
      false,
    )
  }

  const squatLikeScore = scoreSquatLike(features, requiredFlex, depthOk, hipEvidence)
  const confidence = Math.min(0.92, squatLikeScore)
  reasons.push('squat_pattern_matched')

  if (confidence < CFG.minConfidenceValid) {
    return result('ambiguous', confidence, squatLikeScore, reasons, VALIDATION_USER_MESSAGES.ambiguous)
  }

  return result(
    'squat_valid',
    confidence,
    squatLikeScore,
    reasons,
    VALIDATION_USER_MESSAGES.squat_valid,
    true,
    true,
  )
}

/**
 * @param {SquatIntentLabel} label
 * @param {number} confidence
 * @param {number} squatLikeScore
 * @param {string[]} reasons
 * @param {string} userMessage
 * @param {boolean} [allowPositiveFeedback]
 * @param {boolean} [allowRepCount]
 */
function result(
  label,
  confidence,
  squatLikeScore,
  reasons,
  userMessage,
  allowPositiveFeedback = false,
  allowRepCount = false,
) {
  if (label === 'squat_valid') {
    allowPositiveFeedback = true
    allowRepCount = true
  }
  if (label === 'idle') {
    allowPositiveFeedback = false
    allowRepCount = false
  }
  if (label === 'ambiguous') {
    allowPositiveFeedback = false
    allowRepCount = false
  }
  if (label === 'squat_incomplete' || label === 'squat_unlikely') {
    allowPositiveFeedback = false
    allowRepCount = false
  }

  return {
    label,
    confidence,
    squatLikeScore,
    reasons,
    userMessage,
    allowPositiveFeedback,
    allowRepCount,
  }
}

function minViewConfidence(view) {
  if (view === 'side') {
    return CFG.minViewConfidenceSide
  }
  if (view === 'front') {
    return CFG.minViewConfidenceFront
  }
  if (view === 'angle45') {
    return CFG.minViewConfidenceAngle45
  }
  return CFG.minViewConfidenceUnknown
}

function requiredPeakFlexion(view) {
  if (view === 'side') {
    return CFG.minPeakKneeFlexionDegSide
  }
  if (view === 'front') {
    return CFG.minPeakKneeFlexionDegFront
  }
  return CFG.minPeakKneeFlexionDegMixed
}

function scoreSquatLike(features, requiredFlex, depthOk, hipEvidence) {
  let score = 0.35
  score += Math.min(0.28, features.peakKneeFlexionDeg / (requiredFlex + 20))
  if (depthOk) {
    score += 0.18
  }
  if (features.hasSequence) {
    score += 0.1
  }
  if (hipEvidence) {
    score += 0.08
  }
  score += Math.min(0.12, features.viewConfidence * 0.15)
  if (features.maxAsymmetry < CFG.maxBilateralKneeAsymmetryDeg) {
    score += 0.06
  }
  return score
}