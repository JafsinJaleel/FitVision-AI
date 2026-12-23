import test from 'node:test'
import assert from 'node:assert/strict'
import { createSpeechQueue, resetPinnedCoachVoice } from './speechSynthesisCoach.js'

function installSpeechMock() {
  resetPinnedCoachVoice()
  globalThis.SpeechSynthesisUtterance = class SpeechSynthesisUtterance {
    constructor(text) {
      this.text = text
      this.rate = 1
      this.pitch = 1
      this.volume = 1
    }
  }
  globalThis.window = {
    speechSynthesis: {
      speaking: false,
      resume() {},
      addEventListener() {},
      removeEventListener() {},
      cancel() {},
      getVoices: () => [{ name: 'David', lang: 'en-US', voiceURI: 'uri:david' }],
      speak(utterance) {
        utterance.onend?.()
      },
    },
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
  }
}

test('getDiagnostics exposes queue state without utterance objects', async () => {
  installSpeechMock()
  const queue = createSpeechQueue()
  queue.pausePlayback()
  const before = queue.getDiagnostics()
  assert.equal(before.queuePaused, true)
  assert.equal(before.pendingCount, 0)
  queue.resumePlayback()
  await queue.enqueueAsync('Test coaching line', {
    category: 'correction',
    owner: 'workout',
    issueId: 'diag_test',
    shortCue: true,
  })
  const after = queue.getDiagnostics()
  assert.equal(after.lastSpoken?.text, 'Test coaching line')
  assert.equal(after.lastSpoken?.issueId, 'diag_test')
})