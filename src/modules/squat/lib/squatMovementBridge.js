/** Movement phases for the future squat state machine (Stage B). */
export const SQUAT_MOVEMENT_PHASE = {
  idle: 'idle',
  standing: 'standing',
  descending: 'descending',
  bottom: 'bottom',
  ascending: 'ascending',
}

/**
 * @typedef {Object} SquatRepCounterState
 * @property {number} officialReps
 * @property {number} practiceReps
 * @property {number} currentSet
 */

/** @returns {SquatRepCounterState} */
export function createSquatRepCounterState() {
  return {
    officialReps: 0,
    practiceReps: 0,
    currentSet: 1,
  }
}

/**
 * @typedef {Object} SquatMovementListeners
 * @property {(phase: keyof typeof SQUAT_MOVEMENT_PHASE) => void} [onMovementPhase]
 * @property {(payload: { official: boolean, setReps?: number, totalReps?: number }) => void} [onRepRegistered]
 * @property {(payload: { message: string, code?: string }) => void} [onRepRejected]
 * @property {(payload: { message: string }) => void} [onFormFeedback]
 * @property {(payload: { issueId: string, message: string, priority?: boolean }) => void} [onFormCorrection]
 * @property {(phase: string) => void} [onWorkoutPhaseChange]
 * @property {(cue: { inhale?: boolean, exhale?: boolean, text?: string }) => void} [onBreathingCue]
 */

/**
 * Event sink for the squat analyzer; breathing coach will subscribe in Stage C.
 * @param {SquatMovementListeners} [listeners]
 */
export function createSquatMovementEventBridge(listeners = {}) {
  return {
    /** @param {keyof typeof SQUAT_MOVEMENT_PHASE} phase */
    emitMovementPhase(phase) {
      listeners.onMovementPhase?.(phase)
    },
    /** @param {{ official: boolean }} payload */
    emitRepRegistered(payload) {
      listeners.onRepRegistered?.(payload)
    },
    emitRepRejected(payload) {
      listeners.onRepRejected?.(payload)
    },
    emitFormFeedback(payload) {
      listeners.onFormFeedback?.(payload)
    },
    emitFormCorrection(payload) {
      listeners.onFormCorrection?.(payload)
    },
    emitWorkoutPhaseChange(phase) {
      listeners.onWorkoutPhaseChange?.(phase)
    },
    /** @param {{ inhale?: boolean, exhale?: boolean, text?: string }} cue */
    emitBreathingCue(cue) {
      listeners.onBreathingCue?.(cue)
    },
    register(next) {
      for (const [key, fn] of Object.entries(next)) {
        if (typeof fn !== 'function') {
          continue
        }
        const prev = listeners[key]
        if (typeof prev === 'function') {
          listeners[key] = (...args) => {
            prev(...args)
            fn(...args)
          }
        } else {
          listeners[key] = fn
        }
      }
    },
  }
}