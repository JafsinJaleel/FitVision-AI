/**
 * Shared browser speech synthesis with cached voices and priority queue.
 *
 * @module speechSynthesisCoach
 */

import { createSpeechArbitrator } from './speechQueueCore.js'
import {
  DEFAULT_ASSISTANT_DELIVERY,
  DEFAULT_WORKOUT_DELIVERY,
  DEPRIORITIZED_VOICE_PATTERNS,
  mergeSpeechQueueOptions,
  PREFERRED_VOICE_NAME_PATTERNS,
} from './speechVoiceConfig.js'

const VOICE_CACHE_MS = 60_000

/** @type {string|null} */
let pinnedCoachVoiceUri = null

/** @typedef {'assistant'|'workout'} SpeechOwner */

/** Numeric priority — higher preempts lower when interrupt is allowed. */
export const SPEECH_PRIORITY = {
  tracking: 100,
  wrongExercise: 80,
  correction: 60,
  assistant: 55,
  system: 50,
  breathing: 30,
  encouragement: 20,
  restReminder: 10,
}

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

/**
 * @param {SpeechSynthesisVoice} voice
 * @param {string} [preferredLang]
 */
export function scoreCoachVoice(voice, preferredLang = 'en-US') {
  const name = voice.name || ''
  const lang = (voice.lang || '').toLowerCase()
  let score = 0

  if (!lang.startsWith('en')) {
    return -100
  }

  if (lang.startsWith(preferredLang.toLowerCase())) {
    score += 28
  } else if (lang.startsWith('en-us')) {
    score += 22
  } else if (lang.startsWith('en-gb')) {
    score += 18
  } else if (lang.startsWith('en-in')) {
    score += 12
  }

  for (let i = 0; i < PREFERRED_VOICE_NAME_PATTERNS.length; i += 1) {
    if (PREFERRED_VOICE_NAME_PATTERNS[i].test(name)) {
      score += 40 - i * 2
    }
  }

  for (const pattern of DEPRIORITIZED_VOICE_PATTERNS) {
    if (pattern.test(name)) {
      score -= 45
    }
  }

  if (voice.default && score < 10) {
    score += 4
  }

  if (voice.localService === false) {
    score += 6
  }

  return score
}

/**
 * @param {SpeechSynthesisVoice[]} voices
 * @param {{ preferredLang?: string }} [opts]
 */
export function selectCoachVoice(voices, opts = {}) {
  if (!voices.length) {
    return null
  }
  const preferredLang = opts.preferredLang ?? DEFAULT_WORKOUT_DELIVERY.lang
  const ranked = [...voices]
    .map((v) => ({ voice: v, score: scoreCoachVoice(v, preferredLang) }))
    .filter((row) => row.score > -50)
    .sort((a, b) => b.score - a.score)
  return ranked[0]?.voice ?? voices.find((v) => v.lang?.toLowerCase().startsWith('en')) ?? voices[0] ?? null
}

/** @deprecated Use selectCoachVoice — kept for imports */
export function pickCoachVoice(voices) {
  return selectCoachVoice(voices)
}

/**
 * Pin one coach voice per page session so reloads aside, the workout does not hop voices.
 * @param {SpeechSynthesisVoice[]} voices
 * @param {{ preferredLang?: string }} [opts]
 */
export function pinCoachVoiceForSession(voices, opts = {}) {
  if (pinnedCoachVoiceUri) {
    const existing = voices.find((v) => v.voiceURI === pinnedCoachVoiceUri)
    if (existing) {
      return existing
    }
  }
  const chosen = selectCoachVoice(voices, opts)
  if (chosen?.voiceURI) {
    pinnedCoachVoiceUri = chosen.voiceURI
  }
  return chosen
}

export function resetPinnedCoachVoice() {
  pinnedCoachVoiceUri = null
}

export function getPinnedCoachVoiceUri() {
  return pinnedCoachVoiceUri
}

/**
 * @param {number} [timeoutMs]
 */
export function preloadCoachVoices(timeoutMs = 750) {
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
    /** @type {ReturnType<typeof setTimeout>|null} */
    let timerId = null
    const finish = (voices) => {
      voiceCache = { voices, fetchedAt: performance.now() }
      synthesis.removeEventListener('voiceschanged', onChange)
      if (timerId != null) {
        clearTimeout(timerId)
      }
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
    timerId = window.setTimeout(() => finish(synthesis.getVoices()), timeoutMs)
    synthesis.getVoices()
  })

  return voiceFetchPromise
}

/**
 * @typedef {'correction'|'encouragement'|'breathing'|'movement'|'system'|'tracking'|'wrongExercise'|'restReminder'|'assistant'} SpeechCategory
 */

const CATEGORY_PRIORITY = {
  tracking: SPEECH_PRIORITY.tracking,
  wrongExercise: SPEECH_PRIORITY.wrongExercise,
  correction: SPEECH_PRIORITY.correction,
  assistant: SPEECH_PRIORITY.assistant,
  system: SPEECH_PRIORITY.system,
  movement: SPEECH_PRIORITY.breathing,
  breathing: SPEECH_PRIORITY.breathing,
  encouragement: SPEECH_PRIORITY.encouragement,
  restReminder: SPEECH_PRIORITY.restReminder,
}

/**
 * @param {ReturnType<typeof mergeSpeechQueueOptions>} [options]
 */
export function createSpeechQueue(options = {}) {
  const merged = mergeSpeechQueueOptions(options)
  const rate = merged.rate
  const pitch = merged.pitch
  const volume = merged.volume
  const workoutCueRate = merged.workoutCueRate
  const workoutCuePitch = merged.workoutCuePitch
  const workoutBreathRate = merged.workoutBreathRate
  const workoutBreathPitch = merged.workoutBreathPitch
  const assistantRate = merged.assistantRate
  const assistantPitch = merged.assistantPitch
  const assistantVolume = merged.assistantVolume
  const instructionPauseMs = merged.instructionPauseMs
  const preferredLang = merged.preferredLang
  const voiceLoadTimeoutMs = merged.voiceLoadTimeoutMs
  let generation = 0
  let domSpeaking = false
  let domPriority = 0
  let pumpRunning = false
  let queuePaused = false
  /** @type {import('./speechQueueCore.js').SpeechQueueItem|null} */
  let activeDomItem = null
  let intentionalCancel = false
  /** @type {{ text: string, issueId: string|null, owner: SpeechOwner, priority: number, atMs: number }|null} */
  let lastSpokenCompleted = null

  const arbitrator = createSpeechArbitrator({
    getSpeaking: () => domSpeaking,
    getCurrentPriority: () => domPriority,
    isPaused: () => queuePaused,
  })

  /**
   * @param {{ issueId?: string|null, owner?: SpeechOwner, force?: boolean }} [scope]
   */
  function cancelDomSpeech(scope = {}) {
    const current = activeDomItem ?? arbitrator.getCurrentItem()
    if (scope.issueId && current && current.issueId !== scope.issueId) {
      return
    }
    if (scope.owner && current && current.owner !== scope.owner) {
      return
    }
    if (scope.issueId || scope.owner || scope.force) {
      intentionalCancel = Boolean(scope.issueId || scope.owner)
    }
    generation += 1
    domSpeaking = false
    domPriority = 0
    activeDomItem = null
    getSynthesis()?.cancel()
  }

  async function pump() {
    if (pumpRunning || queuePaused) {
      return
    }
    pumpRunning = true
    const runLoop = async () => {
      const gen = generation
      while (true) {
        if (gen !== generation || queuePaused) {
          break
        }
        if (domSpeaking) {
          await new Promise((r) => window.setTimeout(r, 45))
          continue
        }
        const item = arbitrator.takeNext()
        if (!item) {
          break
        }
        if (gen !== generation) {
          item.onComplete?.({ ok: false, reason: 'cancelled' })
          arbitrator.markIdle()
          break
        }
        if (item.validate && !item.validate()) {
          item.onComplete?.({ ok: false, reason: 'stale' })
          arbitrator.markIdle()
          continue
        }
        await speakOne(item, gen)
        if (item.pauseAfterMs && gen === generation && !queuePaused) {
          await new Promise((r) => window.setTimeout(r, item.pauseAfterMs))
        }
        arbitrator.markIdle()
      }
      pumpRunning = false
      if (!queuePaused && arbitrator.pendingCount() > 0 && !domSpeaking) {
        void pump()
      }
    }
    void runLoop()
  }

  /**
   * @param {import('./speechQueueCore.js').SpeechQueueItem} item
   * @param {number} gen
   */
  function speakOne(item, gen) {
    const synthesis = getSynthesis()
    if (!synthesis || gen !== generation) {
      item.onComplete?.({ ok: false, reason: 'cancelled' })
      return Promise.resolve()
    }

    let utteranceRate = rate
    let utterancePitch = pitch
    let utteranceVolume = volume
    if (item.owner === 'assistant') {
      utteranceRate = assistantRate
      utterancePitch = assistantPitch
      utteranceVolume = assistantVolume
    } else if (item.delivery === 'breathing') {
      utteranceRate = workoutBreathRate
      utterancePitch = workoutBreathPitch
    } else if (item.shortCue || item.delivery === 'cue') {
      utteranceRate = workoutCueRate
      utterancePitch = workoutCuePitch
    }

    return preloadCoachVoices(voiceLoadTimeoutMs).then(
      (voices) =>
        new Promise((resolve) => {
          if (gen !== generation) {
            item.onComplete?.({ ok: false, reason: 'cancelled' })
            resolve()
            return
          }
          const voice = pinCoachVoiceForSession(voices, { preferredLang })
          const utterance = new SpeechSynthesisUtterance(item.text)
          utterance.rate = utteranceRate
          utterance.pitch = utterancePitch
          utterance.volume = utteranceVolume
          const fallbackLang =
            item.owner === 'assistant' ? DEFAULT_ASSISTANT_DELIVERY.lang : preferredLang
          if (voice) {
            utterance.voice = voice
            utterance.lang = voice.lang || fallbackLang
          } else {
            utterance.lang = fallbackLang
          }

          const finish = (result) => {
            domSpeaking = false
            domPriority = 0
            if (result.ok) {
              lastSpokenCompleted = {
                text: item.text,
                issueId: item.issueId ?? null,
                owner: item.owner,
                priority: item.priority,
                atMs: performance.now(),
              }
            }
            activeDomItem = null
            item.onComplete?.(result)
            resolve()
          }

          utterance.onend = () => {
            finish({ ok: true, reason: 'completed' })
          }

          utterance.onerror = (event) => {
            const cancelled =
              intentionalCancel &&
              (event.error === 'canceled' || event.error === 'interrupted')
            intentionalCancel = false
            if (cancelled) {
              finish({ ok: false, reason: 'cancelled' })
              return
            }
            finish({ ok: false, reason: event.error || 'error' })
          }

          domSpeaking = true
          domPriority = item.priority
          activeDomItem = item
          intentionalCancel = false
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
            finish({ ok: false, reason: 'throw' })
          }
        }),
    )
  }

  /**
   * @param {string} text
   * @param {{
   *   category?: SpeechCategory,
   *   owner?: SpeechOwner,
   *   priorityLevel?: number,
   *   issueId?: string|null,
   *   force?: boolean,
   *   interrupt?: boolean,
   *   validate?: () => boolean,
   *   validPhases?: string[]|null,
   *   shortCue?: boolean,
   *   delivery?: 'breathing'|'cue'|'instruction'|'assistant',
   * }} [speakOpts]
   */
  function enqueue(text, speakOpts = {}) {
    if (!text) {
      return Promise.resolve()
    }
  return enqueueInternal(text, speakOpts, null)
  }

  /**
   * @param {string} text
   * @param {Parameters<typeof enqueue>[1]} speakOpts
   * @returns {Promise<{ ok: boolean, reason: string }>}
   */
  function enqueueAsync(text, speakOpts = {}) {
    if (!text) {
      return Promise.resolve({ ok: false, reason: 'empty' })
    }
    return new Promise((resolve) => {
      enqueueInternal(text, speakOpts, resolve)
    })
  }

  /**
   * @param {(result: { ok: boolean, reason: string }) => void} [asyncResolve]
   */
  function enqueueInternal(text, speakOpts, asyncResolve) {
    const category = speakOpts.category ?? 'encouragement'
    const owner = speakOpts.owner ?? 'workout'
    const issueId = speakOpts.issueId ?? null
    const priority =
      speakOpts.priorityLevel ??
      CATEGORY_PRIORITY[category] ??
      SPEECH_PRIORITY.encouragement

    const shouldInterrupt =
      speakOpts.interrupt === true ||
      (speakOpts.force === true && priority >= SPEECH_PRIORITY.correction)

    if (priority >= SPEECH_PRIORITY.correction && owner === 'workout') {
      arbitrator.dropLowPriorityWorkoutPending(priority)
    }

    if (shouldInterrupt && domSpeaking && priority > domPriority + 5) {
      const current = activeDomItem
      const sameOwnerOrCorrection =
        !current || current.owner === owner || priority >= SPEECH_PRIORITY.correction
      if (sameOwnerOrCorrection && priority > domPriority) {
        cancelDomSpeech({ owner, force: true })
        arbitrator.dropPendingBelowPriority(priority - 5)
      }
    }

    const onComplete = (result) => {
      asyncResolve?.(result)
    }

    const validPhases = speakOpts.validPhases ?? null
    const delivery = speakOpts.delivery ?? (speakOpts.shortCue ? 'cue' : 'instruction')
    const isInstruction =
      delivery === 'instruction' ||
      (owner === 'workout' &&
        !speakOpts.shortCue &&
        text.length > 52 &&
        priority <= SPEECH_PRIORITY.wrongExercise)
    const pauseAfterMs =
      isInstruction && category !== 'correction' ? instructionPauseMs : 0

    arbitrator.enqueue(text, {
      priority,
      issueId,
      owner,
      validate: speakOpts.validate ?? undefined,
      validPhases: validPhases ?? undefined,
      shortCue: speakOpts.shortCue === true,
      delivery,
      pauseAfterMs,
      onComplete,
    })

    void pump()
    return Promise.resolve()
  }

  function clearIssue(issueId) {
    if (!issueId) {
      return
    }
    arbitrator.dropStale((item) => item.issueId !== issueId)
    cancelDomSpeech({ issueId })
  }

  /**
   * @param {SpeechOwner} owner
   */
  function cancelOwner(owner) {
    arbitrator.dropPendingByOwner(owner)
    cancelDomSpeech({ owner })
  }

  function pausePlayback() {
    queuePaused = true
    arbitrator.dropPendingByOwner('workout')
    const current = activeDomItem ?? arbitrator.getCurrentItem()
    if (current?.owner === 'workout') {
      cancelDomSpeech({ owner: 'workout', force: true })
    }
  }

  function resumePlayback() {
    queuePaused = false
    void pump()
  }

  function reset() {
    cancelDomSpeech({ force: true })
    arbitrator.reset()
  }

  function dropStaleMessages(validator) {
    arbitrator.dropStale(validator)
  }

  /**
   * @param {string} movementPhase
   */
  function dropPhaseStale(movementPhase) {
    arbitrator.dropInvalidPhases(movementPhase)
  }

  function isSpeaking() {
    return domSpeaking || arbitrator.isSpeaking()
  }

  /** Read-only queue snapshot for development diagnostics. */
  function getDiagnostics() {
    const current = activeDomItem ?? arbitrator.getCurrentItem()
    return {
      speaking: isSpeaking(),
      domSpeaking,
      queuePaused,
      pendingCount: arbitrator.pendingCount(),
      currentOwner: current?.owner ?? null,
      currentPriority: domSpeaking ? domPriority : arbitrator.getCurrentPriority(),
      currentIssueId: current?.issueId ?? null,
      currentTextPreview: current?.text ? current.text.slice(0, 96) : null,
      lastSpoken: lastSpokenCompleted ? { ...lastSpokenCompleted } : null,
      pinnedVoiceUri: getPinnedCoachVoiceUri(),
    }
  }

  return {
    enqueue,
    enqueueAsync,
    clearIssue,
    cancelOwner,
    pausePlayback,
    resumePlayback,
    reset,
    dropStaleMessages,
    dropPhaseStale,
    preloadCoachVoices,
    pinCoachVoiceForSession,
    getPinnedCoachVoiceUri,
    resetPinnedCoachVoice,
    selectCoachVoice,
    scoreCoachVoice,
    getDiagnostics,
    isSpeaking,
    SPEECH_PRIORITY,
    /** @internal test hook */
    _arbitrator: arbitrator,
  }
}