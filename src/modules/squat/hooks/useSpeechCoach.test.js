import test from 'node:test'
import assert from 'node:assert/strict'
import { classifySpokenAnswer, STEPS } from './useSpeechCoach.js'

test('understood step accepts comprehension phrases', () => {
  assert.equal(classifySpokenAnswer('yes I understood', STEPS.ask_understood), 'yes')
  assert.equal(classifySpokenAnswer('got it', STEPS.ask_understood), 'yes')
})

test('ready step prefers readiness wording', () => {
  assert.equal(classifySpokenAnswer("I'm ready", STEPS.ask_ready), 'yes')
  assert.equal(classifySpokenAnswer('not yet', STEPS.ask_ready), 'no')
})

test('unrelated squat mention on understood does not auto-yes', () => {
  assert.equal(classifySpokenAnswer('squat looks hard', STEPS.ask_understood), null)
})