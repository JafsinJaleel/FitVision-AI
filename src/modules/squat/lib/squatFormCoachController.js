/**
 * Patient, event-based form voice controller (one correction at a time).
 *
 * @module squatFormCoachController
 */

import { DEFAULT_SQUAT_FORM_THRESHOLDS } from './squatFormConfig.js'
import { FORM_COACHING_LINES } from './squatFormAnalyzer.js'
import { pickCoachingMessage, validPhasesForIssue } from './squatPhaseVoice.js'

/** Higher number = speak first. */
export const ISSUE_SPEECH_PRIORITY = {
  camera_shoulders: 98,
  camera_angle_unclear: 97,
  camera_angle_unknown: 97,
  camera_angle_front: 92,
  camera_angle_side: 92,
  camera_angle_angle45: 92,
  camera_position: 96,
  torso_forward_lean: 90,
  knee_alignment_left: 85,
  knee_alignment_right: 85,
  stance_too_narrow: 80,
  stance_too_wide: 80,
  heel_lift_left: 70,
  heel_lift_right: 70,
  arms_asymmetry: 65,
  arms_not_visible: 60,
  weight_shift: 58,
  knee_asymmetry: 55,
  depth_shallow: 40,
  movement_unstable: 45,
}

const IMPROVED_LINE = "Good. That's better."

/**
 * @typedef {import('./squatFormAnalyzer.js').FormIssue} FormIssue
 */

/**
 * @param {Partial<typeof DEFAULT_SQUAT_FORM_THRESHOLDS>} [thresholdOverrides]
 */
export function createFormCoachController(thresholdOverrides = {}) {
  const thresholds = { ...DEFAULT_SQUAT_FORM_THRESHOLDS, ...thresholdOverrides }
  const minWaitMs = thresholds.coachMinWaitMs
  const correctGraceMs = thresholds.coachCorrectingGraceMs

  /** @type {string|null} */
  let activeIssueId = null
  let waitUntilMs = 0
  let repeatCount = 0
  let wasCorrecting = false

  function isCameraIssue(issue) {
    const id = issue.issueId ?? ''
    return id.startsWith('camera_') || id === 'camera_position'
  }

  /**
   * @param {FormIssue[]} confirmed
   * @param {string|null} activeId
   * @param {{ repActive?: boolean }} [opts]
   */
  function pickTopIssue(confirmed, activeId = null, opts = {}) {
    if (!confirmed.length) {
      return null
    }

    let pool = confirmed
    if (opts.repActive) {
      const posture = confirmed.filter((issue) => !isCameraIssue(issue))
      if (posture.length > 0) {
        pool = posture
      }
    }

    if (activeId) {
      const stillActive = pool.find((i) => i.issueId === activeId)
      if (stillActive) {
        return stillActive
      }
    }
    return [...pool].sort((a, b) => {
      const pa = ISSUE_SPEECH_PRIORITY[a.issueId] ?? 30
      const pb = ISSUE_SPEECH_PRIORITY[b.issueId] ?? 30
      if (pb !== pa) {
        return pb - pa
      }
      return b.confidence - a.confidence
    })[0]
  }

  function reset() {
    activeIssueId = null
    waitUntilMs = 0
    repeatCount = 0
    wasCorrecting = false
  }

  /**
   * @param {{
   *   timestampMs: number,
   *   trackingAdequate: boolean,
   *   coachingAllowed: boolean,
   *   confirmedIssues: FormIssue[],
   *   issueImproving?: boolean,
   *   movementPhase?: string,
   *   allowPosturePraise?: boolean,
   * }} input
   * @returns {{ type: 'correction'|'praise'|'silence', issueId?: string, message?: string, priority?: boolean, validPhases?: string[]|null, shortCue?: boolean }|null}
   */
  function tick(input) {
    const {
      timestampMs,
      trackingAdequate,
      coachingAllowed,
      confirmedIssues,
      issueImproving = false,
      movementPhase = 'standing',
      allowPosturePraise = true,
    } = input

    if (!coachingAllowed || !trackingAdequate) {
      return null
    }

    const repActive =
      movementPhase === 'descending' ||
      movementPhase === 'bottom' ||
      movementPhase === 'ascending'
    const top = pickTopIssue(confirmedIssues, activeIssueId, { repActive })

    if (!top) {
      if (activeIssueId && timestampMs >= waitUntilMs) {
        const prev = activeIssueId
        activeIssueId = null
        repeatCount = 0
        wasCorrecting = false
        if (prev !== 'posture_good' && allowPosturePraise) {
          return {
            type: 'praise',
            issueId: prev,
            message: IMPROVED_LINE,
            priority: false,
            shortCue: true,
          }
        }
      }
      return null
    }

    if (issueImproving) {
      wasCorrecting = true
      waitUntilMs = timestampMs + correctGraceMs
    }

    const fullMessage = FORM_COACHING_LINES[top.issueId] ?? top.correctionText
    if (!fullMessage) {
      return null
    }
    const message = pickCoachingMessage(
      top.issueId,
      movementPhase,
      fullMessage,
      repActive,
    )
    const validPhases = validPhasesForIssue(top.issueId, repActive)
    const shortCue = repActive && message.length <= 44

    if (activeIssueId !== top.issueId) {
      activeIssueId = top.issueId
      repeatCount = 0
      waitUntilMs = timestampMs + minWaitMs * 0.32
      return {
        type: 'correction',
        issueId: top.issueId,
        message,
        priority: true,
        validPhases,
        shortCue,
      }
    }

    if (timestampMs < waitUntilMs) {
      return null
    }

    if (wasCorrecting && timestampMs < waitUntilMs + correctGraceMs * 0.5) {
      return null
    }

    if (repeatCount >= thresholds.coachMaxRepeatsPerIssue) {
      return null
    }

    repeatCount += 1
    waitUntilMs = timestampMs + minWaitMs
    return {
      type: 'correction',
      issueId: top.issueId,
      message,
      priority: true,
      validPhases,
      shortCue,
    }
  }

  function shouldAllowBreathing() {
    if (!activeIssueId) {
      return true
    }
    return performance.now() >= waitUntilMs
  }

  function pickDisplayIssue(/** @type {FormIssue[]} */ confirmed, movementPhase = 'standing') {
    const repActive =
      movementPhase === 'descending' ||
      movementPhase === 'bottom' ||
      movementPhase === 'ascending'
    return pickTopIssue(confirmed, activeIssueId, { repActive })
  }

  return { tick, reset, shouldAllowBreathing, pickDisplayIssue, getActiveIssueId: () => activeIssueId }
}