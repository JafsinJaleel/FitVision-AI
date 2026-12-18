/**
 * Joint angles from smoothed squat landmark snapshots (2D image-plane proxy).
 * Normalized coordinates are useful for relative squat depth trends, not clinical biomechanics.
 *
 * @module squatAngles
 */

import { getLandmarkScore, POSE_VISIBILITY_MIN } from './poseConfig.js'

/** @typedef {import('./squatLandmarks.js').LandmarkPoint} LandmarkPoint */
/** @typedef {import('./squatLandmarks.js').SquatLandmarkSnapshot} SquatLandmarkSnapshot */

export const ANGLE_VISIBILITY_MIN = POSE_VISIBILITY_MIN

/**
 * @param {LandmarkPoint|null|undefined} point
 * @param {number} [visibilityMin]
 * @returns {boolean}
 */
function isPointReliable(point, visibilityMin = ANGLE_VISIBILITY_MIN) {
  if (!point || point.x === null || point.y === null) {
    return false
  }
  const score =
    typeof point.visibility === 'number'
      ? point.visibility
      : typeof point.presence === 'number'
        ? point.presence
        : getLandmarkScore(point)
  return score >= visibilityMin
}

/**
 * Interior angle at vertex B (degrees), using image-plane x/y only.
 *
 * @param {LandmarkPoint} a
 * @param {LandmarkPoint} b
 * @param {LandmarkPoint} c
 * @returns {number|null}
 */
export function angleAtVertexDegrees(a, b, c) {
  if (!isPointReliable(a) || !isPointReliable(b) || !isPointReliable(c)) {
    return null
  }

  const bax = a.x - b.x
  const bay = a.y - b.y
  const bcx = c.x - b.x
  const bcy = c.y - b.y
  const magBa = Math.hypot(bax, bay)
  const magBc = Math.hypot(bcx, bcy)
  if (magBa < 1e-5 || magBc < 1e-5) {
    return null
  }

  let cosine = (bax * bcx + bay * bcy) / (magBa * magBc)
  cosine = Math.max(-1, Math.min(1, cosine))
  return (Math.acos(cosine) * 180) / Math.PI
}

/**
 * @param {LandmarkPoint} hip
 * @param {LandmarkPoint} knee
 * @param {LandmarkPoint} ankle
 * @returns {number|null}
 */
export function computeKneeAngle(hip, knee, ankle) {
  return angleAtVertexDegrees(hip, knee, ankle)
}

/**
 * @param {LandmarkPoint} shoulder
 * @param {LandmarkPoint} hip
 * @param {LandmarkPoint} knee
 * @returns {number|null}
 */
export function computeHipAngle(shoulder, hip, knee) {
  return angleAtVertexDegrees(shoulder, hip, knee)
}

/**
 * @param {SquatLandmarkSnapshot|null|undefined} snapshot
 * @param {{ visibilityMin?: number }} [options]
 */
export function computeSquatAnglesFromSnapshot(snapshot, options = {}) {
  const visibilityMin = options.visibilityMin ?? ANGLE_VISIBILITY_MIN

  if (!snapshot?.landmarks) {
    return {
      leftKneeAngle: null,
      rightKneeAngle: null,
      leftHipAngle: null,
      rightHipAngle: null,
      averageKneeAngle: null,
      flexionKneeAngle: null,
      extensionKneeAngle: null,
      midHipY: null,
      reliable: {
        leftKnee: false,
        rightKnee: false,
        leftHip: false,
        rightHip: false,
        averageKnee: false,
        flexionKnee: false,
        extensionKnee: false,
        midHip: false,
      },
    }
  }

  const { landmarks } = snapshot
  const leftKneeAngle = computeKneeAngle(landmarks.leftHip, landmarks.leftKnee, landmarks.leftAnkle)
  const rightKneeAngle = computeKneeAngle(
    landmarks.rightHip,
    landmarks.rightKnee,
    landmarks.rightAnkle,
  )
  const leftHipAngle = computeHipAngle(
    landmarks.leftShoulder,
    landmarks.leftHip,
    landmarks.leftKnee,
  )
  const rightHipAngle = computeHipAngle(
    landmarks.rightShoulder,
    landmarks.rightHip,
    landmarks.rightKnee,
  )

  const reliableLeftKnee =
    isPointReliable(landmarks.leftHip, visibilityMin) &&
    isPointReliable(landmarks.leftKnee, visibilityMin) &&
    isPointReliable(landmarks.leftAnkle, visibilityMin) &&
    leftKneeAngle !== null
  const reliableRightKnee =
    isPointReliable(landmarks.rightHip, visibilityMin) &&
    isPointReliable(landmarks.rightKnee, visibilityMin) &&
    isPointReliable(landmarks.rightAnkle, visibilityMin) &&
    rightKneeAngle !== null

  let averageKneeAngle = null
  if (reliableLeftKnee && reliableRightKnee) {
    averageKneeAngle = (leftKneeAngle + rightKneeAngle) / 2
  } else if (reliableLeftKnee) {
    averageKneeAngle = leftKneeAngle
  } else if (reliableRightKnee) {
    averageKneeAngle = rightKneeAngle
  }

  const reliableLeftHipPoint =
    isPointReliable(landmarks.leftHip, visibilityMin) &&
    isPointReliable(landmarks.leftKnee, visibilityMin)
  const reliableRightHipPoint =
    isPointReliable(landmarks.rightHip, visibilityMin) &&
    isPointReliable(landmarks.rightKnee, visibilityMin)

  /** Deepest flexion (lower deg) across reliable knees — used for depth detection. */
  let flexionKneeAngle = null
  /** Most extended knee — used to confirm return to standing on both sides when possible. */
  let extensionKneeAngle = null

  if (reliableLeftKnee && reliableRightKnee) {
    flexionKneeAngle = Math.min(leftKneeAngle, rightKneeAngle)
    extensionKneeAngle = Math.max(leftKneeAngle, rightKneeAngle)
  } else if (reliableLeftKnee) {
    flexionKneeAngle = leftKneeAngle
    extensionKneeAngle = leftKneeAngle
  } else if (reliableRightKnee) {
    flexionKneeAngle = rightKneeAngle
    extensionKneeAngle = rightKneeAngle
  }

  const midHipY =
    reliableLeftHipPoint && reliableRightHipPoint
      ? (landmarks.leftHip.y + landmarks.rightHip.y) / 2
      : reliableLeftHipPoint
        ? landmarks.leftHip.y
        : reliableRightHipPoint
          ? landmarks.rightHip.y
          : null

  return {
    leftKneeAngle,
    rightKneeAngle,
    leftHipAngle,
    rightHipAngle,
    averageKneeAngle,
    flexionKneeAngle,
    extensionKneeAngle,
    midHipY,
    reliable: {
      leftKnee: reliableLeftKnee,
      rightKnee: reliableRightKnee,
      leftHip:
        leftHipAngle !== null &&
        isPointReliable(landmarks.leftShoulder, visibilityMin) &&
        isPointReliable(landmarks.leftHip, visibilityMin) &&
        isPointReliable(landmarks.leftKnee, visibilityMin),
      rightHip:
        rightHipAngle !== null &&
        isPointReliable(landmarks.rightShoulder, visibilityMin) &&
        isPointReliable(landmarks.rightHip, visibilityMin) &&
        isPointReliable(landmarks.rightKnee, visibilityMin),
      averageKnee: averageKneeAngle !== null,
      flexionKnee: flexionKneeAngle !== null,
      extensionKnee: extensionKneeAngle !== null,
      midHip: midHipY !== null,
    },
  }
}

/**
 * Hip drop proxy: positive when hips move down from standing baseline (image y grows downward).
 *
 * @param {number|null} midHipY
 * @param {number|null} standingHipY Baseline captured while standing.
 * @returns {number|null}
 */
export function computeHipDropNormalized(midHipY, standingHipY) {
  if (midHipY == null || standingHipY == null) {
    return null
  }
  return midHipY - standingHipY
}