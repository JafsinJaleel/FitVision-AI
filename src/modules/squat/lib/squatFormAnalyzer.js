/**
 * Posture evaluation (rep summary + realtime frames). Separate from rep FSM.
 *
 * @module squatFormAnalyzer
 */

import { computeSquatAnglesFromSnapshot } from './squatAngles.js'
import { assessSquatCameraView, cameraAngleFormIssue, CHECK_IDS } from './squatCameraView.js'
import { DEFAULT_SQUAT_FORM_THRESHOLDS } from './squatFormConfig.js'
import { evaluateWorkoutRepTracking } from './squatWorkoutTracking.js'
import { getLandmarkScore, POSE_VISIBILITY_MIN } from './poseConfig.js'

/** @typedef {import('./squatLandmarks.js').SquatLandmarkSnapshot} SquatLandmarkSnapshot */

/**
 * @typedef {Object} FormIssue
 * @property {string} issueId
 * @property {string} bodyRegion
 * @property {'low'|'medium'|'high'} severity
 * @property {number} confidence
 * @property {string[]} affectedLandmarks
 * @property {string} correctionText
 * @property {boolean} isReliable
 * @property {boolean} isPersistent
 * @property {number} [firstDetectedAt]
 * @property {number} [lastDetectedAt]
 */

export const BLAZE_INDICES = {
  nose: 0,
  leftShoulder: 11,
  rightShoulder: 12,
  leftElbow: 13,
  rightElbow: 14,
  leftWrist: 15,
  rightWrist: 16,
  leftHip: 23,
  rightHip: 24,
  leftKnee: 25,
  rightKnee: 26,
  leftAnkle: 27,
  rightAnkle: 28,
  leftHeel: 29,
  rightHeel: 30,
  leftFoot: 31,
  rightFoot: 32,
}

const LANDMARK_NAME_TO_INDEX = Object.fromEntries(
  Object.entries(BLAZE_INDICES).map(([name, index]) => [name, index]),
)

/** Squat profile: arms forward / raised — we check symmetry, not a single canonical pose. */
export const FORM_COACHING_LINES = {
  torso_forward_lean:
    'Your torso is leaning too far forward. Brace your core and keep your chest more upright.',
  knee_alignment_left:
    'Left knee is drifting inward. Push the knee out so it tracks over your toes.',
  knee_alignment_right:
    'Right knee is drifting inward. Push the knee out so it tracks over your toes.',
  depth_shallow: 'Go a bit lower at the bottom of the squat if you can, keeping your heels down.',
  heel_lift_left: 'Keep both heels on the ground.',
  heel_lift_right: 'Keep both heels on the ground.',
  movement_unstable: 'Slow down and control your movement.',
  knee_asymmetry: 'Try to distribute your weight evenly.',
  stance_too_narrow: 'Move your feet slightly farther apart.',
  stance_too_wide: 'Bring your feet a little closer.',
  arms_asymmetry: 'Keep both arms balanced.',
  arms_not_visible: 'Keep your hands in the selected position — stay in frame.',
  weight_shift: 'Try to distribute your weight evenly.',
  camera_shoulders:
    'Adjust the camera so both shoulders are visible. Step back until your full body is in frame.',
  camera_angle_unclear:
    'Your camera angle is unclear. Face the camera or stand at a slight angle with your whole body visible.',
  camera_angle_front:
    'Face the camera squarely so we can check knee alignment and depth.',
  camera_angle_side:
    'Turn sideways to the camera with your full body visible from head to feet.',
  camera_angle_angle45:
    'A slight angle is good. Keep your feet, knees, hips, and shoulders in frame.',
}

function normalizeIssue(raw) {
  const issueId = raw.issueId ?? 'unknown'
  return {
    issueId,
    bodyRegion: raw.bodyRegion ?? 'general',
    severity: raw.severity ?? 'low',
    confidence: raw.confidence ?? 0,
    affectedLandmarks: raw.affectedLandmarks ?? [],
    correctionText: raw.correctionText ?? '',
    isReliable: raw.isReliable ?? false,
    isPersistent: raw.isPersistent ?? false,
    firstDetectedAt: raw.firstDetectedAt,
    lastDetectedAt: raw.lastDetectedAt,
    id: issueId,
    landmarks: raw.affectedLandmarks ?? [],
    correction: raw.correctionText ?? '',
    measurable: raw.isReliable ?? false,
    persists: raw.isPersistent ?? false,
  }
}

export function analyzeSquatFormForRep(snapshot, thresholdOverrides = {}) {
  const thresholds = { ...DEFAULT_SQUAT_FORM_THRESHOLDS, ...thresholdOverrides }
  const report = {
    trackingAdequate: false,
    cameraRepositionNeeded: false,
    depthReached: false,
    minKneeAngleObserved: null,
    issues: /** @type {FormIssue[]} */ ([]),
    positives: [],
    summary: '',
  }

  const { trackingReliable } = evaluateWorkoutRepTracking(snapshot)
  if (!snapshot?.poseLandmarks?.length) {
    report.cameraRepositionNeeded = true
    report.summary =
      'Not enough body landmarks are visible. Reposition the camera to see your full lower body.'
    return report
  }

  if (!trackingReliable) {
    report.cameraRepositionNeeded = true
    report.summary =
      'Tracking is unstable. Stay centred and ensure hips, knees and ankles stay in frame.'
    return report
  }

  report.trackingAdequate = true
  const angles = computeSquatAnglesFromSnapshot(snapshot, { visibilityMin: thresholds.visibilityMin })
  const minKnee = minNullable(angles.flexionKneeAngle, angles.leftKneeAngle, angles.rightKneeAngle)
  report.minKneeAngleObserved = minKnee
  report.depthReached =
    minKnee != null && minKnee <= thresholds.minBottomKneeAngleDeg

  const cameraView = assessSquatCameraView(snapshot.poseLandmarks, thresholds.visibilityMin)
  const frameIssues = collectFrameIssues(snapshot, angles, thresholds, {
    movementPhase: 'bottom',
    descentSpeedDegPerSec: null,
    cameraView,
    metrics: null,
  })
  report.issues = frameIssues.map(normalizeIssue)

  if (report.depthReached) {
    report.positives.push('Good squat depth for this camera view.')
  }
  if (report.issues.length === 0 && report.depthReached) {
    report.positives.push('Controlled movement with no major visible issues.')
  }

  report.summary = buildSummary(report)
  return report
}

/**
 * @param {SquatLandmarkSnapshot|null|undefined} snapshot
 * @param {{ movementPhase?: string, descentSpeedDegPerSec?: number|null, metrics?: import('./formMetricsStore.js').createFormMetricsStore extends () => infer R ? R : never }} [context]
 * @param {Partial<typeof DEFAULT_SQUAT_FORM_THRESHOLDS>} [thresholdOverrides]
 */
export function analyzeSquatFormFrame(snapshot, context = {}, thresholdOverrides = {}) {
  const thresholds = { ...DEFAULT_SQUAT_FORM_THRESHOLDS, ...thresholdOverrides }
  if (!snapshot?.poseLandmarks?.length) {
    return {
      issues: /** @type {FormIssue[]} */ ([]),
      formOk: false,
      trackingAdequate: false,
      cameraView: assessSquatCameraView(null, thresholds.visibilityMin),
    }
  }

  const { trackingReliable } = evaluateWorkoutRepTracking(snapshot)
  const cameraView =
    context.cameraView ?? assessSquatCameraView(snapshot.poseLandmarks, thresholds.visibilityMin)

  if (!trackingReliable) {
    return { issues: [], formOk: false, trackingAdequate: false, cameraView }
  }

  const angles = computeSquatAnglesFromSnapshot(snapshot, { visibilityMin: thresholds.visibilityMin })

  if (context.metrics) {
    const samples = sampleMetrics(snapshot.poseLandmarks, thresholds.visibilityMin)
    context.metrics.update(samples, snapshot.timestampMs ?? performance.now())
  }

  const issues = collectFrameIssues(snapshot, angles, thresholds, {
    ...context,
    cameraView,
    metrics: context.metrics?.get() ?? null,
  }).map(normalizeIssue)

  const blocking = issues.filter(
    (issue) =>
      issue.isReliable && issue.confidence >= thresholds.issueConfidenceMin && issue.severity !== 'low',
  )
  return {
    issues,
    formOk: blocking.length === 0,
    trackingAdequate: true,
    cameraView,
  }
}

function sampleMetrics(landmarks, visibilityMin) {
  const samples = {
    stanceRatio: null,
    torsoLeanDeg: null,
    weightShiftX: null,
    armAsymmetryY: null,
  }

  if (
    isReliableIndex(landmarks, BLAZE_INDICES.leftShoulder, visibilityMin) &&
    isReliableIndex(landmarks, BLAZE_INDICES.rightShoulder, visibilityMin) &&
    isReliableIndex(landmarks, BLAZE_INDICES.leftAnkle, visibilityMin) &&
    isReliableIndex(landmarks, BLAZE_INDICES.rightAnkle, visibilityMin)
  ) {
    const shoulderSpan = Math.abs(
      landmarks[BLAZE_INDICES.leftShoulder].x - landmarks[BLAZE_INDICES.rightShoulder].x,
    )
    const ankleSpan = Math.abs(
      landmarks[BLAZE_INDICES.leftAnkle].x - landmarks[BLAZE_INDICES.rightAnkle].x,
    )
    if (shoulderSpan > 0.04) {
      samples.stanceRatio = ankleSpan / shoulderSpan
    }
  }

  if (
    isReliableIndex(landmarks, BLAZE_INDICES.leftShoulder, visibilityMin) &&
    isReliableIndex(landmarks, BLAZE_INDICES.rightShoulder, visibilityMin) &&
    isReliableIndex(landmarks, BLAZE_INDICES.leftHip, visibilityMin) &&
    isReliableIndex(landmarks, BLAZE_INDICES.rightHip, visibilityMin)
  ) {
    const midShoulderY =
      (landmarks[BLAZE_INDICES.leftShoulder].y + landmarks[BLAZE_INDICES.rightShoulder].y) / 2
    const midHipY =
      (landmarks[BLAZE_INDICES.leftHip].y + landmarks[BLAZE_INDICES.rightHip].y) / 2
    const midShoulderX =
      (landmarks[BLAZE_INDICES.leftShoulder].x + landmarks[BLAZE_INDICES.rightShoulder].x) / 2
    const midHipX =
      (landmarks[BLAZE_INDICES.leftHip].x + landmarks[BLAZE_INDICES.rightHip].x) / 2
    const dy = midHipY - midShoulderY
    const dx = midHipX - midShoulderX
    if (dy > 0.001) {
      samples.torsoLeanDeg = (Math.atan2(Math.abs(dx), dy) * 180) / Math.PI
    }
  }

  if (
    isReliableIndex(landmarks, BLAZE_INDICES.leftHip, visibilityMin) &&
    isReliableIndex(landmarks, BLAZE_INDICES.rightHip, visibilityMin) &&
    isReliableIndex(landmarks, BLAZE_INDICES.leftAnkle, visibilityMin) &&
    isReliableIndex(landmarks, BLAZE_INDICES.rightAnkle, visibilityMin)
  ) {
    const hipMidX =
      (landmarks[BLAZE_INDICES.leftHip].x + landmarks[BLAZE_INDICES.rightHip].x) / 2
    const ankleMidX =
      (landmarks[BLAZE_INDICES.leftAnkle].x + landmarks[BLAZE_INDICES.rightAnkle].x) / 2
    samples.weightShiftX = hipMidX - ankleMidX
  }

  const leftArm = armOffset(landmarks, 'left', visibilityMin)
  const rightArm = armOffset(landmarks, 'right', visibilityMin)
  if (leftArm != null && rightArm != null) {
    samples.armAsymmetryY = Math.abs(leftArm - rightArm)
  }

  return samples
}

function armOffset(landmarks, side, visibilityMin) {
  const wristIdx = side === 'left' ? BLAZE_INDICES.leftWrist : BLAZE_INDICES.rightWrist
  const shoulderIdx = side === 'left' ? BLAZE_INDICES.leftShoulder : BLAZE_INDICES.rightShoulder
  if (!isReliableIndex(landmarks, wristIdx, visibilityMin)) {
    return null
  }
  if (!isReliableIndex(landmarks, shoulderIdx, visibilityMin)) {
    return null
  }
  return landmarks[wristIdx].y - landmarks[shoulderIdx].y
}

function hasCheck(cameraView, checkId) {
  return cameraView?.availableChecks?.includes(checkId) ?? false
}

function collectFrameIssues(snapshot, angles, thresholds, context) {
  /** @type {FormIssue[]} */
  const issues = []
  const lm = snapshot.poseLandmarks
  const cameraView = context.cameraView ?? assessSquatCameraView(lm, thresholds.visibilityMin)
  const metrics = context.metrics
  const phase = context.movementPhase ?? 'standing'
  const phaseActive = phase === 'descending' || phase === 'bottom' || phase === 'ascending'

  const setupPhase = phase === 'standing' || phase === 'idle'
  const cameraIssue = setupPhase ? cameraAngleFormIssue(cameraView) : null
  if (cameraIssue) {
    issues.push(cameraIssue)
  }

  if (hasCheck(cameraView, CHECK_IDS.kneeAlignment)) {
    maybeAddKneeAlignment(issues, lm, 'left', thresholds, phaseActive)
    maybeAddKneeAlignment(issues, lm, 'right', thresholds, phaseActive)
  }

  if (hasCheck(cameraView, CHECK_IDS.torso)) {
    maybeAddTorso(issues, lm, thresholds, phase, metrics?.torsoLeanDeg ?? null)
  }

  if (hasCheck(cameraView, CHECK_IDS.heels)) {
    maybeAddHeel(issues, lm, 'left', thresholds, phaseActive)
    maybeAddHeel(issues, lm, 'right', thresholds, phaseActive)
  }

  if (hasCheck(cameraView, CHECK_IDS.symmetry)) {
    maybeAddAsymmetry(issues, angles, thresholds)
  }

  if (hasCheck(cameraView, CHECK_IDS.stance)) {
    maybeAddStance(issues, lm, thresholds, metrics?.stanceRatio ?? null)
  }

  if (hasCheck(cameraView, CHECK_IDS.arms)) {
    maybeAddArms(issues, lm, thresholds, metrics?.armAsymmetryY ?? null)
  }

  if (hasCheck(cameraView, CHECK_IDS.balance)) {
    maybeAddWeightShift(issues, metrics?.weightShiftX ?? null, thresholds)
  }

  if (hasCheck(cameraView, CHECK_IDS.depth)) {
    const flex = angles.flexionKneeAngle
    if (phaseActive && flex != null && flex > thresholds.minBottomKneeAngleDeg + 18) {
      issues.push({
        issueId: 'depth_shallow',
        bodyRegion: 'hips',
        severity: 'low',
        confidence: clamp01(0.42 + (flex - thresholds.minBottomKneeAngleDeg) / 50),
        affectedLandmarks: ['leftHip', 'rightHip', 'leftKnee', 'rightKnee'],
        correctionText: FORM_COACHING_LINES.depth_shallow,
        isReliable: angles.reliable.flexionKnee,
        isPersistent: false,
      })
    }
  }

  const speed = context.descentSpeedDegPerSec
  if (
    phase === 'descending' &&
    speed != null &&
    speed > thresholds.maxDescentSpeedDegPerSec &&
    angles.reliable.flexionKnee
  ) {
    issues.push({
      issueId: 'movement_unstable',
      bodyRegion: 'general',
      severity: 'medium',
      confidence: clamp01(0.45 + (speed - thresholds.maxDescentSpeedDegPerSec) / 300),
      affectedLandmarks: ['leftKnee', 'rightKnee', 'leftHip', 'rightHip'],
      correctionText: FORM_COACHING_LINES.movement_unstable,
      isReliable: true,
      isPersistent: false,
    })
  }

  return issues
}

function minNullable(...values) {
  const finite = values.filter((v) => typeof v === 'number' && Number.isFinite(v))
  if (!finite.length) {
    return null
  }
  return Math.min(...finite)
}

function isReliableIndex(landmarks, index, visibilityMin) {
  const point = landmarks[index]
  if (!point || point.x == null || point.y == null) {
    return false
  }
  return getLandmarkScore(point) >= visibilityMin
}

function maybeAddKneeAlignment(issues, landmarks, side, thresholds, phaseActive) {
  if (!phaseActive) {
    return
  }
  const kneeIdx = side === 'left' ? BLAZE_INDICES.leftKnee : BLAZE_INDICES.rightKnee
  const ankleIdx = side === 'left' ? BLAZE_INDICES.leftAnkle : BLAZE_INDICES.rightAnkle
  const footIdx = side === 'left' ? BLAZE_INDICES.leftFoot : BLAZE_INDICES.rightFoot

  if (
    !isReliableIndex(landmarks, kneeIdx, thresholds.visibilityMin) ||
    !isReliableIndex(landmarks, ankleIdx, thresholds.visibilityMin)
  ) {
    return
  }

  const knee = landmarks[kneeIdx]
  const footVisible = isReliableIndex(landmarks, footIdx, thresholds.visibilityMin)
  const toeX = footVisible ? landmarks[footIdx].x : landmarks[ankleIdx].x
  const inwardOffset = knee.x - toeX
  if (Math.abs(inwardOffset) <= thresholds.kneeAnkleAlignTolerance) {
    return
  }
  if (inwardOffset > 0) {
    return
  }

  issues.push({
    issueId: `knee_alignment_${side}`,
    bodyRegion: 'knees',
    severity: Math.abs(inwardOffset) > thresholds.kneeAnkleAlignTolerance * 1.6 ? 'medium' : 'low',
    confidence: clamp01(0.48 + Math.abs(inwardOffset) * 3.5),
    affectedLandmarks: [
      side === 'left' ? 'leftKnee' : 'rightKnee',
      side === 'left' ? 'leftAnkle' : 'rightAnkle',
    ],
    correctionText: FORM_COACHING_LINES[`knee_alignment_${side}`],
    isReliable: true,
    isPersistent: false,
  })
}

function maybeAddTorso(issues, landmarks, thresholds, phase, smoothedLean) {
  const leanDeg =
    typeof smoothedLean === 'number'
      ? smoothedLean
      : (() => {
          if (
            !isReliableIndex(landmarks, BLAZE_INDICES.leftShoulder, thresholds.visibilityMin) ||
            !isReliableIndex(landmarks, BLAZE_INDICES.rightShoulder, thresholds.visibilityMin) ||
            !isReliableIndex(landmarks, BLAZE_INDICES.leftHip, thresholds.visibilityMin) ||
            !isReliableIndex(landmarks, BLAZE_INDICES.rightHip, thresholds.visibilityMin)
          ) {
            return null
          }
          const midShoulderY =
            (landmarks[BLAZE_INDICES.leftShoulder].y + landmarks[BLAZE_INDICES.rightShoulder].y) / 2
          const midHipY =
            (landmarks[BLAZE_INDICES.leftHip].y + landmarks[BLAZE_INDICES.rightHip].y) / 2
          const midShoulderX =
            (landmarks[BLAZE_INDICES.leftShoulder].x + landmarks[BLAZE_INDICES.rightShoulder].x) / 2
          const midHipX =
            (landmarks[BLAZE_INDICES.leftHip].x + landmarks[BLAZE_INDICES.rightHip].x) / 2
          const dy = midHipY - midShoulderY
          const dx = midHipX - midShoulderX
          if (dy <= 0.001) {
            return null
          }
          return (Math.atan2(Math.abs(dx), dy) * 180) / Math.PI
        })()

  if (leanDeg == null) {
    return
  }

  const allowedLean =
    phase === 'descending' || phase === 'bottom'
      ? thresholds.maxTorsoForwardDeg + 12
      : thresholds.maxTorsoForwardDeg
  if (leanDeg <= allowedLean) {
    return
  }

  issues.push({
    issueId: 'torso_forward_lean',
    bodyRegion: 'torso',
    severity: leanDeg > allowedLean + 10 ? 'medium' : 'low',
    confidence: clamp01(0.4 + (leanDeg - allowedLean) / 35),
    affectedLandmarks: ['leftShoulder', 'rightShoulder', 'leftHip', 'rightHip'],
    correctionText: FORM_COACHING_LINES.torso_forward_lean,
    isReliable: true,
    isPersistent: false,
  })
}

function maybeAddHeel(issues, landmarks, side, thresholds, phaseActive) {
  if (!phaseActive) {
    return
  }
  const heelIdx = side === 'left' ? BLAZE_INDICES.leftHeel : BLAZE_INDICES.rightHeel
  const ankleIdx = side === 'left' ? BLAZE_INDICES.leftAnkle : BLAZE_INDICES.rightAnkle
  if (
    !isReliableIndex(landmarks, heelIdx, thresholds.visibilityMin) ||
    !isReliableIndex(landmarks, ankleIdx, thresholds.visibilityMin)
  ) {
    return
  }
  const heel = landmarks[heelIdx]
  const ankle = landmarks[ankleIdx]
  if (heel.y < ankle.y - thresholds.heelLiftTolerance) {
    issues.push({
      issueId: `heel_lift_${side}`,
      bodyRegion: 'feet',
      severity: 'low',
      confidence: 0.56,
      affectedLandmarks: [side === 'left' ? 'leftHeel' : 'rightHeel', side === 'left' ? 'leftAnkle' : 'rightAnkle'],
      correctionText: FORM_COACHING_LINES[`heel_lift_${side}`],
      isReliable: true,
      isPersistent: false,
    })
  }
}

function maybeAddAsymmetry(issues, angles, thresholds) {
  if (angles.leftKneeAngle == null || angles.rightKneeAngle == null) {
    return
  }
  if (!angles.reliable.leftKnee || !angles.reliable.rightKnee) {
    return
  }
  const diff = Math.abs(angles.leftKneeAngle - angles.rightKneeAngle)
  if (diff <= thresholds.maxKneeAsymmetryDeg) {
    return
  }
  issues.push({
    issueId: 'knee_asymmetry',
    bodyRegion: 'knees',
    severity: 'low',
    confidence: clamp01(0.4 + diff / 40),
    affectedLandmarks: ['leftKnee', 'rightKnee', 'leftHip', 'rightHip'],
    correctionText: FORM_COACHING_LINES.knee_asymmetry,
    isReliable: true,
    isPersistent: false,
  })
}

function maybeAddStance(issues, landmarks, thresholds, smoothedRatio) {
  if (smoothedRatio == null) {
    return
  }
  if (
    !isReliableIndex(landmarks, BLAZE_INDICES.leftAnkle, thresholds.visibilityMin) ||
    !isReliableIndex(landmarks, BLAZE_INDICES.rightAnkle, thresholds.visibilityMin) ||
    !isReliableIndex(landmarks, BLAZE_INDICES.leftShoulder, thresholds.visibilityMin) ||
    !isReliableIndex(landmarks, BLAZE_INDICES.rightShoulder, thresholds.visibilityMin)
  ) {
    return
  }
  const ankleSpan = Math.abs(
    landmarks[BLAZE_INDICES.leftAnkle].x - landmarks[BLAZE_INDICES.rightAnkle].x,
  )
  if (ankleSpan < thresholds.minAnkleSpanForStance) {
    return
  }

  if (smoothedRatio < thresholds.stanceRatioNarrowEnter) {
    issues.push({
      issueId: 'stance_too_narrow',
      bodyRegion: 'feet',
      severity: 'medium',
      confidence: clamp01(0.5 + (thresholds.stanceRatioNarrowEnter - smoothedRatio) * 2),
      affectedLandmarks: ['leftAnkle', 'rightAnkle', 'leftFoot', 'rightFoot'],
      correctionText: FORM_COACHING_LINES.stance_too_narrow,
      isReliable: true,
      isPersistent: false,
    })
    return
  }

  if (smoothedRatio > thresholds.stanceRatioWideEnter) {
    issues.push({
      issueId: 'stance_too_wide',
      bodyRegion: 'feet',
      severity: 'low',
      confidence: clamp01(0.48 + (smoothedRatio - thresholds.stanceRatioWideEnter) * 1.2),
      affectedLandmarks: ['leftAnkle', 'rightAnkle', 'leftFoot', 'rightFoot'],
      correctionText: FORM_COACHING_LINES.stance_too_wide,
      isReliable: true,
      isPersistent: false,
    })
  }
}

function maybeAddArms(issues, landmarks, thresholds, armAsymmetryY) {
  const leftW = isReliableIndex(landmarks, BLAZE_INDICES.leftWrist, thresholds.visibilityMin)
  const rightW = isReliableIndex(landmarks, BLAZE_INDICES.rightWrist, thresholds.visibilityMin)
  const leftE = isReliableIndex(landmarks, BLAZE_INDICES.leftElbow, thresholds.visibilityMin)
  const rightE = isReliableIndex(landmarks, BLAZE_INDICES.rightElbow, thresholds.visibilityMin)

  if (!leftW && !rightW) {
    return
  }
  if ((leftW || leftE) && !(rightW || rightE)) {
    issues.push({
      issueId: 'arms_not_visible',
      bodyRegion: 'arms',
      severity: 'low',
      confidence: 0.5,
      affectedLandmarks: ['rightWrist', 'rightElbow'],
      correctionText: FORM_COACHING_LINES.arms_not_visible,
      isReliable: true,
      isPersistent: false,
    })
    return
  }
  if ((rightW || rightE) && !(leftW || leftE)) {
    issues.push({
      issueId: 'arms_not_visible',
      bodyRegion: 'arms',
      severity: 'low',
      confidence: 0.5,
      affectedLandmarks: ['leftWrist', 'leftElbow'],
      correctionText: FORM_COACHING_LINES.arms_not_visible,
      isReliable: true,
      isPersistent: false,
    })
    return
  }

  if (armAsymmetryY != null && armAsymmetryY >= thresholds.armAsymmetryEnter) {
    issues.push({
      issueId: 'arms_asymmetry',
      bodyRegion: 'arms',
      severity: 'low',
      confidence: clamp01(0.46 + armAsymmetryY * 4),
      affectedLandmarks: ['leftWrist', 'rightWrist', 'leftElbow', 'rightElbow'],
      correctionText: FORM_COACHING_LINES.arms_asymmetry,
      isReliable: leftW && rightW,
      isPersistent: false,
    })
  }
}

function maybeAddWeightShift(issues, weightShiftX, thresholds) {
  if (weightShiftX == null) {
    return
  }
  if (Math.abs(weightShiftX) < thresholds.weightShiftEnter) {
    return
  }
  issues.push({
    issueId: 'weight_shift',
    bodyRegion: 'hips',
    severity: 'low',
    confidence: clamp01(0.44 + Math.abs(weightShiftX) * 5),
    affectedLandmarks: ['leftHip', 'rightHip', 'leftAnkle', 'rightAnkle'],
    correctionText: FORM_COACHING_LINES.weight_shift,
    isReliable: true,
    isPersistent: false,
  })
}

function buildSummary(report) {
  if (report.cameraRepositionNeeded) {
    return report.summary
  }
  if (!report.depthReached) {
    return 'Squat depth was shallow for this attempt — sit a bit lower if comfortable.'
  }
  if (report.issues.length === 0) {
    return 'Good form on this rep for what the camera can see.'
  }
  return report.issues[0].correctionText
}

function clamp01(value) {
  return Math.max(0, Math.min(1, value))
}

export function createFormIssueTracker(options = {}) {
  const confirmMs = options.confirmMs ?? DEFAULT_SQUAT_FORM_THRESHOLDS.issueConfirmMs
  const releaseMs = options.releaseMs ?? DEFAULT_SQUAT_FORM_THRESHOLDS.issueReleaseMs
  const clearHoldMs = options.clearHoldMs ?? DEFAULT_SQUAT_FORM_THRESHOLDS.issueClearHoldMs
  const confidenceMin = options.confidenceMin ?? DEFAULT_SQUAT_FORM_THRESHOLDS.issueConfidenceMin

  /** @type {Map<string, { since: number, last: number, clearedAt: number|null, peakConfidence: number, issue: FormIssue }>} */
  const active = new Map()

  function update(frameIssues, timestampMs) {
    const seen = new Set()
    for (const raw of frameIssues) {
      const issue = normalizeIssue(raw)
      if (!issue.isReliable || issue.confidence < confidenceMin) {
        continue
      }
      seen.add(issue.issueId)
      const prev = active.get(issue.issueId)
      if (!prev) {
        active.set(issue.issueId, {
          since: timestampMs,
          last: timestampMs,
          clearedAt: null,
          peakConfidence: issue.confidence,
          issue: { ...issue, firstDetectedAt: timestampMs, lastDetectedAt: timestampMs },
        })
      } else {
        prev.last = timestampMs
        prev.clearedAt = null
        prev.peakConfidence = Math.max(prev.peakConfidence, issue.confidence)
        prev.issue = {
          ...issue,
          firstDetectedAt: prev.issue.firstDetectedAt ?? prev.since,
          lastDetectedAt: timestampMs,
        }
      }
    }

    for (const [id, entry] of active.entries()) {
      if (!seen.has(id)) {
        if (entry.clearedAt == null) {
          entry.clearedAt = timestampMs
        }
        if (timestampMs - entry.clearedAt > releaseMs + clearHoldMs) {
          active.delete(id)
        }
      }
    }
  }

  function getConfirmedIssues(timestampMs) {
    const confirmed = []
    for (const entry of active.values()) {
      const heldLongEnough = timestampMs - entry.since >= confirmMs
      if (entry.clearedAt != null) {
        const sinceClear = timestampMs - entry.clearedAt
        if (sinceClear < clearHoldMs && heldLongEnough) {
          confirmed.push({
            ...entry.issue,
            isPersistent: true,
          })
        }
        continue
      }
      if (heldLongEnough) {
        confirmed.push({
          ...entry.issue,
          isPersistent: true,
        })
      }
    }
    confirmed.sort((a, b) => {
      const severityScore = (s) => (s === 'medium' ? 2 : s === 'high' ? 3 : 1)
      return severityScore(b.severity) - severityScore(a.severity) || b.confidence - a.confidence
    })
    return confirmed
  }

  function getTopConfirmedIssue(timestampMs) {
    return getConfirmedIssues(timestampMs)[0] ?? null
  }

  function isIssueImproving(timestampMs) {
    for (const entry of active.values()) {
      if (entry.clearedAt != null) {
        continue
      }
      if (timestampMs - entry.last < 120) {
        continue
      }
      if (entry.issue.confidence < entry.peakConfidence * 0.82) {
        return true
      }
    }
    return false
  }

  function reset() {
    active.clear()
  }

  return { update, getConfirmedIssues, getTopConfirmedIssue, isIssueImproving, reset }
}

export function affectedLandmarkIndices(issues) {
  const indices = new Set()
  for (const issue of issues) {
    for (const name of issue.affectedLandmarks ?? []) {
      const index = LANDMARK_NAME_TO_INDEX[name]
      if (typeof index === 'number') {
        indices.add(index)
      }
    }
  }
  return indices
}

export function summarizePracticeAssessment(practiceReports) {
  const adequate = practiceReports.filter((r) => r.trackingAdequate)
  const allIssueIds = adequate.flatMap((r) => r.issues.map((i) => i.issueId ?? ''))
  const counts = {}
  for (const id of allIssueIds) {
    if (!id) {
      continue
    }
    counts[id] = (counts[id] ?? 0) + 1
  }
  const persisted = Object.entries(counts)
    .filter(([, n]) => n >= 2)
    .map(([id]) => id)
  const corrected = Object.entries(counts)
    .filter(([, n]) => n === 1)
    .map(([id]) => id)

  return {
    goodPosture: adequate.length > 0 && persisted.length === 0 && adequate.some((r) => r.depthReached),
    issuesCorrected: corrected,
    issuesPersisting: persisted,
    cameraRepositionNeeded: practiceReports.some((r) => r.cameraRepositionNeeded),
    narrative:
      adequate.length === 0
        ? 'Reposition the camera so your full lower body stays visible for practice.'
        : persisted.length === 0
          ? 'Nice work — practice form looks solid. Official sets can begin.'
          : 'Keep working on the noted items during official sets.',
  }
}

export { POSE_VISIBILITY_MIN }