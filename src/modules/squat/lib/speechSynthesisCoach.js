/**
 * Shared browser speech synthesis with cached voices and priority queue.
 *
 * @module speechSynthesisCoach
 */

const DEFAULT_SPEECH_RATE = 0.94
const DEFAULT_SPEECH_PITCH = 1.06
const VOICE_CACHE_MS = 60_000

/** @type {{ voices: SpeechSynthesisVoice[], fetchedAt: number }|null} */
let voiceCache = null
/** @type {Promise<SpeechSynthesisVoice[]>|null} */
let voiceFetchPromise = null

function getSynthesis() {
  if (typeof window === 'undefined') {
    return null
  }
  return window.speechSynthesis ?? null
}

function isLikelyMaleVoice(voice) {
  const name = (voice.name || '').toLowerCase()
  if (voice.gender === 'male') {
    return true
  }
  return /\b(male|david|guy|mark|james|daniel|andrew|christopher|paul|george|ryan|eric|aaron|fred|richard)\b/.test(
    name,
  )
}

export function pickCoachVoice(voices) {
  if (!voices.length) {
    return null
  }
  const english = voices.filter((voice) => voice.lang?.toLowerCase().startsWith('en'))
  const maleEnglish = english.filter(isLikelyMaleVoice)
  const localePrefer = [
    (v) => v.lang?.toLowerCase().startsWith('en-in'),
    (v) => v.lang?.toLowerCase().startsWith('en-gb'),
    (v) => v.lang?.toLowerCase().startsWith('en-us'),
    (v) => v.lang?.toLowerCase().startsWith('en'),
  ]
  for (const match of localePrefer) {
    const found = maleEnglish.find(match)
    if (found) {
      return found
    }
  }
  if (maleEnglish[0]) {
    return maleEnglish[0]
  }
  for (const match of localePrefer) {
    const found = english.find(match)
    if (found) {
      return found
    }
  }
  return english[0] ?? voices[0] ?? null
}

/**
 * @param {number} [timeoutMs]
 */
export function preloadCoachVoices(timeoutMs = 350) {
  const synthesis = getSynthesis()
  if (!synthesis) {
    return Promise.resolve([])
  }
  const now = performance.now()
  if (voiceCache && now - voiceCache.fetchedAt < VOICE_CACHE_MS && voiceCache.voices.length > 0) {
    return Promise.resolve(voiceCache.voices)
  }
  if (voiceFetchPromise) {
    return voiceFetchPromise
  }

  voiceFetchPromise = new Promise((resolve) => {
    const finish = (voices) => {
      voiceCache = { voices, fetchedAt: performance.now() }
      synthesis.removeEventListener('voiceschanged', onChange)
      clearTimeout(timerId)
      voiceFetchPromise = null
      resolve(voices)
    }
    const onChange = () => {
      const list = synthesis.getVoices()
      if (list.length > 0) {
        finish(list)
      }
    }
    const existing = synthesis.getVoices()
    if (existing.length > 0) {
      finish(existing)
      return
    }
    synthesis.addEventListener('voiceschanged', onChange)
    const timerId = window.setTimeout(() => finish(synthesis.getVoices()), timeoutMs)
    synthesis.getVoices()
  })

  return voiceFetchPromise
}

/**
 * @typedef {'correction'|'encouragement'|'breathing'|'movement'|'system'} SpeechCategory
 */

const CATEGORY_PRIORITY = {
  correction: 3,
  system: 2,
  movement: 2,
  encouragement: 1,
  breathing: 1,
}

/**
 * @param {{ rate?: number, pitch?: number, category?: SpeechCategory }} [options]
 */
export function createSpeechQueue(options = {}) {
  const rate = options.rate ?? DEFAULT_SPEECH_RATE
  const pitch = options.pitch ?? DEFAULT_SPEECH_PITCH
  let generation = 0
  let chain = Promise.resolve()
  /** @type {string|null} */
  let currentIssueId = null

  const invalidateLowerPriority = (category) => {
    const prio = CATEGORY_PRIORITY[category] ?? 0
    if (prio >= CATEGORY_PRIORITY.correction) {
      generation += 1
      const synthesis = getSynthesis()
      if (synthesis?.speaking || synthesis?.pending) {
        synthesis.cancel()
      }
    }
  }

  /**
   * @param {string} text
   * @param {{ category?: SpeechCategory, priority?: boolean, issueId?: string, force?: boolean }} [speakOpts]
   */
  function enqueue(text, speakOpts = {}) {
    if (!text) {
      return chain
    }
    const category = speakOpts.category ?? 'encouragement'
    const issueId = speakOpts.issueId ?? null

    const isCorrection = category === 'correction'
    const cancelActive = isCorrection && (speakOpts.priority === true || speakOpts.force === true)

    if (issueId && issueId === currentIssueId && category === 'encouragement') {
      return chain
    }

    if (cancelActive) {
      invalidateLowerPriority('correction')
      chain = Promise.resolve()
    }

    const gen = generation
    chain = chain.then(async () => {
      const synthesis = getSynthesis()
      if (!synthesis || gen !== generation) {
        return
      }

      const voices = await preloadCoachVoices()
      if (gen !== generation) {
        return
      }
        const voice = pickCoachVoice(voices)

      await new Promise((resolve) => {
        const utterance = new SpeechSynthesisUtterance(text)
        utterance.rate = rate
        utterance.pitch = pitch
        utterance.volume = 1
        if (voice) {
          utterance.voice = voice
          utterance.lang = voice.lang || 'en-US'
        } else {
          utterance.lang = 'en-US'
        }
        utterance.onend = () => {
          if (issueId === currentIssueId) {
            currentIssueId = null
          }
          resolve()
        }
        utterance.onerror = () => resolve()
        currentIssueId = issueId
        try {
          if (synthesis.paused) {
            synthesis.resume()
          }
          synthesis.speak(utterance)
          window.setTimeout(() => {
            if (synthesis.paused) {
              synthesis.resume()
            }
          }, 50)
        } catch {
          resolve()
        }
      })
    }, () => chain)

    return chain
  }

  function clearIssue(issueId) {
    if (currentIssueId === issueId) {
      generation += 1
      currentIssueId = null
      const synthesis = getSynthesis()
      synthesis?.cancel()
    }
  }

  function reset() {
    generation += 1
    currentIssueId = null
    chain = Promise.resolve()
    getSynthesis()?.cancel()
  }

  return { enqueue, clearIssue, reset, preloadCoachVoices }
}