/**
 * When the bilateral FSM already accepted depth, allow counting reps that
 * exercise validation downgraded due to camera/view kinematics (not wrong exercise).
 *
 * @module squatRepFsmSync
 */

/** @typedef {import('./squatIntentClassifier.js').SquatClassificationResult} SquatClassificationResult */

const HARD_BLOCK_REASONS = new Set([
  'upper_body_dominant_motion',
  'lunge_like_asymmetry',
  'hip_hinge_without_knee_flexion',
  'unstable_stance',
  'cycle_too_short',
  'cycle_too_long',
  'too_few_frames',
])

const SOFT_AMBIGUOUS_REASONS = new Set([
  'insufficient_hip_involvement',
  'front_view_insufficient_real_knee_flexion',
])

const SOFT_UNLIKELY_REASONS = new Set([
  'insufficient_knee_flexion_or_depth',
  'shallow_bottom',
  'invalid_phase_sequence',
  'front_view_insufficient_real_knee_flexion',
  'insufficient_hip_involvement',
  'knee_asymmetry',
])

/**
 * @param {SquatClassificationResult} classification
 * @param {{ depthAchieved?: boolean, hipDepthAchieved?: boolean }|null|undefined} depthFlags
 */
export function shouldCountRepWithFsmDepth(classification, depthFlags) {
  if (classification.allowRepCount) {
    return true
  }

  const fsmDepth = Boolean(depthFlags?.depthAchieved || depthFlags?.hipDepthAchieved)
  if (!fsmDepth) {
    return false
  }

  if (classification.reasons.some((reason) => HARD_BLOCK_REASONS.has(reason))) {
    return false
  }

  if (classification.label === 'squat_incomplete') {
    return true
  }

  if (classification.label === 'ambiguous') {
    if (classification.reasons.includes('low_view_confidence')) {
      return false
    }
    return (
      classification.reasons.length > 0 &&
      classification.reasons.every((reason) => SOFT_AMBIGUOUS_REASONS.has(reason))
    )
  }

  if (classification.label === 'squat_unlikely') {
    return (
      classification.reasons.length > 0 &&
      classification.reasons.every((reason) => SOFT_UNLIKELY_REASONS.has(reason))
    )
  }

  return false
}