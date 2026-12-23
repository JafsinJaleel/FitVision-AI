/**
 * Official rep acceptance rules (movement cycle + form).
 *
 * @module squatRepValidation
 */

import { DEFAULT_SQUAT_FORM_THRESHOLDS } from './squatFormConfig.js'

/** @typedef {import('./squatFormAnalyzer.js').SquatFormRepReport} SquatFormRepReport */

/**
 * @param {SquatFormRepReport} formReport
 * @param {{ fsmDepthAchieved?: boolean, exerciseValidated?: boolean, depthAchieved?: boolean, exerciseValidationMessage?: string }} [meta]
 */
export function validateOfficialRep(formReport, meta = {}) {
  if (meta.exerciseValidated !== true) {
    return {
      accepted: false,
      code: 'exercise_validation',
      message:
        meta.exerciseValidationMessage ||
        'Rep not counted — movement was not verified as a squat.',
    }
  }

  if (!formReport.trackingAdequate || formReport.cameraRepositionNeeded) {
    return {
      accepted: false,
      code: 'tracking',
      message: formReport.summary || 'Tracking was insufficient for an official rep.',
    }
  }

  const depthOk =
    formReport.depthReached || meta.depthAchieved === true || meta.fsmDepthAchieved === true
  if (!depthOk) {
    return {
      accepted: false,
      code: 'depth',
      message: 'Rep not counted — squat did not reach enough depth.',
    }
  }

  const blocking = formReport.issues.filter(
    (issue) =>
      (issue.isReliable ?? issue.measurable) &&
      issue.severity === 'high' &&
      issue.confidence >= DEFAULT_SQUAT_FORM_THRESHOLDS.blockingConfidenceMin,
  )
  if (blocking.length > 0) {
    return {
      accepted: false,
      code: blocking[0].issueId ?? blocking[0].id,
      message: blocking[0].correctionText ?? blocking[0].correction,
    }
  }

  const medium = formReport.issues.filter(
    (issue) =>
      (issue.isReliable ?? issue.measurable) &&
      issue.severity === 'medium' &&
      issue.confidence >= DEFAULT_SQUAT_FORM_THRESHOLDS.blockingConfidenceMin,
  )
  if (medium.length > 0) {
    return {
      accepted: false,
      code: medium[0].issueId ?? medium[0].id,
      message: medium[0].correctionText ?? medium[0].correction,
    }
  }

  return { accepted: true, code: 'ok', message: 'Good rep.' }
}

/**
 * Practice reps record only when exercise validation accepted the cycle.
 *
 * @param {SquatFormRepReport} formReport
 * @param {{ exerciseValidated?: boolean, exerciseValidationMessage?: string }} [meta]
 */
export function validatePracticeRep(formReport, meta = {}) {
  if (meta.exerciseValidated !== true) {
    return {
      accepted: false,
      code: 'exercise_validation',
      message:
        meta.exerciseValidationMessage ||
        'Practice rep not counted — movement was not verified as a squat.',
    }
  }

  if (formReport.cameraRepositionNeeded && !formReport.trackingAdequate) {
    return {
      accepted: false,
      code: 'camera',
      message: formReport.summary,
    }
  }
  return { accepted: true, code: 'practice', message: formReport.summary }
}