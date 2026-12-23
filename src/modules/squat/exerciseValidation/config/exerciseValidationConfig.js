/**
 * Conservative squat exercise validation thresholds (view-aware).
 *
 * @module exerciseValidationConfig
 */

export const EXERCISE_VALIDATION_CONFIG = {
  /** Minimum frames in cycle buffer to classify. */
  minFramesInCycle: 8,
  /** Minimum cycle duration (ms). */
  minCycleDurationMs: 450,
  maxCycleDurationMs: 16_000,
  /** Camera view confidence below → ambiguous. */
  minViewConfidenceSide: 0.4,
  minViewConfidenceFront: 0.38,
  minViewConfidenceAngle45: 0.36,
  minViewConfidenceUnknown: 0.45,

  /** Real knee flexion: standing ~165+, deep squat bottom < 105. */
  minPeakKneeFlexionDegSide: 58,
  minPeakKneeFlexionDegFront: 42,
  minPeakKneeFlexionDegMixed: 48,
  minBottomKneeAngleDeg: 118,

  maxBilateralKneeAsymmetryDeg: 28,
  /** Lunge-like: one knee flexes >> other during peak. */
  lungeAsymmetryDeg: 38,

  /** Torso forward lean (image-plane proxy) max for squat. */
  maxTorsoLeanDeg: 52,

  /** Ankle span coefficient of variation max (stance stability). */
  maxAnkleSpanJitter: 0.14,

  /** Front view: min real knee angle change both sides (not Y-drop alone). */
  minBilateralRealKneeDeltaFront: 22,

  /** Hip vs knee: hinge if hip angle changes lot but knees don't. */
  hingeHipDeltaMinDeg: 35,
  hingeKneeDeltaMaxDeg: 18,

  minConfidenceValid: 0.62,
  minConfidenceIncomplete: 0.45,

  feedbackCooldownMs: 5200,
  rejectionCooldownMs: 4500,
}

export const VALIDATION_USER_MESSAGES = {
  squat_valid: 'Good rep.',
  squat_incomplete: 'Please lower your hips a little more.',
  squat_unlikely:
    'That movement was not recognised as a squat. Try a standard squat with both legs.',
  ambiguous:
    'I could not confirm a squat from this angle. Face the camera or step to a side view.',
  idle: '',
}

export const VALIDATION_REJECT_CODE = 'exercise_validation'