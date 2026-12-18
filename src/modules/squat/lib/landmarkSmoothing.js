/**
 * Exponential moving average (EMA) smoothing for BlazePose landmarks.
 *
 * Frame-rate aware alpha: alpha = 1 - exp(-dt / tauMs)
 * smoothed = alpha * current + (1 - alpha) * previous
 *
 * @module landmarkSmoothing
 */

import { getLandmarkScore, POSE_VISIBILITY_MIN } from './poseConfig.js'

export const DEFAULT_EMA_OPTIONS = {
  landmarkCount: 33,
  visibilityMin: POSE_VISIBILITY_MIN,
  /** Time constant (ms). Lower = less lag, more jitter. */
  tauMs: 90,
  minDtMs: 8,
  maxDtMs: 120,
}

/**
 * @typedef {Object} EmaOptions
 * @property {number} [landmarkCount]
 * @property {number} [visibilityMin]
 * @property {number} [tauMs]
 * @property {number} [minDtMs]
 * @property {number} [maxDtMs]
 */

/**
 * @param {EmaOptions} [options]
 */
export function createLandmarkSmoother(options = {}) {
  const opts = { ...DEFAULT_EMA_OPTIONS, ...options }
  const count = opts.landmarkCount

  /** @type {Array<{ x: number|null, y: number|null, z: number|null, initialized: boolean }>} */
  const states = Array.from({ length: count }, () => ({
    x: null,
    y: null,
    z: null,
    initialized: false,
  }))

  let lastTimestampMs = null

  /** @type {Array<{ x: number, y: number, z: number, visibility?: number, presence?: number }>} */
  const output = Array.from({ length: count }, () => ({
    x: 0,
    y: 0,
    z: 0,
  }))

  /**
   * @param {{ x?: number, y?: number, visibility?: number, presence?: number }|null|undefined} landmark
   */
  function isReliableObservation(landmark) {
    if (!landmark) {
      return false
    }
    if (getLandmarkScore(landmark) < opts.visibilityMin) {
      return false
    }
    return Number.isFinite(landmark.x) && Number.isFinite(landmark.y)
  }

  /**
   * @param {number} dtMs
   */
  function computeAlpha(dtMs) {
    const dt = Math.min(opts.maxDtMs, Math.max(opts.minDtMs, dtMs))
    return 1 - Math.exp(-dt / opts.tauMs)
  }

  function reset() {
    for (const state of states) {
      state.x = null
      state.y = null
      state.z = null
      state.initialized = false
    }
    lastTimestampMs = null
  }

  /**
   * @param {Array<{ x?: number, y?: number, z?: number, visibility?: number, presence?: number }>|null|undefined} pose
   * @param {number} timestampMs
   * @returns {typeof output}
   */
  function update(pose, timestampMs) {
    if (!Array.isArray(pose) || pose.length === 0) {
      return output
    }

    let alpha = 1
    if (lastTimestampMs !== null && Number.isFinite(timestampMs)) {
      alpha = computeAlpha(timestampMs - lastTimestampMs)
    }
    if (Number.isFinite(timestampMs)) {
      lastTimestampMs = timestampMs
    }

    const limit = Math.min(pose.length, count)
    for (let index = 0; index < limit; index += 1) {
      const raw = pose[index]
      const out = output[index]
      const state = states[index]

      out.visibility = raw?.visibility
      out.presence = raw?.presence

      if (!isReliableObservation(raw)) {
        if (state.initialized && state.x !== null && state.y !== null) {
          out.x = state.x
          out.y = state.y
          out.z = state.z ?? 0
        } else {
          out.x = Number.isFinite(raw?.x) ? raw.x : 0
          out.y = Number.isFinite(raw?.y) ? raw.y : 0
          out.z = Number.isFinite(raw?.z) ? raw.z : 0
        }
        continue
      }

      const currentZ = Number.isFinite(raw.z) ? raw.z : (state.z ?? 0)

      if (!state.initialized || state.x === null || state.y === null) {
        state.x = raw.x
        state.y = raw.y
        state.z = currentZ
        state.initialized = true
        out.x = raw.x
        out.y = raw.y
        out.z = currentZ
        continue
      }

      state.x = alpha * raw.x + (1 - alpha) * state.x
      state.y = alpha * raw.y + (1 - alpha) * state.y
      state.z = alpha * currentZ + (1 - alpha) * (state.z ?? currentZ)
      out.x = state.x
      out.y = state.y
      out.z = state.z
    }

    return output
  }

  return { update, reset }
}