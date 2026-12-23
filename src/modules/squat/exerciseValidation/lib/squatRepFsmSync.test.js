import test from 'node:test'
import assert from 'node:assert/strict'
import { shouldCountRepWithFsmDepth } from './squatRepFsmSync.js'

test('counts when FSM depth and incomplete label', () => {
  assert.equal(
    shouldCountRepWithFsmDepth(
      {
        label: 'squat_incomplete',
        allowRepCount: false,
        reasons: ['shallow_bottom'],
      },
      { depthAchieved: true },
    ),
    true,
  )
})

test('blocks arm-dominant unlikely even with FSM depth', () => {
  assert.equal(
    shouldCountRepWithFsmDepth(
      {
        label: 'squat_unlikely',
        allowRepCount: false,
        reasons: ['upper_body_dominant_motion'],
      },
      { depthAchieved: true },
    ),
    false,
  )
})

test('allows soft unlikely kinematics when FSM depth', () => {
  assert.equal(
    shouldCountRepWithFsmDepth(
      {
        label: 'squat_unlikely',
        allowRepCount: false,
        reasons: ['insufficient_hip_involvement'],
      },
      { hipDepthAchieved: true },
    ),
    true,
  )
})