/**
 * Pure speech queue arbitration (testable without DOM).
 *
 * @module speechQueueCore
 */

/** @typedef {'assistant'|'workout'} SpeechOwner */

/**
 * @typedef {Object} SpeechQueueItem
 * @property {number} id
 * @property {string} text
 * @property {number} priority
 * @property {string|null} issueId
 * @property {SpeechOwner} owner
 * @property {() => boolean} [validate]
 * @property {string[]} [validPhases]
 * @property {boolean} [shortCue]
 * @property {'breathing'|'cue'|'instruction'|'assistant'} [delivery]
 * @property {number} [pauseAfterMs]
 * @property {(result: { ok: boolean, reason: string }) => void} [onComplete]
 */

/**
 * @param {{ getSpeaking: () => boolean, getCurrentPriority: () => number, isPaused?: () => boolean }} io
 */
export function createSpeechArbitrator(io) {
  /** @type {SpeechQueueItem[]} */
  let pending = []
  let nextId = 1
  let speaking = false
  let currentPriority = 0
  /** @type {SpeechQueueItem|null} */
  let currentItem = null

  function enqueue(
    text,
    {
      priority = 0,
      issueId = null,
      owner = 'workout',
      validate = null,
      validPhases = null,
      shortCue = false,
      delivery = null,
      pauseAfterMs = 0,
      onComplete = null,
    } = {},
  ) {
    if (!text) {
      return false
    }

    pending = pending.filter((item) => {
      if (issueId && item.issueId === issueId) {
        item.onComplete?.({ ok: false, reason: 'superseded' })
        return false
      }
      return true
    })

    const item = {
      id: nextId++,
      text,
      priority,
      issueId,
      owner,
      validate: validate ?? undefined,
      validPhases: validPhases ?? undefined,
      shortCue: Boolean(shortCue),
      delivery: delivery ?? undefined,
      pauseAfterMs: pauseAfterMs > 0 ? pauseAfterMs : undefined,
      onComplete: onComplete ?? undefined,
    }
    pending.push(item)
    pending.sort((a, b) => b.priority - a.priority)
    return true
  }

  function dropStale(validator) {
    pending = pending.filter((item) => {
      const keep = validator(item)
      if (!keep) {
        item.onComplete?.({ ok: false, reason: 'dropped' })
      }
      return keep
    })
  }

  function dropPendingByOwner(owner) {
    dropStale((item) => item.owner !== owner)
  }

  function dropPendingBelowPriority(minPriority) {
    dropStale((item) => item.priority >= minPriority)
  }

  /**
   * @param {string} movementPhase
   */
  function dropInvalidPhases(movementPhase) {
    dropStale((item) => {
      if (!item.validPhases?.length) {
        return true
      }
      return item.validPhases.includes(movementPhase)
    })
  }

  /**
   * Drop workout encouragement and breathing pending when a correction is queued.
   * @param {number} correctionPriority
   */
  function dropLowPriorityWorkoutPending(correctionPriority) {
    dropStale((item) => {
      if (item.owner !== 'workout') {
        return true
      }
      if (item.priority >= correctionPriority) {
        return true
      }
      return item.priority > 35
    })
  }

  function takeNext() {
    if (speaking || io.getSpeaking() || io.isPaused?.()) {
      return null
    }
    while (pending.length > 0) {
      const item = pending.shift()
      if (item.validate && !item.validate()) {
        item.onComplete?.({ ok: false, reason: 'stale' })
        continue
      }
      speaking = true
      currentPriority = item.priority
      currentItem = item
      return item
    }
    speaking = false
    currentPriority = 0
    currentItem = null
    return null
  }

  function markIdle() {
    speaking = false
    currentPriority = 0
    currentItem = null
  }

  function reset() {
    for (const item of pending) {
      item.onComplete?.({ ok: false, reason: 'reset' })
    }
    pending = []
    speaking = false
    currentPriority = 0
    currentItem = null
  }

  function isSpeaking() {
    return speaking || io.getSpeaking()
  }

  function pendingCount() {
    return pending.length
  }

  function getCurrentItem() {
    return currentItem
  }

  return {
    enqueue,
    takeNext,
    markIdle,
    reset,
    dropStale,
    dropPendingByOwner,
    dropPendingBelowPriority,
    dropInvalidPhases,
    dropLowPriorityWorkoutPending,
    isSpeaking,
    pendingCount,
    getCurrentItem,
    getCurrentPriority: () => currentPriority,
  }
}