/**
 * Squat analysis landmark snapshots.
 *
 * Coordinates (`x`, `y`, `z`) are normalized in the original unmirrored camera image
 * (MediaPipe image space). UI mirroring via CSS does not change these values.
 *
 * @module squatLandmarks
 */

import { getLandmarkScore, POSE_VISIBILITY_MIN, SETUP_LANDMARK_INDICES } from './poseConfig.js'

/**
 * @typedef {Object} LandmarkPoint
 * @property {number|null} x
 * @property {number|null} y
 * @property {number|null} z
 * @property {number|null} visibility
 * @property {number|null} presence
 */

/**
 * @typedef {Object} SquatLandmarkSnapshot
 * @property {number|null} timestampMs
 * @property {number|null} frameId
 * @property {Object<string, LandmarkPoint>} landmarks
 * @property {Record<string, unknown>} selection
 * @property {{ x: number|null, y: number|null }} centroid
 * @property {number|null} selectionScore
 * @property {boolean} allRequiredVisible
 * @property {LandmarkPoint[]|null} poseLandmarks All 33 BlazePose points for form/viz.
 */

/** @type {Array<[keyof typeof SETUP_LANDMARK_INDICES, number]>} */
const SQUAT_LANDMARK_ENTRIES = Object.entries(SETUP_LANDMARK_INDICES)

/**
 * @param {unknown} value
 * @param {number|null} [fallback]
 * @returns {number|null}
 */
function toFiniteNumber(value, fallback = null) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

/**
 * @param {{ x?: number, y?: number, z?: number, visibility?: number, presence?: number }|null|undefined} landmark
 * @returns {LandmarkPoint}
 */
export function pickLandmarkPoint(landmark) {
  return {
    x: toFiniteNumber(landmark?.x),
    y: toFiniteNumber(landmark?.y),
    z: toFiniteNumber(landmark?.z),
    visibility: toFiniteNumber(landmark?.visibility),
    presence: toFiniteNumber(landmark?.presence),
  }
}

/**
 * @param {Array<{ x?: number, y?: number, z?: number, visibility?: number, presence?: number }>|null|undefined} landmarks
 * @param {{ timestampMs?: number, frameId?: number, selection?: Record<string, unknown>, centroid?: { x?: number, y?: number }, selectionScore?: number, visibilityMin?: number }} [metadata]
 * @returns {SquatLandmarkSnapshot|null}
 */
export function buildSquatLandmarkSnapshot(landmarks, metadata = {}) {
  if (!Array.isArray(landmarks) || landmarks.length === 0) {
    return null
  }

  const visibilityMin =
    typeof metadata.visibilityMin === 'number' ? metadata.visibilityMin : POSE_VISIBILITY_MIN

  /** @type {Record<string, LandmarkPoint>} */
  const structured = {}
  let allRequiredVisible = true

  for (const [name, index] of SQUAT_LANDMARK_ENTRIES) {
    const point = pickLandmarkPoint(landmarks[index])
    structured[name] = point

    const confidence = getLandmarkScore(landmarks[index])
    if (confidence < visibilityMin || point.x === null || point.y === null) {
      allRequiredVisible = false
    }
  }

  const centroidX = toFiniteNumber(metadata.centroid?.x)
  const centroidY = toFiniteNumber(metadata.centroid?.y)

  const poseLandmarks = landmarks.map((point) => pickLandmarkPoint(point))

  return {
    timestampMs: toFiniteNumber(metadata.timestampMs),
    frameId: toFiniteNumber(metadata.frameId),
    landmarks: structured,
    poseLandmarks,
    selection: metadata.selection ? { ...metadata.selection } : {},
    centroid: { x: centroidX, y: centroidY },
    selectionScore: toFiniteNumber(metadata.selectionScore),
    allRequiredVisible,
  }
}