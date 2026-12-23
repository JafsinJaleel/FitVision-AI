import test from 'node:test'
import assert from 'node:assert/strict'
import {
  pinCoachVoiceForSession,
  resetPinnedCoachVoice,
  scoreCoachVoice,
  selectCoachVoice,
} from './speechSynthesisCoach.js'

function voice(name, lang = 'en-US', voiceURI = null) {
  return {
    name,
    lang,
    voiceURI: voiceURI ?? `uri:${name}`,
    default: false,
  }
}

test('selectCoachVoice prefers natural English over eSpeak', () => {
  const chosen = selectCoachVoice([
    voice('eSpeak English'),
    voice('Microsoft Aria Online (Natural) - English (United States)'),
  ])
  assert.match(chosen?.name ?? '', /Aria/i)
})

test('scoreCoachVoice ranks en-US natural voices highest', () => {
  const natural = scoreCoachVoice(voice('Google US English', 'en-US'))
  const espeak = scoreCoachVoice(voice('eSpeak en-us', 'en'))
  assert.ok(natural > espeak)
})

test('pinCoachVoiceForSession keeps the same voice URI across calls', () => {
  resetPinnedCoachVoice()
  const list = [
    voice('Microsoft Mark - English (United States)', 'en-US'),
    voice('Microsoft Zira - English (United States)', 'en-US', 'uri:zira'),
  ]
  const first = pinCoachVoiceForSession(list)
  const second = pinCoachVoiceForSession([...list].reverse())
  assert.equal(first?.voiceURI, second?.voiceURI)
  resetPinnedCoachVoice()
})