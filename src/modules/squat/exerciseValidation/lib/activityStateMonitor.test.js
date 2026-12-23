import test from 'node:test'
import assert from 'node:assert/strict'
import { createActivityStateMonitor } from './activityStateMonitor.js'
import { ACTIVITY_STATES } from '../config/activityVoiceConfig.js'

function sample(overrides = {}) {
  return {
    timestampMs: performance.now(),
    trackingReliable: true,
    movementPhase: 'standing',
    flexionKneeAngle: 165,
    leftKneeAngle: 165,
    rightKneeAngle: 164,
    hipMidY: 0.5,
    motionScore: 0,
    upperBodyMotion: 0,
    lowerBodyMotion: 0,
    torsoMotion: 0,
    wristY: 0.35,
    viewConfidence: 0.7,
    view: 'side',
    ...overrides,
  }
}

test('genuine inactivity becomes idle', () => {
  const mon = createActivityStateMonitor({ enterHysteresisFrames: 2, exitIdleHysteresisFrames: 1 })
  for (let i = 0; i < 10; i += 1) {
    mon.push(sample({ motionScore: 0.002, timestampMs: i * 50 }))
  }
  assert.equal(mon.getState(), ACTIVITY_STATES.idle)
})

test('arm-only movement → partial_activity', () => {
  const mon = createActivityStateMonitor({ enterHysteresisFrames: 2, exitIdleHysteresisFrames: 1 })
  for (let i = 0; i < 12; i += 1) {
    mon.push(
      sample({
        upperBodyMotion: 0.055,
        lowerBodyMotion: 0.006,
        flexionKneeAngle: 167,
        leftKneeAngle: 167,
        rightKneeAngle: 166,
        motionScore: 0.04,
        wristY: 0.32 + (i % 2) * 0.05,
        timestampMs: i * 60,
      }),
    )
  }
  assert.equal(mon.getState(), ACTIVITY_STATES.partial_activity)
})

test('jumping-jack-like arms with stable knees → partial_activity', () => {
  const mon = createActivityStateMonitor({ enterHysteresisFrames: 2, exitIdleHysteresisFrames: 1 })
  for (let i = 0; i < 14; i += 1) {
    mon.push(
      sample({
        upperBodyMotion: 0.048,
        lowerBodyMotion: 0.012,
        flexionKneeAngle: 168,
        motionScore: 0.05,
        wristY: 0.28 + Math.sin(i / 2) * 0.04,
        timestampMs: i * 55,
      }),
    )
  }
  assert.equal(mon.getState(), ACTIVITY_STATES.partial_activity)
})

test('lower-body non-squat motion → other_activity', () => {
  const mon = createActivityStateMonitor({ enterHysteresisFrames: 2, exitIdleHysteresisFrames: 1 })
  for (let i = 0; i < 12; i += 1) {
    mon.push(
      sample({
        motionScore: 0.08,
        lowerBodyMotion: 0.055,
        upperBodyMotion: 0.01,
        hipMidY: 0.5 + (i % 3) * 0.02,
        flexionKneeAngle: 168,
        leftKneeAngle: 168,
        rightKneeAngle: 155,
        timestampMs: i * 60,
      }),
    )
  }
  assert.equal(mon.getState(), ACTIVITY_STATES.other_activity)
})

test('ordinary hinge bending → other_activity', () => {
  const mon = createActivityStateMonitor({ enterHysteresisFrames: 2, exitIdleHysteresisFrames: 1 })
  for (let i = 0; i < 10; i += 1) {
    mon.push(
      sample({
        hipMidY: 0.5 + i * 0.004,
        flexionKneeAngle: 166,
        lowerBodyMotion: 0.05,
        motionScore: 0.06,
        timestampMs: i * 70,
      }),
    )
  }
  assert.equal(mon.getState(), ACTIVITY_STATES.other_activity)
})

test('squat phases with flexion become squat_valid', () => {
  const mon = createActivityStateMonitor({ enterHysteresisFrames: 2, exitIdleHysteresisFrames: 1 })
  const knees = [165, 140, 110, 95, 110, 140, 165]
  knees.forEach((knee, i) => {
    mon.push(
      sample({
        movementPhase: i < 2 ? 'descending' : i < 4 ? 'bottom' : 'ascending',
        flexionKneeAngle: knee,
        leftKneeAngle: knee,
        rightKneeAngle: knee - 1,
        motionScore: 0.05,
        lowerBodyMotion: 0.04,
        hipMidY: 0.5 + (i < 4 ? 0.03 : 0),
        timestampMs: i * 80,
      }),
    )
  })
  assert.equal(mon.getState(), ACTIVITY_STATES.squat_valid)
})

test('shallow squat phase pattern → squat_incomplete or valid', () => {
  const mon = createActivityStateMonitor({ enterHysteresisFrames: 2, exitIdleHysteresisFrames: 1 })
  const knees = [165, 150, 130, 112, 108, 112, 130, 150, 165, 168]
  knees.forEach((knee, i) => {
    mon.push(
      sample({
        movementPhase: i < 2 ? 'descending' : i < 6 ? 'bottom' : 'ascending',
        flexionKneeAngle: knee,
        leftKneeAngle: knee,
        rightKneeAngle: knee,
        lowerBodyMotion: 0.035,
        motionScore: 0.05,
        timestampMs: i * 90,
      }),
    )
  })
  assert.ok(
    mon.getState() === ACTIVITY_STATES.squat_incomplete ||
      mon.getState() === ACTIVITY_STATES.squat_valid,
  )
})

test('tracking loss is not idle', () => {
  const mon = createActivityStateMonitor()
  for (let i = 0; i < 8; i += 1) {
    mon.push(sample({ trackingReliable: false, motionScore: 0 }))
  }
  assert.equal(mon.getState(), ACTIVITY_STATES.tracking_lost)
})