/**
 * Extract kinematic features from a rep cycle buffer.
 *
 * @module squatKinematicFeatures
 */

import { assessSquatCameraView } from '../../lib/squatCameraView.js'
/**
 * @param {ReturnType<import('./repCycleBuffer.js').createRepCycleBuffer>['getEvidence'] extends (...args: infer A) => infer R ? (evidence: { samples: import('./repCycleBuffer.js').RepCycleSample[], phasesSeen: string[], durationMs: number, fsmDiagnostics: unknown, depthFlags: unknown }) => R : never} evidence
 */
export function extractSquatKinematicFeatures(evidence) {
  const { samples, phasesSeen, durationMs, depthFlags } = evidence

  const last = samples[samples.length - 1]
  const viewAssessment =
    last?.snapshot?.poseLandmarks != null
      ? assessSquatCameraView(last.snapshot.poseLandmarks)
      : { view: 'unknown', confidence: 0, availableChecks: [], label: '' }

  const view = last?.viewState?.view ?? viewAssessment.view
  const viewConfidence = Math.max(
    last?.viewState?.confidence ?? 0,
    viewAssessment.confidence ?? 0,
  )

  let minLeftKnee = null
  let minRightKnee = null
  let maxLeftKnee = null
  let maxRightKnee = null
  let ankleSpans = []
  let maxAsymmetry = 0
  let hipAngleDelta = 0
  let kneeAngleDelta = 0

  let minHipY = null
  let maxHipY = null
  let minKneeY = null
  let maxKneeY = null
  const wristYs = []

  for (const sample of samples) {
    const a = sample.rawAngles
    if (a.leftKneeAngle != null && a.reliable.leftKnee) {
      minLeftKnee = minLeftKnee == null ? a.leftKneeAngle : Math.min(minLeftKnee, a.leftKneeAngle)
      maxLeftKnee = maxLeftKnee == null ? a.leftKneeAngle : Math.max(maxLeftKnee, a.leftKneeAngle)
    }
    if (a.rightKneeAngle != null && a.reliable.rightKnee) {
      minRightKnee =
        minRightKnee == null ? a.rightKneeAngle : Math.min(minRightKnee, a.rightKneeAngle)
      maxRightKnee =
        maxRightKnee == null ? a.rightKneeAngle : Math.max(maxRightKnee, a.rightKneeAngle)
    }
    if (a.reliable.leftKnee && a.reliable.rightKnee && a.leftKneeAngle != null && a.rightKneeAngle != null) {
      maxAsymmetry = Math.max(maxAsymmetry, Math.abs(a.leftKneeAngle - a.rightKneeAngle))
    }

    const lm = sample.snapshot?.landmarks
    if (lm) {
      if (lm.leftHip?.y != null && lm.rightHip?.y != null) {
        const hy = (lm.leftHip.y + lm.rightHip.y) / 2
        minHipY = minHipY == null ? hy : Math.min(minHipY, hy)
        maxHipY = maxHipY == null ? hy : Math.max(maxHipY, hy)
      }
      if (lm.leftKnee?.y != null && lm.rightKnee?.y != null) {
        const ky = (lm.leftKnee.y + lm.rightKnee.y) / 2
        minKneeY = minKneeY == null ? ky : Math.min(minKneeY, ky)
        maxKneeY = maxKneeY == null ? ky : Math.max(maxKneeY, ky)
      }
      if (lm.leftAnkle?.x != null && lm.rightAnkle?.x != null) {
        ankleSpans.push(Math.abs(lm.leftAnkle.x - lm.rightAnkle.x))
      }
      if (lm.leftWrist?.y != null && lm.rightWrist?.y != null) {
        wristYs.push((lm.leftWrist.y + lm.rightWrist.y) / 2)
      }
    }

  }

  const wristYRange =
    wristYs.length >= 2 ? Math.max(...wristYs) - Math.min(...wristYs) : 0

  const flexionLeft =
    maxLeftKnee != null && minLeftKnee != null ? maxLeftKnee - minLeftKnee : null
  const flexionRight =
    maxRightKnee != null && minRightKnee != null ? maxRightKnee - minRightKnee : null

  const peakKneeFlexionDeg = Math.max(flexionLeft ?? 0, flexionRight ?? 0, 0)
  const minKneeAngleObserved = Math.min(
    minLeftKnee ?? Number.POSITIVE_INFINITY,
    minRightKnee ?? Number.POSITIVE_INFINITY,
  )
  const minKneeFinite = Number.isFinite(minKneeAngleObserved)
    ? minKneeAngleObserved
    : null

  if (samples.length >= 2) {
    const first = samples[0].rawAngles
    const deepest = samples.reduce((best, s) => {
      const f = s.rawAngles.flexionKneeAngle
      if (f == null) {
        return best
      }
      if (best == null) {
        return f
      }
      return Math.min(best, f)
    }, null)
    if (deepest != null && first.extensionKneeAngle != null) {
      kneeAngleDelta = first.extensionKneeAngle - deepest
    }
    const firstHip = avgHipAngle(samples[0].rawAngles)
    const minHip = samples.reduce((best, s) => {
      const h = avgHipAngle(s.rawAngles)
      if (h == null) {
        return best
      }
      return best == null ? h : Math.min(best, h)
    }, null)
    if (firstHip != null && minHip != null) {
      hipAngleDelta = firstHip - minHip
    }
  }

  const hipDropNorm = depthFlags?.maxHipDropObserved ?? 0
  const hipYRange = minHipY != null && maxHipY != null ? maxHipY - minHipY : 0
  const kneeYRange = minKneeY != null && maxKneeY != null ? maxKneeY - minKneeY : 0

  let ankleSpanJitter = 0
  if (ankleSpans.length >= 4) {
    const mean = ankleSpans.reduce((s, v) => s + v, 0) / ankleSpans.length
    if (mean > 0.001) {
      const variance =
        ankleSpans.reduce((s, v) => s + (v - mean) ** 2, 0) / ankleSpans.length
      ankleSpanJitter = Math.sqrt(variance) / mean
    }
  }

  const hasSequence = checkPhaseSequence(phasesSeen)

  return {
    frameCount: samples.length,
    durationMs,
    phasesSeen,
    hasSequence,
    view,
    viewConfidence,
    strategy: last?.viewState?.strategy ?? last?.movementSignals?.strategy ?? 'mixed',
    peakKneeFlexionDeg,
    minKneeAngleObserved: minKneeFinite,
    flexionLeft,
    flexionRight,
    maxAsymmetry,
    hipAngleDelta,
    kneeAngleDelta,
    hipDropNorm,
    hipYRange,
    kneeYRange,
    ankleSpanJitter,
    wristYRange,
    depthAchievedFsm: Boolean(depthFlags?.depthAchieved),
    hipDepthAchievedFsm: Boolean(depthFlags?.hipDepthAchieved),
  }
}

function avgHipAngle(angles) {
  if (angles.leftHipAngle != null && angles.rightHipAngle != null && angles.reliable.leftHip) {
    return (angles.leftHipAngle + angles.rightHipAngle) / 2
  }
  return angles.leftHipAngle ?? angles.rightHipAngle ?? null
}

function checkPhaseSequence(phasesSeen) {
  const hasBottom = phasesSeen.includes('bottom')
  const hasDesc = phasesSeen.includes('descending')
  const hasAsc = phasesSeen.includes('ascending')
  if (!hasDesc || !hasAsc) {
    return false
  }
  const di = phasesSeen.indexOf('descending')
  const ai = phasesSeen.indexOf('ascending')
  if (ai <= di) {
    return false
  }
  return hasBottom || hasDesc
}