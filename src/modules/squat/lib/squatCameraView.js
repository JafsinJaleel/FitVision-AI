/**
 * Camera view classification for view-aware squat form checks (2D proxies).
 *
 * @module squatCameraView
 */

import { getLandmarkScore } from './poseConfig.js'

/** @typedef {'side'|'front'|'angle45'|'unknown'} SquatCameraViewKind */

/**
 * @typedef {Object} SquatCameraViewAssessment
 * @property {SquatCameraViewKind} view
 * @property {number} confidence
 * @property {string[]} availableChecks
 * @property {string} label
 */

export const CHECK_IDS = {
  depth: 'depth',
  torso: 'torso',
  stance: 'stance',
  kneeAlignment: 'knee_alignment',
  symmetry: 'symmetry',
  heels: 'heels',
  arms: 'arms',
  balance: 'balance',
}

const CHECK_LABELS = {
  [CHECK_IDS.depth]: 'Squat depth',
  [CHECK_IDS.torso]: 'Torso angle',
  [CHECK_IDS.stance]: 'Foot spacing',
  [CHECK_IDS.kneeAlignment]: 'Knee alignment',
  [CHECK_IDS.symmetry]: 'Left/right balance',
  [CHECK_IDS.heels]: 'Heel contact',
  [CHECK_IDS.arms]: 'Arm position',
  [CHECK_IDS.balance]: 'Weight shift',
}

const FRONT_CHECKS = [
  CHECK_IDS.depth,
  CHECK_IDS.stance,
  CHECK_IDS.kneeAlignment,
  CHECK_IDS.symmetry,
  CHECK_IDS.arms,
  CHECK_IDS.heels,
]

const SIDE_CHECKS = [
  CHECK_IDS.depth,
  CHECK_IDS.torso,
  CHECK_IDS.heels,
  CHECK_IDS.balance,
  CHECK_IDS.symmetry,
]

const ANGLE45_CHECKS = [
  CHECK_IDS.depth,
  CHECK_IDS.torso,
  CHECK_IDS.stance,
  CHECK_IDS.kneeAlignment,
  CHECK_IDS.symmetry,
  CHECK_IDS.heels,
  CHECK_IDS.arms,
]

/**
 * @param {Array<{ x?: number, y?: number, visibility?: number, presence?: number }>|null|undefined} landmarks
 * @param {number} visibilityMin
 * @returns {SquatCameraViewAssessment}
 */
export function assessSquatCameraView(landmarks, visibilityMin = 0.5) {
  if (!Array.isArray(landmarks) || landmarks.length < 33) {
    return {
      view: 'unknown',
      confidence: 0,
      availableChecks: [CHECK_IDS.depth],
      label: 'Unknown view — limited checks',
    }
  }

  const reliable = (index) => {
    const point = landmarks[index]
    if (!point || point.x == null || point.y == null) {
      return false
    }
    return getLandmarkScore(point) >= visibilityMin
  }

  const ls = 11
  const rs = 12
  const lh = 23
  const rh = 24
  const la = 27
  const ra = 28

  const leftKneeOk = reliable(25)
  const rightKneeOk = reliable(26)
  const leftAnkleOk = reliable(la)
  const rightAnkleOk = reliable(ra)

  if (!reliable(ls) || !reliable(rs)) {
    return {
      view: 'unknown',
      confidence: 0.2,
      availableChecks: leftKneeOk && rightKneeOk ? [CHECK_IDS.depth] : [],
      label: 'Adjust camera — shoulders not clear',
    }
  }

  const shoulderSpan = Math.abs(landmarks[ls].x - landmarks[rs].x)
  const hipSpan =
    reliable(lh) && reliable(rh)
      ? Math.abs(landmarks[lh].x - landmarks[rh].x)
      : shoulderSpan * 0.85
  const shoulderDepthZ = Math.abs((landmarks[ls].z ?? 0) - (landmarks[rs].z ?? 0))
  const spanRatio = hipSpan > 0.001 ? shoulderSpan / hipSpan : shoulderSpan > 0.08 ? 1.1 : 0.5

  let ankleSpan = 0
  if (leftAnkleOk && rightAnkleOk) {
    ankleSpan = Math.abs(landmarks[la].x - landmarks[ra].x)
  }

  let sideScore = 0
  let frontScore = 0
  let angleScore = 0

  if (shoulderSpan < 0.09) {
    sideScore += 0.25
  }
  if (spanRatio < 0.52) {
    sideScore += 0.35
  }
  if (shoulderDepthZ > 0.04) {
    sideScore += 0.35
  }
  if (shoulderSpan < hipSpan * 0.85) {
    sideScore += 0.15
  }

  if (spanRatio > 0.55) {
    frontScore += 0.3
  }
  if (shoulderSpan > 0.065) {
    frontScore += 0.3
  }
  if (hipSpan > 0.035 || !reliable(lh)) {
    frontScore += 0.15
  }
  if (ankleSpan > 0.08) {
    frontScore += 0.25
  }
  if (leftKneeOk && rightKneeOk) {
    frontScore += 0.15
  }

  if (spanRatio >= 0.45 && spanRatio <= 0.78 && shoulderSpan > 0.06) {
    angleScore = 0.4 + Math.min(0.35, shoulderSpan * 1.5)
  }

  const scores = [
    { view: 'side', score: sideScore, checks: SIDE_CHECKS },
    { view: 'front', score: frontScore, checks: FRONT_CHECKS },
    { view: 'angle45', score: angleScore, checks: ANGLE45_CHECKS },
  ].sort((a, b) => b.score - a.score)

  const best = scores[0]
  const second = scores[1]?.score ?? 0

  if (best.score >= 0.42 && best.score >= second * 0.82) {
    const confidence = Math.min(0.92, 0.48 + best.score * 0.55)
    return buildView(best.view, confidence, best.checks)
  }

  if (best.score >= 0.32) {
    const confidence = 0.38 + best.score * 0.4
    const checks = best.view === 'front' ? FRONT_CHECKS : best.view === 'side' ? SIDE_CHECKS : ANGLE45_CHECKS
    return buildView(best.view, confidence, checks)
  }

  return {
    view: 'unknown',
    confidence: Math.max(0.28, best.score * 0.5),
    availableChecks: [CHECK_IDS.depth, CHECK_IDS.symmetry],
    label: 'Unclear angle — depth and balance only',
  }
}

/**
 * @param {SquatCameraViewKind} view
 * @param {number} confidence
 * @param {string[]} availableChecks
 */
function buildView(view, confidence, availableChecks) {
  const labels = {
    side: 'Side view',
    front: 'Front view',
    angle45: 'Angled (≈45°) view',
    unknown: 'Unknown view',
  }
  return {
    view,
    confidence,
    availableChecks,
    label: labels[view],
  }
}

/**
 * @param {string} checkId
 */
export function checkLabel(checkId) {
  return CHECK_LABELS[checkId] ?? checkId
}

/** Minimum confidence before angle-based form checks are trusted. */
export const CAMERA_VIEW_CONFIDENCE_OK = 0.5

const VIEW_SETUP_LINES = {
  shoulders:
    'Angle the camera so both shoulders are visible. Step back until your full body fits in frame.',
  unclear:
    'Your camera angle is unclear. Place the phone at chest height, step back, and face the camera or stand at a slight forty-five degree angle.',
  step_back:
    'Step back from the camera so your head, hips, knees, and ankles stay visible while you squat.',
  front:
    'For best form checks, face the camera squarely with your whole body in frame.',
  side:
    'For a side view, stand profile to the camera with your full body visible from head to feet.',
  angle45:
    'A slight angle works well. Keep your feet, knees, hips, and shoulders in frame.',
}

/**
 * Surface a setup issue when view confidence is low (voice + optional overlay).
 * @param {SquatCameraViewAssessment} assessment
 */
export function cameraAngleFormIssue(assessment) {
  if (!assessment || assessment.confidence >= CAMERA_VIEW_CONFIDENCE_OK) {
    return null
  }

  if (assessment.label?.includes('shoulders')) {
    return buildCameraIssue('camera_shoulders', VIEW_SETUP_LINES.shoulders, ['leftShoulder', 'rightShoulder'])
  }

  if (assessment.view === 'unknown' || assessment.confidence < 0.38) {
    return buildCameraIssue('camera_angle_unclear', VIEW_SETUP_LINES.unclear, [
      'leftShoulder',
      'rightShoulder',
      'leftHip',
      'rightHip',
    ])
  }

  const line = VIEW_SETUP_LINES[assessment.view] ?? VIEW_SETUP_LINES.step_back
  return buildCameraIssue(`camera_angle_${assessment.view}`, line, [
    'leftShoulder',
    'rightShoulder',
    'leftAnkle',
    'rightAnkle',
  ])
}

/**
 * @param {string} issueId
 * @param {string} correctionText
 * @param {string[]} affectedLandmarks
 */
function buildCameraIssue(issueId, correctionText, affectedLandmarks) {
  return {
    issueId,
    bodyRegion: 'camera',
    severity: 'medium',
    confidence: 0.72,
    affectedLandmarks,
    correctionText,
    isReliable: true,
    isPersistent: true,
  }
}