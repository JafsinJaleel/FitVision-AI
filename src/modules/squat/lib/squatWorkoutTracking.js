/**
 * Workout-phase tracking validity (distinct from full-body setup readiness).
 *
 * @module squatWorkoutTracking
 */

import { computeSquatAnglesFromSnapshot } from './squatAngles.js'

/** @typedef {import('./squatLandmarks.js').SquatLandmarkSnapshot} SquatLandmarkSnapshot */

/**
 * Whether the locked participant's frame is suitable for squat rep analysis.
 * Requires a live snapshot with reliable hip–knee–ankle chains (not all 12 setup landmarks).
 *
 * @param {SquatLandmarkSnapshot|null|undefined} snapshot Current frame only — never pass stale data.
 * @returns {{ trackingReliable: boolean, angles: ReturnType<typeof computeSquatAnglesFromSnapshot> }}
 */
export function evaluateWorkoutRepTracking(snapshot) {
  const emptyAngles = computeSquatAnglesFromSnapshot(null)

  if (!snapshot?.landmarks) {
    return { trackingReliable: false, angles: emptyAngles }
  }

  if (snapshot.selection?.recovering === true) {
    return { trackingReliable: false, angles: computeSquatAnglesFromSnapshot(snapshot) }
  }

  const message = snapshot.selection?.message
  if (message === 'no_suitable_central_person' || message === 'selection_switched') {
    return { trackingReliable: false, angles: computeSquatAnglesFromSnapshot(snapshot) }
  }

  const angles = computeSquatAnglesFromSnapshot(snapshot)
  const hasKneeChain =
    angles.reliable.flexionKnee ||
    angles.reliable.extensionKnee ||
    angles.reliable.leftKnee ||
    angles.reliable.rightKnee

  return {
    trackingReliable: hasKneeChain,
    angles,
  }
}