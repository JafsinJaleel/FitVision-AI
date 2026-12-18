/**
 * Squat rep state machine: bilateral knee flexion/extension + hip-drop depth proxy.
 *
 * @module squatRepCounter
 */

import { computeHipDropNormalized } from './squatAngles.js'
import { SQUAT_MOVEMENT_PHASE } from './squatMovementBridge.js'

/** @typedef {'standing'|'descending'|'bottom'|'ascending'|'completed'} SquatRepPhase */

/**
 * @typedef {Object} SquatRepThresholds
 * @property {number} standingEnterKneeMin Extension knee must exceed this to confirm standing (deg).
 * @property {number} standingExitKneeMax Flexion knee below this leaves standing (deg).
 * @property {number} bottomEnterKneeMax Flexion knee at or below this enters bottom band (deg).
 * @property {number} bottomExitKneeMin Flexion knee above this exits bottom while ascending (deg).
 * @property {number} minHipDropNormalized Hip drop from standing baseline to count depth (0–1).
 * @property {number} minDescentDurationMs Minimum descending time before bottom counts.
 * @property {number} minBottomHoldMs Minimum time in bottom before ascending.
 * @property {number} minRepDurationMs Full cycle minimum duration.
 * @property {number} maxRepDurationMs Abort cycle without rep if exceeded.
 * @property {number} repCooldownMs Duplicate rep guard.
 * @property {number} unreliableGraceMs Brief landmark loss before soft-reset mid-rep.
 * @property {number} partialReturnMinMs Min cycle age before shallow abort to standing.
 * @property {number} bilateralStandingSlackDeg When both knees tracked, extension gap allowed (deg).
 */

export const DEFAULT_SQUAT_REP_THRESHOLDS = {
  standingEnterKneeMin: 158,
  standingExitKneeMax: 142,
  bottomEnterKneeMax: 102,
  bottomExitKneeMin: 112,
  minHipDropNormalized: 0.045,
  minDescentDurationMs: 280,
  minBottomHoldMs: 140,
  minRepDurationMs: 750,
  maxRepDurationMs: 14000,
  repCooldownMs: 600,
  unreliableGraceMs: 450,
  partialReturnMinMs: 320,
  bilateralStandingSlackDeg: 12,
}

export const REP_REJECTION_CODES = {
  insufficient_depth: 'insufficient_depth',
  movement_incomplete: 'movement_incomplete',
  no_return_to_standing: 'no_return_to_standing',
  landmarks_unreliable: 'landmarks_unreliable',
  tracking_interrupted: 'tracking_interrupted',
  duration_invalid: 'duration_invalid',
  duplicate_suppressed: 'duplicate_suppressed',
}

/**
 * @typedef {{ type: 'phase', phase: keyof typeof SQUAT_MOVEMENT_PHASE }} PhaseEvent
 * @typedef {{ type: 'rep' }} RepEvent
 * @typedef {{ type: 'rep_attempt', accepted: boolean, code?: string, detail?: string }} RepAttemptEvent
 * @typedef {PhaseEvent|RepEvent|RepAttemptEvent} SquatRepEvent
 */

/**
 * @param {Partial<SquatRepThresholds>} [thresholdOverrides]
 */
export function createSquatRepCounter(thresholdOverrides = {}) {
  /** @type {Required<SquatRepThresholds>} */
  const thresholds = { ...DEFAULT_SQUAT_REP_THRESHOLDS, ...thresholdOverrides }

  /** @type {SquatRepPhase} */
  let phase = 'standing'
  let cycleStartedAtMs = null
  let bottomEnteredAtMs = null
  let depthAchieved = false
  let hipDepthAchieved = false
  let unreliableSinceMs = null
  let lastRepAtMs = 0
  let standingHipY = null
  let minFlexionObserved = null
  let maxHipDropObserved = 0

  /** @type {{ atMs: number, phase: SquatRepPhase, code: string, detail: string }|null} */
  let lastDiagnostics = null

  const reset = () => {
    phase = 'standing'
    cycleStartedAtMs = null
    bottomEnteredAtMs = null
    depthAchieved = false
    hipDepthAchieved = false
    unreliableSinceMs = null
    standingHipY = null
    minFlexionObserved = null
    maxHipDropObserved = 0
    lastDiagnostics = null
  }

  /**
   * @param {ReturnType<import('./squatAngles.js').computeSquatAnglesFromSnapshot>} angles
   */
  function kneesReliableForFsm(angles) {
    return (
      angles.reliable.flexionKnee &&
      angles.reliable.extensionKnee &&
      angles.flexionKneeAngle != null &&
      angles.extensionKneeAngle != null
    )
  }

  /**
   * @param {ReturnType<import('./squatAngles.js').computeSquatAnglesFromSnapshot>} angles
   */
  function atStandingAngles(angles) {
    const ext = angles.extensionKneeAngle
    const flex = angles.flexionKneeAngle
    if (ext == null || flex == null) {
      return false
    }
    if (
      angles.reliable.leftKnee &&
      angles.reliable.rightKnee &&
      angles.leftKneeAngle != null &&
      angles.rightKneeAngle != null
    ) {
      const gap = Math.abs(angles.leftKneeAngle - angles.rightKneeAngle)
      if (gap > thresholds.bilateralStandingSlackDeg * 2.5) {
        return ext >= thresholds.standingEnterKneeMin - thresholds.bilateralStandingSlackDeg
      }
    }
    return ext >= thresholds.standingEnterKneeMin
  }

  /**
   * @param {ReturnType<import('./squatAngles.js').computeSquatAnglesFromSnapshot>} angles
   * @param {number} timestampMs
   * @param {boolean} trackingReliable
   * @returns {{ events: SquatRepEvent[], phase: SquatRepPhase }}
   */
  const update = (angles, timestampMs, trackingReliable) => {
    /** @type {SquatRepEvent[]} */
    const events = []

    const recordDiagnostic = (code, detail) => {
      lastDiagnostics = { atMs: timestampMs, phase, code, detail }
    }

    const emitPhase = (nextPhase) => {
      if (nextPhase === phase) {
        return
      }
      if (nextPhase === 'completed') {
        phase = 'standing'
        events.push({ type: 'phase', phase: 'standing' })
        return
      }
      phase = nextPhase
      const bridgePhase = SQUAT_MOVEMENT_PHASE[nextPhase]
      if (bridgePhase) {
        events.push({ type: 'phase', phase: nextPhase })
      }
    }

    if (!trackingReliable || !kneesReliableForFsm(angles)) {
      if (unreliableSinceMs == null) {
        unreliableSinceMs = timestampMs
      }
      if (timestampMs - unreliableSinceMs > thresholds.unreliableGraceMs) {
        if (phase !== 'standing') {
          recordDiagnostic(REP_REJECTION_CODES.tracking_interrupted, 'Knee chain unreliable too long')
          events.push({
            type: 'rep_attempt',
            accepted: false,
            code: REP_REJECTION_CODES.tracking_interrupted,
            detail: lastDiagnostics.detail,
          })
          emitPhase('standing')
        }
        cycleStartedAtMs = null
        bottomEnteredAtMs = null
        depthAchieved = false
        hipDepthAchieved = false
        minFlexionObserved = null
        maxHipDropObserved = 0
      } else {
        recordDiagnostic(REP_REJECTION_CODES.landmarks_unreliable, 'Waiting for reliable knee landmarks')
      }
      return { events, phase }
    }

    unreliableSinceMs = null

    const flexion = angles.flexionKneeAngle
    const extension = angles.extensionKneeAngle
    if (flexion == null || extension == null) {
      return { events, phase }
    }

    if (minFlexionObserved == null || flexion < minFlexionObserved) {
      minFlexionObserved = flexion
    }

    const hipDrop = computeHipDropNormalized(angles.midHipY, standingHipY)
    if (hipDrop != null && hipDrop > maxHipDropObserved) {
      maxHipDropObserved = hipDrop
    }

    const cycleAge =
      cycleStartedAtMs == null ? 0 : Math.max(0, timestampMs - cycleStartedAtMs)

    if (cycleStartedAtMs != null && cycleAge > thresholds.maxRepDurationMs) {
      recordDiagnostic(REP_REJECTION_CODES.duration_invalid, 'Rep cycle exceeded max duration')
      events.push({
        type: 'rep_attempt',
        accepted: false,
        code: REP_REJECTION_CODES.duration_invalid,
        detail: lastDiagnostics.detail,
      })
      emitPhase('standing')
      cycleStartedAtMs = null
      bottomEnteredAtMs = null
      depthAchieved = false
      hipDepthAchieved = false
      minFlexionObserved = null
      maxHipDropObserved = 0
      return { events, phase }
    }

    if (phase === 'standing' && atStandingAngles(angles) && angles.midHipY != null) {
      standingHipY = angles.midHipY
    }

    switch (phase) {
      case 'standing':
        if (flexion < thresholds.standingExitKneeMax) {
          cycleStartedAtMs = timestampMs
          bottomEnteredAtMs = null
          depthAchieved = false
          hipDepthAchieved = false
          minFlexionObserved = flexion
          maxHipDropObserved = hipDrop ?? 0
          emitPhase('descending')
        }
        break

      case 'descending': {
        const kneeDepth = flexion <= thresholds.bottomEnterKneeMax
        const hipDepthOk =
          maxHipDropObserved >= thresholds.minHipDropNormalized ||
          (hipDrop != null && hipDrop >= thresholds.minHipDropNormalized)

        if (kneeDepth && cycleAge >= thresholds.minDescentDurationMs) {
          bottomEnteredAtMs = timestampMs
          depthAchieved = true
          if (hipDepthOk) {
            hipDepthAchieved = true
          }
          emitPhase('bottom')
          break
        }

        if (atStandingAngles(angles) && cycleStartedAtMs != null && cycleAge >= thresholds.partialReturnMinMs) {
          recordDiagnostic(
            REP_REJECTION_CODES.insufficient_depth,
            `Returned shallow (min knee ${minFlexionObserved?.toFixed(0) ?? '?'}°)`,
          )
          events.push({
            type: 'rep_attempt',
            accepted: false,
            code: REP_REJECTION_CODES.insufficient_depth,
            detail: lastDiagnostics.detail,
          })
          emitPhase('standing')
          cycleStartedAtMs = null
          bottomEnteredAtMs = null
          depthAchieved = false
          hipDepthAchieved = false
          minFlexionObserved = null
          maxHipDropObserved = 0
        }
        break
      }

      case 'bottom': {
        const bottomAge =
          bottomEnteredAtMs == null ? 0 : Math.max(0, timestampMs - bottomEnteredAtMs)
        if (flexion >= thresholds.bottomExitKneeMin && bottomAge >= thresholds.minBottomHoldMs) {
          emitPhase('ascending')
        }
        break
      }

      case 'ascending': {
        if (flexion <= thresholds.bottomEnterKneeMax) {
          bottomEnteredAtMs = timestampMs
          emitPhase('bottom')
          break
        }

        if (atStandingAngles(angles)) {
          const hipOk =
            hipDepthAchieved ||
            maxHipDropObserved >= thresholds.minHipDropNormalized * 0.85
          const depthOk = depthAchieved && (hipOk || minFlexionObserved <= thresholds.bottomEnterKneeMax + 8)
          const durationOk =
            cycleStartedAtMs != null && cycleAge >= thresholds.minRepDurationMs
          const cooldownOk = timestampMs - lastRepAtMs >= thresholds.repCooldownMs

          if (depthOk && durationOk && cooldownOk) {
            events.push({ type: 'rep' })
            events.push({
              type: 'rep_attempt',
              accepted: true,
              code: 'ok',
              detail: `Rep registered (min knee ${minFlexionObserved?.toFixed(0) ?? '?'}°)`,
            })
            lastRepAtMs = timestampMs
            recordDiagnostic('ok', lastDiagnostics?.detail ?? 'Rep accepted')
          } else {
            let code = REP_REJECTION_CODES.movement_incomplete
            let detail = 'Movement did not meet rep criteria'
            if (!depthOk) {
              code = REP_REJECTION_CODES.insufficient_depth
              detail = `Insufficient depth (min knee ${minFlexionObserved?.toFixed(0) ?? '?'}°)`
            } else if (!durationOk) {
              code = REP_REJECTION_CODES.duration_invalid
              detail = `Rep too fast (${cycleAge.toFixed(0)}ms)`
            } else if (!cooldownOk) {
              code = REP_REJECTION_CODES.duplicate_suppressed
              detail = 'Duplicate rep suppressed'
            }
            recordDiagnostic(code, detail)
            events.push({ type: 'rep_attempt', accepted: false, code, detail })
          }

          emitPhase('standing')
          cycleStartedAtMs = null
          bottomEnteredAtMs = null
          depthAchieved = false
          hipDepthAchieved = false
          minFlexionObserved = null
          maxHipDropObserved = 0
        }
        break
      }

      default:
        break
    }

    return { events, phase }
  }

  const resetMovementBaseline = () => {
    standingHipY = null
    minFlexionObserved = null
    maxHipDropObserved = 0
  }

  return {
    update,
    reset,
    resetMovementBaseline,
    getPhase: () => phase,
    getThresholds: () => ({ ...thresholds }),
    getLastDiagnostics: () => (lastDiagnostics ? { ...lastDiagnostics } : null),
    getDepthFlags: () => ({ depthAchieved, hipDepthAchieved, minFlexionObserved, maxHipDropObserved }),
  }
}