/** Local paths (files in `frontend/public/`). */
export const MEDIAPIPE_WASM_BASE = '/wasm'
export const POSE_MODEL_PATH = '/models/pose_landmarker_lite.task'

/**
 * Official sources:
 * - Model: https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task
 * - WASM: copied from `@mediapipe/tasks-vision/wasm/` (vision_wasm_internal.js, vision_wasm_internal.wasm, etc.)
 */

export const POSE_VISIBILITY_MIN = 0.5

/** BlazePose landmark indices used for setup visibility. */
export const SETUP_LANDMARK_INDICES = {
  leftShoulder: 11,
  rightShoulder: 12,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28,
  leftHeel: 29,
  rightHeel: 30,
  leftFootIndex: 31,
  rightFootIndex: 32,
}

export const BODY_STATUS = {
  position: 'Position yourself in front of the camera',
  moveBack: 'Move farther back so your full body is visible',
  ready: 'Body detected — ready for setup',
}

export function getLandmarkScore(landmark) {
  if (!landmark) {
    return 0
  }
  if (typeof landmark.visibility === 'number') {
    return landmark.visibility
  }
  if (typeof landmark.presence === 'number') {
    return landmark.presence
  }
  return 0
}

/**
 * @param {{ x?: number, y?: number, visibility?: number, presence?: number }|undefined} landmark
 * @returns {boolean}
 */
function isSetupLandmarkVisible(landmark) {
  if (!landmark) {
    return false
  }
  if (
    typeof landmark.x !== 'number' ||
    typeof landmark.y !== 'number' ||
    !Number.isFinite(landmark.x) ||
    !Number.isFinite(landmark.y)
  ) {
    return false
  }
  return getLandmarkScore(landmark) >= POSE_VISIBILITY_MIN
}

/**
 * Evaluate full-body setup visibility for one detected person.
 *
 * @param {Array<{ x?: number, y?: number, visibility?: number, presence?: number }>|null|undefined} pose
 *   A single BlazePose landmark list (33 points), not an array of poses.
 * @returns {'position'|'moveBack'|'ready'}
 */
export function evaluateSetupVisibility(pose) {
  if (!Array.isArray(pose) || pose.length === 0) {
    return 'position'
  }

  const idx = SETUP_LANDMARK_INDICES
  const visible = (index) => isSetupLandmarkVisible(pose[index])

  const bothShoulders = visible(idx.leftShoulder) && visible(idx.rightShoulder)
  const bothHips = visible(idx.leftHip) && visible(idx.rightHip)
  const bothKnees = visible(idx.leftKnee) && visible(idx.rightKnee)
  const bothAnkles = visible(idx.leftAnkle) && visible(idx.rightAnkle)
  const bothHeels = visible(idx.leftHeel) && visible(idx.rightHeel)
  const bothFeet = visible(idx.leftFootIndex) && visible(idx.rightFootIndex)

  if (bothShoulders && bothHips && bothKnees && bothAnkles && bothHeels && bothFeet) {
    return 'ready'
  }

  const partialUpper =
    visible(idx.leftShoulder) ||
    visible(idx.rightShoulder) ||
    visible(idx.leftHip) ||
    visible(idx.rightHip)
  const partialLower =
    visible(idx.leftKnee) ||
    visible(idx.rightKnee) ||
    visible(idx.leftAnkle) ||
    visible(idx.rightAnkle) ||
    visible(idx.leftHeel) ||
    visible(idx.rightHeel) ||
    visible(idx.leftFootIndex) ||
    visible(idx.rightFootIndex)

  if (partialUpper || partialLower) {
    return 'moveBack'
  }

  return 'position'
}