/**
 * Temporal live activity classification from rolling pose samples.
 *
 * @module activityStateMonitor
 */

import { ACTIVITY_STATES, ACTIVITY_MONITOR_CONFIG as CFG } from '../config/activityVoiceConfig.js'
import { summarizeBodyMotionWindow } from './activityKinematics.js'

/** @typedef {typeof ACTIVITY_STATES[keyof typeof ACTIVITY_STATES]} ActivityState */

/**
 * @typedef {Object} ActivitySample
 * @property {number} timestampMs
 * @property {boolean} trackingReliable
 * @property {string} movementPhase
 * @property {number|null} flexionKneeAngle
 * @property {number|null} leftKneeAngle
 * @property {number|null} rightKneeAngle
 * @property {number|null} hipMidY
 * @property {number} motionScore
 * @property {number} viewConfidence
 * @property {string} view
 * @property {number} [upperBodyMotion]
 * @property {number} [lowerBodyMotion]
 * @property {number} [torsoMotion]
 * @property {number|null} [wristY]
 */

/**
 * @returns {{
 *   push: (sample: ActivitySample) => void,
 *   getState: () => ActivityState,
 *   getMotionScore: () => number,
 *   reset: () => void,
 * }}
 */
export function createActivityStateMonitor(config = {}) {
  const merged = { ...CFG, ...config }
  /** @type {ActivitySample[]} */
  let samples = []
  /** @type {ActivityState} */
  let committedState = ACTIVITY_STATES.idle
  /** @type {ActivityState} */
  let candidateState = ACTIVITY_STATES.idle
  let candidateCount = 0
  let trackingLostStreak = 0

  function reset() {
    samples = []
    committedState = ACTIVITY_STATES.idle
    candidateState = ACTIVITY_STATES.idle
    candidateCount = 0
    trackingLostStreak = 0
  }

  /**
   * @param {ActivitySample} sample
   */
  function push(sample) {
    samples.push(sample)
    if (samples.length > merged.sampleWindowSize) {
      samples.shift()
    }

    const next = classifyInstant(sample, samples)
    const required =
      committedState === ACTIVITY_STATES.idle && next !== ACTIVITY_STATES.idle
        ? merged.exitIdleHysteresisFrames
        : merged.enterHysteresisFrames

    if (next === candidateState) {
      candidateCount += 1
    } else {
      candidateState = next
      candidateCount = 1
    }

    if (candidateCount >= required) {
      committedState = candidateState
    }
  }

  function getState() {
    return committedState
  }

  function getMotionScore() {
    if (samples.length < 2) {
      return 0
    }
    return average(samples.map((s) => s.motionScore))
  }

  /** Read-only snapshot for development diagnostics (does not affect classification). */
  function getDebugSnapshot() {
    return {
      committedState,
      candidateState,
      candidateCount,
      motionScore: getMotionScore(),
      sampleCount: samples.length,
      trackingLostStreak,
      view: samples[samples.length - 1]?.view ?? null,
      viewConfidence: samples[samples.length - 1]?.viewConfidence ?? null,
    }
  }

  /**
   * @param {ActivitySample} sample
   * @param {ActivitySample[]} window
   * @returns {ActivityState}
   */
  function classifyInstant(sample, window) {
    if (!sample.trackingReliable) {
      trackingLostStreak += 1
      if (trackingLostStreak >= 5) {
        return ACTIVITY_STATES.tracking_lost
      }
      if (window.length < merged.minSamplesToClassify) {
        return ACTIVITY_STATES.ambiguous
      }
    } else {
      trackingLostStreak = 0
    }

    if (window.length < merged.minSamplesToClassify) {
      return sample.trackingReliable ? ACTIVITY_STATES.ambiguous : ACTIVITY_STATES.tracking_lost
    }

    const motion = average(window.map((s) => s.motionScore))
    const flexionRange = rangeOf(window, (s) => s.flexionKneeAngle)
    const kneeDelta =
      flexionRange.min != null && flexionRange.max != null
        ? flexionRange.max - flexionRange.min
        : 0
    const maxAsym = maxAsymmetry(window)
    const phase = sample.movementPhase
    const squatPhase =
      phase === 'descending' || phase === 'bottom' || phase === 'ascending'
    const bodyMotion = summarizeBodyMotionWindow(window)

    if (
      sample.viewConfidence < merged.viewConfidenceAmbiguous &&
      sample.view === 'unknown' &&
      motion > merged.idleMotionScoreMax
    ) {
      return ACTIVITY_STATES.ambiguous
    }

    if (motion <= merged.idleMotionScoreMax && !squatPhase) {
      return ACTIVITY_STATES.idle
    }

    if (squatPhase) {
      const peakFlex = kneeDelta
      if (peakFlex >= merged.kneeFlexionSquatMinDeg * 0.7) {
        if (flexionRange.min != null && flexionRange.min > 118 && phase === 'ascending') {
          return ACTIVITY_STATES.squat_incomplete
        }
        return ACTIVITY_STATES.squat_valid
      }
      if (peakFlex >= merged.kneeFlexionSquatMinDeg * 0.35) {
        return ACTIVITY_STATES.squat_incomplete
      }
    }

    const armDominant =
      !squatPhase &&
      kneeDelta < merged.partialKneeFlexionMaxDeg &&
      bodyMotion.upper >= merged.partialUpperMotionMin &&
      (bodyMotion.lower <= merged.partialLowerMotionMax ||
        bodyMotion.wristYRange >= merged.partialWristRangeMin)

    if (armDominant) {
      return ACTIVITY_STATES.partial_activity
    }

    const hipDelta = hipAngleProxyDelta(window)
    if (
      hipDelta >= merged.hingeHipDeltaDeg &&
      kneeDelta <= merged.hingeKneeDeltaMaxDeg
    ) {
      return ACTIVITY_STATES.other_activity
    }
    if (maxAsym >= merged.lungeAsymmetryDeg) {
      return ACTIVITY_STATES.other_activity
    }

    if (!squatPhase && motion >= merged.otherActivityMotionMin) {
      const bilateralSquatLike = kneeDelta >= merged.kneeFlexionSquatMinDeg * 0.55
      if (bilateralSquatLike) {
        return ACTIVITY_STATES.ambiguous
      }
      if (bodyMotion.lower >= merged.otherLowerBodyMotionMin) {
        return ACTIVITY_STATES.other_activity
      }
      return ACTIVITY_STATES.ambiguous
    }

    if (motion > merged.idleMotionScoreMax) {
      return ACTIVITY_STATES.ambiguous
    }

    return ACTIVITY_STATES.idle
  }

  return { push, getState, getMotionScore, getDebugSnapshot, reset }
}

function average(nums) {
  if (!nums.length) {
    return 0
  }
  return nums.reduce((s, v) => s + v, 0) / nums.length
}

function rangeOf(window, pick) {
  let min = null
  let max = null
  for (const s of window) {
    const v = pick(s)
    if (v == null || !Number.isFinite(v)) {
      continue
    }
    min = min == null ? v : Math.min(min, v)
    max = max == null ? v : Math.max(max, v)
  }
  return { min, max }
}

function maxAsymmetry(window) {
  let max = 0
  for (const s of window) {
    if (s.leftKneeAngle == null || s.rightKneeAngle == null) {
      continue
    }
    max = Math.max(max, Math.abs(s.leftKneeAngle - s.rightKneeAngle))
  }
  return max
}

function hipAngleProxyDelta(window) {
  const ys = window.map((s) => s.hipMidY).filter((y) => y != null && Number.isFinite(y))
  if (ys.length < 3) {
    return 0
  }
  const span = Math.max(...ys) - Math.min(...ys)
  return span * 180
}