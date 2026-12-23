import test from 'node:test'
import assert from 'node:assert/strict'
import {
  collectSquatDevDiagnosticSnapshot,
  formatDiagValue,
  personDetectedFromSelection,
} from './squatDevDiagnostics.js'

test('formatDiagValue shows N/A for empty values', () => {
  assert.equal(formatDiagValue(null), 'N/A')
  assert.equal(formatDiagValue(''), 'N/A')
})

test('personDetectedFromSelection', () => {
  assert.equal(personDetectedFromSelection('centre_person_selected'), true)
  assert.equal(personDetectedFromSelection('no_suitable_central_person'), false)
})

test('collectSquatDevDiagnosticSnapshot merges refs read-only', () => {
  const trackingHealthRef = { current: true }
  const analyzerDiagnosticRef = {
    current: {
      activityState: 'squat_valid',
      fsmPhase: 'descending',
      angles: { leftKnee: 110, rightKnee: 108 },
    },
  }
  const speechQueueRef = {
    current: {
      getDiagnostics: () => ({
        speaking: false,
        pendingCount: 2,
        queuePaused: false,
      }),
    },
  }
  const snapshot = collectSquatDevDiagnosticSnapshot({
    trackingHealthRef,
    analyzerDiagnosticRef,
    poseStatus: { selectionStatusKey: 'centre_person_selected', modelStatus: 'ready' },
    speechQueueRef,
    lastRepVerdict: { type: 'accepted', message: 'Good rep.' },
  })
  assert.equal(snapshot.tracking.personDetected, true)
  assert.equal(snapshot.exercise.activityState, 'squat_valid')
  assert.equal(snapshot.squat.angles.leftKnee, 110)
  assert.equal(snapshot.voice?.pendingCount, 2)
})