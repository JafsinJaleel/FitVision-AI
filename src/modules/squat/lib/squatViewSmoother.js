/**
 * Smooth camera view labels to avoid rep baseline flicker.
 *
 * @module squatViewSmoother
 */

/** @typedef {import('./squatCameraView.js').SquatCameraViewKind} SquatCameraViewKind */

/**
 * @returns {{ update: (a: { view: SquatCameraViewKind, confidence: number }) => void, get: () => { view: SquatCameraViewKind, confidence: number }, reset: () => void }}
 */
export function createSquatViewSmoother() {
  /** @type {SquatCameraViewKind} */
  let view = 'unknown'
  let confidence = 0

  function update(assessment) {
    if (assessment.confidence >= confidence || assessment.view === view) {
      view = assessment.view
    }
    confidence = confidence * 0.65 + assessment.confidence * 0.35
  }

  function get() {
    return { view, confidence }
  }

  function reset() {
    view = 'unknown'
    confidence = 0
  }

  return { update, get, reset }
}