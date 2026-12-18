/**
 * Stabilizes red/green overlay indices — avoids per-frame flicker.
 *
 * @module formOverlayDisplay
 */

import { affectedLandmarkIndices } from './squatFormAnalyzer.js'

/**
 * @param {{ holdMs?: number, clearMs?: number }} [options]
 */
export function createFormOverlayDisplayStore(options = {}) {
  const holdMs = options.holdMs ?? 850
  const clearMs = options.clearMs ?? 550

  /** @type {Set<number>} */
  let displayed = new Set()
  /** @type {string|null} */
  let activeIssueId = null
  let lastSeenMs = 0
  let clearAfterMs = 0

  /**
   * @param {import('./squatFormAnalyzer.js').FormIssue|null|undefined} displayIssue
   * @param {number} timestampMs
   */
  function update(displayIssue, timestampMs) {
    if (displayIssue?.issueId) {
      activeIssueId = displayIssue.issueId
      displayed = affectedLandmarkIndices([displayIssue])
      lastSeenMs = timestampMs
      clearAfterMs = timestampMs + holdMs
      return {
        issueIndices: displayed,
        hasActiveIssue: true,
        activeIssueId,
      }
    }

    if (activeIssueId && timestampMs <= clearAfterMs) {
      return {
        issueIndices: displayed,
        hasActiveIssue: true,
        activeIssueId,
      }
    }

    if (activeIssueId && timestampMs - lastSeenMs > clearMs) {
      activeIssueId = null
      displayed = new Set()
    }

    return {
      issueIndices: displayed,
      hasActiveIssue: displayed.size > 0,
      activeIssueId,
    }
  }

  function reset() {
    displayed = new Set()
    activeIssueId = null
    lastSeenMs = 0
    clearAfterMs = 0
  }

  return { update, reset }
}