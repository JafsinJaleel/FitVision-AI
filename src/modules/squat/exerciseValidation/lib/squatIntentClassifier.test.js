import test from 'node:test'
import assert from 'node:assert/strict'
import { classifySquatRepCycle } from './squatIntentClassifier.js'

function mockAngles(overrides = {}) {
  return {
    leftKneeAngle: 165,
    rightKneeAngle: 164,
    leftHipAngle: 165,
    rightHipAngle: 164,
    flexionKneeAngle: 164,
    extensionKneeAngle: 165,
    midHipY: 0.5,
    reliable: {
      leftKnee: true,
      rightKnee: true,
      leftHip: true,
      rightHip: true,
      flexionKnee: true,
      extensionKnee: true,
      averageKnee: true,
      midHip: true,
    },
    ...overrides,
  }
}

function frame(ts, phase, knee, hipY, view = 'side', confidence = 0.72) {
  const ang = knee
  return {
    timestampMs: ts,
    phase,
    snapshot: {
      poseLandmarks: Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0 })),
      landmarks: {
        leftHip: { x: 0.45, y: hipY, z: 0 },
        rightHip: { x: 0.55, y: hipY, z: 0 },
        leftKnee: { x: 0.45, y: hipY + 0.15, z: 0 },
        rightKnee: { x: 0.55, y: hipY + 0.15, z: 0 },
        leftAnkle: { x: 0.45, y: hipY + 0.35, z: 0 },
        rightAnkle: { x: 0.55, y: hipY + 0.35, z: 0 },
        leftShoulder: { x: 0.45, y: hipY - 0.2, z: 0 },
        rightShoulder: { x: 0.55, y: hipY - 0.2, z: 0 },
      },
    },
    rawAngles: mockAngles({
      leftKneeAngle: ang,
      rightKneeAngle: ang,
      flexionKneeAngle: ang,
      extensionKneeAngle: 175,
    }),
    movementSignals: { strategy: 'sagittal', view },
    viewState: { view, confidence },
  }
}

function buildCycle(frames) {
  return {
    samples: frames,
    phasesSeen: ['standing', 'descending', 'bottom', 'ascending', 'standing'],
    durationMs: frames[frames.length - 1].timestampMs - frames[0].timestampMs,
    fsmDiagnostics: null,
    depthFlags: { depthAchieved: true, hipDepthAchieved: true, maxHipDropObserved: 0.06 },
  }
}

test('standing still → idle / ambiguous (short)', () => {
  const evidence = buildCycle([frame(0, 'standing', 170, 0.45)])
  evidence.durationMs = 200
  evidence.phasesSeen = ['standing']
  const r = classifySquatRepCycle(evidence)
  assert.equal(r.allowRepCount, false)
})

test('good squat side → squat_valid', () => {
  const kneeByStep = [165, 150, 130, 110, 95, 92, 95, 110, 130, 150, 165, 168]
  const hipYByStep = [0.45, 0.46, 0.47, 0.49, 0.5, 0.51, 0.5, 0.49, 0.48, 0.46, 0.45, 0.45]
  const phaseFor = (i) => {
    if (i < 2) {
      return 'descending'
    }
    if (i < 7) {
      return 'bottom'
    }
    if (i < 11) {
      return 'ascending'
    }
    return 'standing'
  }
  const frames = kneeByStep.map((knee, i) =>
    frame(i * 90, phaseFor(i), knee, hipYByStep[i]),
  )
  const r = classifySquatRepCycle(buildCycle(frames))
  assert.equal(r.label, 'squat_valid')
  assert.equal(r.allowRepCount, true)
})

test('shallow squat → squat_incomplete', () => {
  const frames = [
    frame(0, 'descending', 140, 0.45),
    frame(300, 'bottom', 125, 0.46),
    frame(800, 'ascending', 160, 0.45),
  ]
  const r = classifySquatRepCycle(buildCycle(frames))
  assert.equal(r.allowRepCount, false)
  assert.ok(['squat_incomplete', 'squat_unlikely', 'ambiguous'].includes(r.label))
})

test('lunge asymmetry → squat_unlikely', () => {
  const frames = []
  for (let i = 0; i < 12; i += 1) {
    const kneeL = 170 - i * 8
    const kneeR = 168 - i * 2
    frames.push({
      ...frame(i * 80, i < 4 ? 'descending' : i < 7 ? 'bottom' : 'ascending', kneeL, 0.45),
      rawAngles: mockAngles({
        leftKneeAngle: kneeL,
        rightKneeAngle: kneeR,
        flexionKneeAngle: Math.min(kneeL, kneeR),
      }),
    })
  }
  const r = classifySquatRepCycle(buildCycle(frames))
  assert.equal(r.allowRepCount, false)
  assert.ok(r.label === 'squat_unlikely' || r.label === 'squat_incomplete')
})

test('arm-dominant cycle → squat_unlikely', () => {
  const frames = Array.from({ length: 12 }, (_, i) => {
    const wristY = 0.35 + (i % 2) * 0.06
    return {
      ...frame(i * 80, 'descending', 168, 0.45),
      snapshot: {
        poseLandmarks: Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0 })),
        landmarks: {
          leftHip: { x: 0.45, y: 0.45, z: 0 },
          rightHip: { x: 0.55, y: 0.45, z: 0 },
          leftKnee: { x: 0.45, y: 0.6, z: 0 },
          rightKnee: { x: 0.55, y: 0.6, z: 0 },
          leftWrist: { x: 0.4, y: wristY, z: 0 },
          rightWrist: { x: 0.6, y: wristY, z: 0 },
          leftAnkle: { x: 0.45, y: 0.75, z: 0 },
          rightAnkle: { x: 0.55, y: 0.75, z: 0 },
          leftShoulder: { x: 0.45, y: 0.25, z: 0 },
          rightShoulder: { x: 0.55, y: 0.25, z: 0 },
          leftElbow: { x: 0.42, y: 0.35, z: 0 },
          rightElbow: { x: 0.58, y: 0.35, z: 0 },
        },
      },
      rawAngles: mockAngles({ leftKneeAngle: 168, rightKneeAngle: 167 }),
    }
  })
  const r = classifySquatRepCycle(buildCycle(frames))
  assert.equal(r.allowRepCount, false)
  assert.equal(r.label, 'squat_unlikely')
})

test('low view confidence → ambiguous', () => {
  const frames = [frame(0, 'descending', 120, 0.45, 'unknown', 0.2)]
  frames.push(...Array.from({ length: 11 }, (_, i) =>
    frame(100 + i * 80, 'bottom', 100, 0.5, 'unknown', 0.2),
  ))
  const r = classifySquatRepCycle(buildCycle(frames))
  assert.equal(r.allowRepCount, false)
  assert.equal(r.label, 'ambiguous')
})