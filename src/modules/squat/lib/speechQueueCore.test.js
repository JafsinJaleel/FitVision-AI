import test from 'node:test'
import assert from 'node:assert/strict'
import { createSpeechArbitrator } from './speechQueueCore.js'

test('only one item is taken while marked speaking', () => {
  let speaking = false
  const arb = createSpeechArbitrator({
    getSpeaking: () => speaking,
    getCurrentPriority: () => 0,
  })
  arb.enqueue('a', { priority: 10, issueId: 'a', owner: 'workout' })
  arb.enqueue('b', { priority: 5, issueId: 'b', owner: 'workout' })
  const first = arb.takeNext()
  assert.ok(first)
  speaking = true
  assert.equal(arb.takeNext(), null)
  speaking = false
  arb.markIdle()
  const second = arb.takeNext()
  assert.ok(second)
  assert.notEqual(first.id, second.id)
})

test('higher priority item is dequeued first', () => {
  const arb = createSpeechArbitrator({
    getSpeaking: () => false,
    getCurrentPriority: () => 0,
  })
  arb.enqueue('low', { priority: 5, issueId: 'low', owner: 'workout' })
  arb.enqueue('high', { priority: 90, issueId: 'high', owner: 'workout' })
  const item = arb.takeNext()
  assert.equal(item?.text, 'high')
})

test('stale validated messages are skipped', () => {
  const arb = createSpeechArbitrator({
    getSpeaking: () => false,
    getCurrentPriority: () => 0,
  })
  arb.enqueue('stale', {
    priority: 50,
    issueId: 'x',
    owner: 'workout',
    validate: () => false,
  })
  arb.enqueue('ok', { priority: 40, issueId: 'y', owner: 'workout', validate: () => true })
  assert.equal(arb.takeNext()?.text, 'ok')
})

test('duplicate issue replaces pending entry', () => {
  const arb = createSpeechArbitrator({
    getSpeaking: () => false,
    getCurrentPriority: () => 0,
  })
  arb.enqueue('one', { priority: 10, issueId: 'same', owner: 'assistant' })
  arb.enqueue('two', { priority: 10, issueId: 'same', owner: 'assistant' })
  assert.equal(arb.pendingCount(), 1)
  assert.equal(arb.takeNext()?.text, 'two')
})

test('dropPendingByOwner removes only that owner', () => {
  const arb = createSpeechArbitrator({
    getSpeaking: () => false,
    getCurrentPriority: () => 0,
  })
  arb.enqueue('assistant line', { priority: 55, issueId: 'a1', owner: 'assistant' })
  arb.enqueue('workout line', { priority: 30, issueId: 'w1', owner: 'workout' })
  arb.dropPendingByOwner('assistant')
  assert.equal(arb.takeNext()?.text, 'workout line')
})

test('pause prevents takeNext', () => {
  const arb = createSpeechArbitrator({
    getSpeaking: () => false,
    getCurrentPriority: () => 0,
    isPaused: () => true,
  })
  arb.enqueue('x', { priority: 10, issueId: 'x', owner: 'workout' })
  assert.equal(arb.takeNext(), null)
})

test('onComplete called when pending superseded', () => {
  const arb = createSpeechArbitrator({
    getSpeaking: () => false,
    getCurrentPriority: () => 0,
  })
  let reason = ''
  arb.enqueue('old', {
    priority: 10,
    issueId: 'dup',
    owner: 'assistant',
    onComplete: (r) => {
      reason = r.reason
    },
  })
  arb.enqueue('new', { priority: 10, issueId: 'dup', owner: 'assistant' })
  assert.equal(reason, 'superseded')
})

test('dropPendingBelowPriority removes low-priority items', () => {
  const arb = createSpeechArbitrator({
    getSpeaking: () => false,
    getCurrentPriority: () => 0,
  })
  arb.enqueue('breath', { priority: 30, issueId: 'b', owner: 'workout' })
  arb.enqueue('system', { priority: 50, issueId: 's', owner: 'workout' })
  arb.dropPendingBelowPriority(50)
  assert.equal(arb.takeNext()?.issueId, 's')
})

test('dropInvalidPhases removes pending cues for wrong phase', () => {
  const arb = createSpeechArbitrator({
    getSpeaking: () => false,
    getCurrentPriority: () => 0,
  })
  arb.enqueue('descend only', {
    priority: 60,
    issueId: 'knee',
    owner: 'workout',
    validPhases: ['descending'],
  })
  arb.enqueue('any phase', {
    priority: 55,
    issueId: 'sys',
    owner: 'workout',
  })
  arb.dropInvalidPhases('ascending')
  assert.equal(arb.pendingCount(), 1)
  assert.equal(arb.takeNext()?.issueId, 'sys')
})

test('dropLowPriorityWorkoutPending keeps system lines', () => {
  const arb = createSpeechArbitrator({
    getSpeaking: () => false,
    getCurrentPriority: () => 0,
  })
  arb.enqueue('breath', { priority: 30, issueId: 'br', owner: 'workout' })
  arb.enqueue('nice', { priority: 20, issueId: 'ok', owner: 'workout' })
  arb.enqueue('rest', { priority: 50, issueId: 'rest', owner: 'workout' })
  arb.dropLowPriorityWorkoutPending(60)
  assert.equal(arb.pendingCount(), 1)
  const next = arb.takeNext()
  assert.equal(next?.issueId, 'rest')
})