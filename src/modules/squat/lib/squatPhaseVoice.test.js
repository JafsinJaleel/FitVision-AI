import test from 'node:test'
import assert from 'node:assert/strict'
import {
  pickCoachingMessage,
  validPhasesForIssue,
  PHASE_BREATH_CUE,
  createPhaseValidate,
} from './squatPhaseVoice.js'
import { SQUAT_MOVEMENT_PHASE } from './squatMovementBridge.js'

test('pickCoachingMessage uses short phase line during active rep', () => {
  const long =
    'Your torso is leaning too far forward. Brace your core and keep your chest more upright.'
  const short = pickCoachingMessage(
    'torso_forward_lean',
    SQUAT_MOVEMENT_PHASE.bottom,
    long,
    true,
  )
  assert.equal(short, 'Keep your chest up.')
})

test('pickCoachingMessage keeps full line when standing context', () => {
  const long = 'Move your feet slightly farther apart.'
  assert.equal(
    pickCoachingMessage('stance_too_narrow', SQUAT_MOVEMENT_PHASE.standing, long, false),
    long,
  )
})

test('validPhasesForIssue limits depth cues to bottom and ascent', () => {
  const phases = validPhasesForIssue('depth_shallow', true)
  assert.deepEqual(phases, [
    SQUAT_MOVEMENT_PHASE.bottom,
    SQUAT_MOVEMENT_PHASE.ascending,
  ])
})

test('createPhaseValidate rejects stale phase', () => {
  let phase = SQUAT_MOVEMENT_PHASE.descending
  const validate = createPhaseValidate(() => phase, [SQUAT_MOVEMENT_PHASE.descending])
  assert.equal(validate?.(), true)
  phase = SQUAT_MOVEMENT_PHASE.ascending
  assert.equal(validate?.(), false)
})

test('phase breath cues are short', () => {
  assert.match(PHASE_BREATH_CUE[SQUAT_MOVEMENT_PHASE.descending], /Breathe in/)
  assert.match(PHASE_BREATH_CUE[SQUAT_MOVEMENT_PHASE.ascending], /Breathe out/)
})