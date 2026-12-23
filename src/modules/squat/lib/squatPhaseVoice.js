/**
 * Short, phase-aware workout voice copy for active reps (I3.4).
 *
 * @module squatPhaseVoice
 */

import { SQUAT_MOVEMENT_PHASE } from './squatMovementBridge.js'

const REP_PHASES = [
  SQUAT_MOVEMENT_PHASE.descending,
  SQUAT_MOVEMENT_PHASE.bottom,
  SQUAT_MOVEMENT_PHASE.ascending,
]

/** @type {Record<string, Partial<Record<string, string>>>} */
export const SHORT_FORM_LINES_BY_PHASE = {
  torso_forward_lean: {
    descending: 'Keep your chest up.',
    bottom: 'Keep your chest up.',
    ascending: 'Stay tall.',
  },
  knee_alignment_left: {
    descending: 'Track your left knee over your toes.',
    bottom: 'Push your left knee out slightly.',
    ascending: 'Keep your left knee aligned.',
  },
  knee_alignment_right: {
    descending: 'Track your right knee over your toes.',
    bottom: 'Push your right knee out slightly.',
    ascending: 'Keep your right knee aligned.',
  },
  depth_shallow: {
    bottom: 'Go a little deeper.',
    ascending: 'Go a little deeper next time.',
  },
  heel_lift_left: {
    descending: 'Keep your heels down.',
    bottom: 'Keep your heels down.',
    ascending: 'Keep your heels down.',
  },
  heel_lift_right: {
    descending: 'Keep your heels down.',
    bottom: 'Keep your heels down.',
    ascending: 'Keep your heels down.',
  },
  movement_unstable: {
    descending: 'Slow down a little.',
    bottom: 'Control the bottom.',
    ascending: 'Slow down a little.',
  },
  knee_asymmetry: {
    descending: 'Balance both knees.',
    bottom: 'Balance both knees.',
    ascending: 'Balance both knees.',
  },
  stance_too_narrow: {
    standing: 'Your feet are too close together. Widen your stance.',
    descending: 'Widen your stance a little.',
  },
  stance_too_wide: {
    standing: 'Bring your feet a little closer.',
    descending: 'Narrow your stance slightly.',
  },
  arms_asymmetry: {
    descending: 'Keep both arms level.',
    bottom: 'Keep both arms level.',
    ascending: 'Keep both arms level.',
  },
  arms_not_visible: {
    standing: 'Keep your arms visible in the frame.',
  },
  weight_shift: {
    descending: 'Center your weight.',
    bottom: 'Center your weight.',
    ascending: 'Center your weight.',
  },
}

/** @type {Record<string, string[]>} */
export const ISSUE_VALID_PHASES = {
  torso_forward_lean: REP_PHASES,
  knee_alignment_left: REP_PHASES,
  knee_alignment_right: REP_PHASES,
  depth_shallow: [SQUAT_MOVEMENT_PHASE.bottom, SQUAT_MOVEMENT_PHASE.ascending],
  heel_lift_left: REP_PHASES,
  heel_lift_right: REP_PHASES,
  movement_unstable: REP_PHASES,
  knee_asymmetry: REP_PHASES,
  stance_too_narrow: [SQUAT_MOVEMENT_PHASE.standing, SQUAT_MOVEMENT_PHASE.descending],
  stance_too_wide: [SQUAT_MOVEMENT_PHASE.standing, SQUAT_MOVEMENT_PHASE.descending],
  arms_asymmetry: REP_PHASES,
  arms_not_visible: [SQUAT_MOVEMENT_PHASE.standing],
  weight_shift: REP_PHASES,
  camera_shoulders: [SQUAT_MOVEMENT_PHASE.standing, SQUAT_MOVEMENT_PHASE.idle],
  camera_angle_unclear: [SQUAT_MOVEMENT_PHASE.standing, SQUAT_MOVEMENT_PHASE.idle],
  camera_angle_unknown: [SQUAT_MOVEMENT_PHASE.standing, SQUAT_MOVEMENT_PHASE.idle],
  camera_angle_front: [SQUAT_MOVEMENT_PHASE.standing, SQUAT_MOVEMENT_PHASE.idle],
  camera_angle_side: [SQUAT_MOVEMENT_PHASE.standing, SQUAT_MOVEMENT_PHASE.idle],
  camera_angle_angle45: [SQUAT_MOVEMENT_PHASE.standing, SQUAT_MOVEMENT_PHASE.idle],
  camera_position: [SQUAT_MOVEMENT_PHASE.standing, SQUAT_MOVEMENT_PHASE.idle],
}

export const PHASE_BREATH_CUE = {
  [SQUAT_MOVEMENT_PHASE.descending]: 'Breathe in on the way down.',
  [SQUAT_MOVEMENT_PHASE.bottom]: 'Hold steady.',
  [SQUAT_MOVEMENT_PHASE.ascending]: 'Breathe out as you stand.',
}

/**
 * @param {string} issueId
 * @param {boolean} repActive
 * @returns {string[]|null}
 */
export function validPhasesForIssue(issueId, repActive) {
  if (!issueId) {
    return null
  }
  const map = ISSUE_VALID_PHASES[issueId]
  if (map) {
    return repActive ? map.filter((p) => p !== SQUAT_MOVEMENT_PHASE.idle) : map
  }
  return repActive ? [...REP_PHASES] : null
}

/**
 * @param {string} issueId
 * @param {string} movementPhase
 * @param {string} fullMessage
 * @param {boolean} repActive
 */
export function pickCoachingMessage(issueId, movementPhase, fullMessage, repActive) {
  if (!repActive || !fullMessage) {
    return fullMessage
  }
  const byPhase = SHORT_FORM_LINES_BY_PHASE[issueId]
  if (byPhase) {
    const short = byPhase[movementPhase] ?? byPhase.bottom ?? byPhase.descending ?? byPhase.ascending
    if (short) {
      return short
    }
  }
  if (fullMessage.length <= 42) {
    return fullMessage
  }
  const firstSentence = fullMessage.split(/[.!?]/)[0]?.trim()
  if (firstSentence && firstSentence.length <= 36) {
    return `${firstSentence}.`
  }
  return fullMessage.slice(0, 40).trim().replace(/[,;]\s*$/, '') + '…'
}

/**
 * @param {() => string} getMovementPhase
 * @param {string[]|null|undefined} validPhases
 * @returns {(() => boolean)|undefined}
 */
export function createPhaseValidate(getMovementPhase, validPhases) {
  if (!validPhases?.length) {
    return undefined
  }
  return () => validPhases.includes(getMovementPhase())
}