/**
 * Per-joint position EMA for the avatar debug skeleton.
 *
 * @module positionSmoothing
 */

import { AVATAR_SMOOTHING_CONFIG } from '../config/avatarSmoothingConfig.js'

/**
 * @typedef {Object} SmoothingState
 * @property {Float32Array} pos
 * @property {Float32Array} lastGood
 * @property {Uint8Array} visible
 * @property {Float32Array} lastSeenMs
 * @property {boolean} initialized
 */

/**
 * @param {Partial<typeof AVATAR_SMOOTHING_CONFIG>} [overrides]
 */
export function createPositionSmoothingState(overrides = {}) {
  const cfg = { ...AVATAR_SMOOTHING_CONFIG, ...overrides }
  const n = cfg.landmarkCount
  return {
    pos: new Float32Array(n * 3),
    lastGood: new Float32Array(n * 3),
    visible: new Uint8Array(n),
    lastSeenMs: new Float32Array(n),
    initialized: false,
    lastTimestampMs: null,
    cfg,
  }
}

/**
 * @param {number} dtMs
 * @param {typeof AVATAR_SMOOTHING_CONFIG} cfg
 */
function alphaFromDt(dtMs, cfg) {
  const dt = Math.min(cfg.maxDtMs, Math.max(cfg.minDtMs, dtMs))
  return 1 - Math.exp(-dt / cfg.tauMs)
}

/**
 * @param {SmoothingState} state
 * @param {Float32Array} targets length landmarkCount * 3
 * @param {Uint8Array} reliable length landmarkCount
 * @param {number} timestampMs
 */
export function updateSmoothedPositions(state, targets, reliable, timestampMs) {
  const { cfg } = state
  const n = cfg.landmarkCount
  let dtMs = cfg.minDtMs
  if (state.lastTimestampMs != null && Number.isFinite(timestampMs)) {
    dtMs = timestampMs - state.lastTimestampMs
  }
  if (Number.isFinite(timestampMs)) {
    state.lastTimestampMs = timestampMs
  }
  const alpha = alphaFromDt(dtMs, cfg)

  let any = false
  for (let i = 0; i < n; i += 1) {
    const i3 = i * 3
    const ok = reliable[i] === 1
    state.visible[i] = ok ? 1 : 0

    if (ok) {
      any = true
      state.lastSeenMs[i] = timestampMs
      for (let k = 0; k < 3; k += 1) {
        const t = targets[i3 + k]
        if (!state.initialized) {
          state.pos[i3 + k] = t
          state.lastGood[i3 + k] = t
        } else {
          const prev = state.pos[i3 + k]
          state.pos[i3 + k] = prev + alpha * (t - prev)
          state.lastGood[i3 + k] = state.pos[i3 + k]
        }
      }
    } else if (state.initialized && timestampMs - state.lastSeenMs[i] < cfg.holdMs) {
      for (let k = 0; k < 3; k += 1) {
        state.pos[i3 + k] = state.lastGood[i3 + k]
      }
    } else if (state.initialized) {
      for (let k = 0; k < 3; k += 1) {
        state.pos[i3 + k] = state.lastGood[i3 + k]
      }
    }
  }

  if (any) {
    state.initialized = true
  }
  return state.pos
}