/**
 * Upper / lower body motion proxies from squat landmark snapshots.
 *
 * @module activityKinematics
 */

/**
 * @typedef {import('../../lib/squatLandmarks.js').SquatLandmarkSnapshot} SquatLandmarkSnapshot
 */

/**
 * @param {SquatLandmarkSnapshot|null|undefined} snapshot
 * @param {SquatLandmarkSnapshot|null|undefined} prevSnapshot
 */
export function computeBodyMotionFeatures(snapshot, prevSnapshot) {
  const lm = snapshot?.landmarks
  if (!lm) {
    return {
      upperBodyMotion: 0,
      lowerBodyMotion: 0,
      torsoMotion: 0,
      wristYRange: 0,
    }
  }

  const upperY = avgY([lm.leftWrist, lm.rightWrist, lm.leftElbow, lm.rightElbow, lm.leftShoulder, lm.rightShoulder])
  const lowerY = avgY([lm.leftHip, lm.rightHip, lm.leftKnee, lm.rightKnee, lm.leftAnkle, lm.rightAnkle])
  const shoulderY = avgY([lm.leftShoulder, lm.rightShoulder])
  const wristY = avgY([lm.leftWrist, lm.rightWrist])

  let upperBodyMotion = 0
  let lowerBodyMotion = 0
  let torsoMotion = 0

  const prevLm = prevSnapshot?.landmarks
  if (prevLm) {
    const prevUpper = avgY([
      prevLm.leftWrist,
      prevLm.rightWrist,
      prevLm.leftElbow,
      prevLm.rightElbow,
    ])
    const prevLower = avgY([prevLm.leftHip, prevLm.rightHip, prevLm.leftKnee, prevLm.rightKnee])
    const prevShoulder = avgY([prevLm.leftShoulder, prevLm.rightShoulder])
    if (prevUpper != null && upperY != null) {
      upperBodyMotion = Math.abs(upperY - prevUpper) * 2.2
    }
    if (prevLower != null && lowerY != null) {
      lowerBodyMotion = Math.abs(lowerY - prevLower) * 1.8
    }
    if (prevShoulder != null && shoulderY != null) {
      torsoMotion = Math.abs(shoulderY - prevShoulder) * 2
    }
  }

  return {
    upperBodyMotion,
    lowerBodyMotion,
    torsoMotion,
    wristY: wristY ?? null,
    shoulderY: shoulderY ?? null,
    wristYRange: 0,
  }
}

/**
 * @param {Array<{ wristY: number|null, shoulderY: number|null, upperBodyMotion: number, lowerBodyMotion: number }>} window
 */
export function summarizeBodyMotionWindow(window) {
  const upper = average(window.map((s) => s.upperBodyMotion ?? 0))
  const lower = average(window.map((s) => s.lowerBodyMotion ?? 0))
  const torso = average(window.map((s) => s.torsoMotion ?? 0))
  const wrists = window.map((s) => s.wristY).filter((y) => y != null && Number.isFinite(y))
  const wristYRange = wrists.length >= 2 ? Math.max(...wrists) - Math.min(...wrists) : 0
  return { upper, lower, torso, wristYRange }
}

function avgY(points) {
  const ys = points.map((p) => p?.y).filter((y) => y != null && Number.isFinite(y))
  if (!ys.length) {
    return null
  }
  return ys.reduce((s, y) => s + y, 0) / ys.length
}

function average(nums) {
  if (!nums.length) {
    return 0
  }
  return nums.reduce((s, v) => s + v, 0) / nums.length
}