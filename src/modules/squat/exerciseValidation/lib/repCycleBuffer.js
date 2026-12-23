/**
 * Rolling samples for one FSM rep attempt.
 *
 * @module repCycleBuffer
 */

/**
 * @typedef {import('../../lib/squatLandmarks.js').SquatLandmarkSnapshot} SquatLandmarkSnapshot
 */

/**
 * @typedef {Object} RepCycleSample
 * @property {number} timestampMs
 * @property {string} phase
 * @property {SquatLandmarkSnapshot|null} snapshot
 * @property {ReturnType<import('../../lib/squatAngles.js').computeSquatAnglesFromSnapshot>} rawAngles
 * @property {import('../../lib/squatMovementSignals.js').SquatMovementSignals|null} movementSignals
 * @property {{ view: string, confidence: number, strategy?: string }} viewState
 */

/**
 * @returns {{ push: Function, reset: Function, beginCycle: Function, endCycle: Function, getEvidence: Function, isActive: () => boolean }}
 */
export function createRepCycleBuffer() {
  /** @type {RepCycleSample[]} */
  let samples = []
  let cycleActive = false
  let cycleStartedAtMs = null
  /** @type {string[]} */
  let phasesSeen = []

  function notePhase(phase) {
    if (!phase) {
      return
    }
    const last = phasesSeen[phasesSeen.length - 1]
    if (last !== phase) {
      phasesSeen.push(phase)
    }
  }

  function beginCycle(timestampMs, phase) {
    cycleActive = true
    cycleStartedAtMs = timestampMs
    samples = []
    phasesSeen = []
    notePhase(phase)
  }

  function endCycle() {
    cycleActive = false
    cycleStartedAtMs = null
  }

  function reset() {
    samples = []
    phasesSeen = []
    cycleActive = false
    cycleStartedAtMs = null
  }

  /**
   * @param {Omit<RepCycleSample, 'timestampMs'> & { timestampMs: number }} sample
   */
  function push(sample) {
    if (!cycleActive) {
      return
    }
    notePhase(sample.phase)
    samples.push(sample)
    const maxSamples = 360
    if (samples.length > maxSamples) {
      samples.shift()
    }
  }

  function isActive() {
    return cycleActive
  }

  /** Read-only cycle progress for dev diagnostics. */
  function getDebugSnapshot() {
    return {
      active: cycleActive,
      phasesSeen: [...phasesSeen],
      sampleCount: samples.length,
    }
  }

  function getEvidence(fsmDiagnostics, depthFlags) {
    const durationMs =
      samples.length >= 2
        ? samples[samples.length - 1].timestampMs - samples[0].timestampMs
        : cycleStartedAtMs != null && samples.length > 0
          ? samples[samples.length - 1].timestampMs - cycleStartedAtMs
          : 0

    return {
      samples: [...samples],
      phasesSeen: [...phasesSeen],
      durationMs,
      fsmDiagnostics,
      depthFlags,
    }
  }

  return {
    push,
    reset,
    beginCycle,
    endCycle,
    getEvidence,
    isActive,
    getDebugSnapshot,
    notePhase,
  }
}