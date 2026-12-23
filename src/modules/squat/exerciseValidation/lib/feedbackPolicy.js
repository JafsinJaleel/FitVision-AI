/**
 * Cooldown and copy for exercise validation feedback.
 *
 * @module feedbackPolicy
 */

import { EXERCISE_VALIDATION_CONFIG as CFG, VALIDATION_REJECT_CODE } from '../config/exerciseValidationConfig.js'

/**
 * @typedef {import('./squatIntentClassifier.js').SquatClassificationResult} SquatClassificationResult
 */

/**
 * @returns {{ shouldEmit: (result: SquatClassificationResult, timestampMs: number) => boolean, reset: () => void }}
 */
export function createValidationFeedbackPolicy() {
  let lastEmittedAtMs = 0
  /** @type {string|null} */
  let lastLabel = null

  function shouldEmit(result, timestampMs) {
    if (!result.userMessage || result.label === 'idle') {
      return false
    }
    if (result.label === 'squat_valid') {
      return true
    }
    const sameLabel = result.label === lastLabel
    const cooldown = result.label === 'ambiguous' ? CFG.feedbackCooldownMs : CFG.rejectionCooldownMs
    if (sameLabel && timestampMs - lastEmittedAtMs < cooldown) {
      return false
    }
    lastLabel = result.label
    lastEmittedAtMs = timestampMs
    return true
  }

  function reset() {
    lastEmittedAtMs = 0
    lastLabel = null
  }

  return { shouldEmit, reset }
}

/**
 * @param {SquatClassificationResult} result
 */
export function validationRepRejectPayload(result) {
  return {
    message: result.userMessage,
    code: VALIDATION_REJECT_CODE,
    detail: result.reasons.join(','),
    label: result.label,
    confidence: result.confidence,
  }
}