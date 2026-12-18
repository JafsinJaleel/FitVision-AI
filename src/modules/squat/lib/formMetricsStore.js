/**
 * EMA smoothing for derived form measurements (per session).
 *
 * @module formMetricsStore
 */

/**
 * @param {{ tauMs?: number }} [options]
 */
export function createFormMetricsStore(options = {}) {
  const tauMs = options.tauMs ?? 120
  let lastTs = null
  /** @type {Record<string, number|null>} */
  const state = {
    stanceRatio: null,
    torsoLeanDeg: null,
    weightShiftX: null,
    armAsymmetryY: null,
  }

  function alpha(dtMs) {
    const dt = Math.max(8, Math.min(120, dtMs))
    return 1 - Math.exp(-dt / tauMs)
  }

  /**
   * @param {Record<string, number|null|undefined>} sample
   * @param {number} timestampMs
   */
  function update(sample, timestampMs) {
    const dt = lastTs == null ? 16 : timestampMs - lastTs
    lastTs = timestampMs
    const a = alpha(dt)

    for (const key of Object.keys(state)) {
      const raw = sample[key]
      if (typeof raw !== 'number' || !Number.isFinite(raw)) {
        continue
      }
      const prev = state[key]
      state[key] = prev == null ? raw : a * raw + (1 - a) * prev
    }
  }

  function reset() {
    lastTs = null
    for (const key of Object.keys(state)) {
      state[key] = null
    }
  }

  return {
    update,
    reset,
    get: () => ({ ...state }),
  }
}