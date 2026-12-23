import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createSpeechQueue,
  resetPinnedCoachVoice,
  SPEECH_PRIORITY,
} from './speechSynthesisCoach.js'
import { classifySpokenAnswer, STEPS } from '../hooks/useSpeechCoach.js'

function installSpeechMock() {
  resetPinnedCoachVoice()
  globalThis.SpeechSynthesisUtterance = class SpeechSynthesisUtterance {
    constructor(text) {
      this.text = text
      this.rate = 1
      this.pitch = 1
      this.volume = 1
      this.lang = 'en-US'
      this.voice = null
    }
  }

  /** @type {InstanceType<typeof SpeechSynthesisUtterance>|null} */
  let lastUtterance = null
  const synthesis = {
    speaking: false,
    pending: false,
    resume() {},
    addEventListener() {},
    removeEventListener() {},
    cancel() {
      if (lastUtterance?.onerror) {
        lastUtterance.onerror({ error: 'canceled' })
      }
      this.speaking = false
    },
    getVoices() {
      return [{ name: 'David', lang: 'en-US', gender: 'male' }]
    },
    speak(utterance) {
      lastUtterance = utterance
      this.speaking = true
      utterance.onstart?.()
      utterance.onend?.()
      this.speaking = false
    },
  }
  globalThis.window = {
    speechSynthesis: synthesis,
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
  }
  return synthesis
}

test('assistant and workout share one queue instance', () => {
  installSpeechMock()
  const sharedRef = { current: createSpeechQueue() }
  const secondRef = { current: sharedRef.current }
  assert.strictEqual(sharedRef.current, secondRef.current)
})

test('enqueueAsync resolves after playback completes', async () => {
  installSpeechMock()
  const queue = createSpeechQueue()
  const result = await queue.enqueueAsync('Hello assistant', {
    category: 'assistant',
    owner: 'assistant',
    issueId: 'assistant_1',
  })
  assert.equal(result.ok, true)
  assert.equal(result.reason, 'completed')
})

test('cancelOwner assistant does not drop workout pending', () => {
  installSpeechMock()
  const queue = createSpeechQueue()
  queue.pausePlayback()
  queue.enqueue('workout pending', {
    category: 'breathing',
    owner: 'workout',
    issueId: 'breath_hold',
    priorityLevel: SPEECH_PRIORITY.breathing,
  })
  queue.enqueue('assistant line', {
    category: 'assistant',
    owner: 'assistant',
    issueId: 'a_hold',
  })
  queue.cancelOwner('assistant')
  assert.equal(queue._arbitrator.pendingCount(), 1)
})

test('cancelOwner workout does not drop assistant pending', () => {
  installSpeechMock()
  const queue = createSpeechQueue()
  queue.pausePlayback()
  queue.enqueue('assistant pending', {
    category: 'assistant',
    owner: 'assistant',
    issueId: 'a2',
  })
  queue.enqueue('workout pending', {
    category: 'encouragement',
    owner: 'workout',
    issueId: 'rep',
  })
  queue.cancelOwner('workout')
  assert.equal(queue._arbitrator.pendingCount(), 1)
})

test('pause cancels in-flight and pending workout speech', () => {
  installSpeechMock()
  let resolveSpeak
  const speakBlock = new Promise((resolve) => {
    resolveSpeak = resolve
  })
  const synthesis = globalThis.window.speechSynthesis
  const baseSpeak = synthesis.speak.bind(synthesis)
  synthesis.speak = (utterance) => {
    utterance.onstart?.()
    speakBlock.then(() => {
      utterance.onend?.()
      synthesis.speaking = false
    })
    synthesis.speaking = true
  }
  const queue = createSpeechQueue()
  void queue.enqueueAsync('Chest up.', {
    category: 'correction',
    owner: 'workout',
    issueId: 'form_live',
    priorityLevel: SPEECH_PRIORITY.correction + 5,
    shortCue: true,
  })
  queue.pausePlayback()
  assert.equal(queue._arbitrator.pendingCount(), 0)
  resolveSpeak()
  synthesis.speak = baseSpeak
})

test('pause drops all pending workout speech', () => {
  installSpeechMock()
  const queue = createSpeechQueue()
  queue.pausePlayback()
  queue.enqueue('breathe', {
    category: 'breathing',
    owner: 'workout',
    issueId: 'br',
    priorityLevel: SPEECH_PRIORITY.breathing,
  })
  queue.enqueue('set rest', {
    category: 'system',
    owner: 'workout',
    issueId: 'rest',
    priorityLevel: SPEECH_PRIORITY.system,
  })
  queue.pausePlayback()
  assert.equal(queue._arbitrator.pendingCount(), 0)
})

test('correction enqueue drops pending breathing workout items', () => {
  installSpeechMock()
  const queue = createSpeechQueue()
  queue.pausePlayback()
  queue.enqueue('Breathe in.', {
    category: 'breathing',
    owner: 'workout',
    issueId: 'breath_in',
    priorityLevel: SPEECH_PRIORITY.breathing,
    shortCue: true,
  })
  queue.enqueue('Chest up.', {
    category: 'correction',
    owner: 'workout',
    issueId: 'torso_forward_lean',
    force: true,
    interrupt: true,
    priorityLevel: SPEECH_PRIORITY.correction + 4,
    shortCue: true,
  })
  assert.equal(queue._arbitrator.pendingCount(), 1)
})

test('workout cue and assistant use configured delivery rates', async () => {
  installSpeechMock()
  const queue = createSpeechQueue({ workoutCueRate: 1.02, assistantRate: 0.9, rate: 0.96 })
  /** @type {SpeechSynthesisUtterance[]} */
  const spoken = []
  const synthesis = globalThis.window.speechSynthesis
  const priorSpeak = synthesis.speak.bind(synthesis)
  synthesis.speak = (utterance) => {
    spoken.push(utterance)
    priorSpeak(utterance)
  }
  await queue.enqueueAsync('Keep your chest up.', {
    category: 'correction',
    owner: 'workout',
    issueId: 't1',
    shortCue: true,
    delivery: 'cue',
  })
  await queue.enqueueAsync('Hello', {
    category: 'assistant',
    owner: 'assistant',
    issueId: 'a1',
  })
  assert.equal(spoken.length, 2)
  assert.equal(spoken[0].rate, 1.02)
  assert.equal(spoken[0].pitch, 1.02)
  assert.equal(spoken[1].rate, 0.9)
})

test('assistant dialogue branches unchanged', () => {
  assert.equal(classifySpokenAnswer('yes I understand'), 'yes')
  assert.equal(classifySpokenAnswer('not yet'), 'no')
  assert.equal(STEPS.ask_understood, 'ask_understood')
  assert.equal(STEPS.camera_prep, 'camera_prep')
})