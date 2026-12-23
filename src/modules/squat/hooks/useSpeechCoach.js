import { useCallback, useEffect, useRef, useState } from 'react'
import { preloadCoachVoices, SPEECH_PRIORITY } from '../lib/speechSynthesisCoach.js'

const PROMPTS = {
  ask_understood: 'Hi! Have you understood the squat demonstration?',
  ask_ready: 'Great! Are you ready to start your workout?',
  ask_replay: 'No problem! Would you like me to play the demonstration again?',
  ask_workout: 'Would you like to start your workout?',
  camera_prep: "Great! Let's prepare your camera for the workout.",
  not_ready_ready: "That's completely fine. Take your time.",
  not_ready_workout: 'No problem. Let me know whenever you want to begin.',
}

export const STEPS = {
  ask_understood: 'ask_understood',
  ask_ready: 'ask_ready',
  ask_replay: 'ask_replay',
  ask_workout: 'ask_workout',
  camera_prep: 'camera_prep',
}

const POST_SPEECH_LISTEN_DELAY_MS = 420

function getSpeechRecognition() {
  if (typeof window === 'undefined') {
    return null
  }
  return window.SpeechRecognition || window.webkitSpeechRecognition || null
}

function getSynthesis() {
  if (typeof window === 'undefined') {
    return null
  }
  return window.speechSynthesis ?? null
}

/**
 * @param {string|undefined} error
 * @returns {{ code: string, message: string|null }}
 */
function describeSpeechError(error) {
  switch (error) {
    case 'canceled':
      return { code: 'utterance_cancelled', message: null }
    case 'interrupted':
      return { code: 'playback_interrupted', message: null }
    case 'not-allowed':
      return {
        code: 'playback_not_allowed',
        message: 'Speech playback was blocked. Tap “Retry speech” or use the buttons below.',
      }
    case 'audio-busy':
      return {
        code: 'audio_busy',
        message: 'Audio is busy. Wait a moment and tap “Retry speech”.',
      }
    case 'network':
      return {
        code: 'network',
        message: 'Network error while loading speech. Tap “Retry speech”.',
      }
    case 'synthesis-unavailable':
      return { code: 'api_unavailable', message: 'Speech synthesis is unavailable in this browser.' }
    case 'synthesis-failed':
    case 'language-unavailable':
    case 'voice-unavailable':
      return {
        code: 'voice_unavailable',
        message: 'No suitable voice could speak this prompt. Tap “Retry speech” or read the text.',
      }
    default:
      return {
        code: error ? `playback_error_${error}` : 'playback_error_unknown',
        message: 'Speech playback failed. Tap “Retry speech” or use the on-screen buttons.',
      }
  }
}

/**
 * @param {string|null|undefined} text
 * @param {string|null} [step]
 */
export function classifySpokenAnswer(text, step = null) {
  if (!text || typeof text !== 'string') {
    return null
  }
  const normalized = text.toLowerCase().trim()
  const yes =
    /\b(yes|yeah|yep|yup|sure|ok|okay|correct|i do)\b/.test(normalized)
  const no = /\b(no|nope|not yet|not really|don't|do not|didn't|negative)\b/.test(
    normalized,
  )

  if (step === STEPS.ask_understood) {
    const understood =
      /\b(understood|understand|got it|makes sense|clear|i see)\b/.test(normalized) || yes
    if (understood && !no) {
      return 'yes'
    }
    if (no && !understood) {
      return 'no'
    }
    return null
  }

  if (step === STEPS.ask_ready || step === STEPS.ask_workout) {
    const ready =
      /\b(ready|let's go|lets go|let's start|lets start|begin|start now)\b/.test(normalized) ||
      yes
    if (ready && !no) {
      return 'yes'
    }
    if (no && !ready) {
      return 'no'
    }
    return null
  }

  if (step === STEPS.ask_replay) {
    if (yes && !no) {
      return 'yes'
    }
    if (no && !yes) {
      return 'no'
    }
    return null
  }

  if (yes && !no) {
    return 'yes'
  }
  if (no && !yes) {
    return 'no'
  }
  return null
}

function stepExpectsAnswer(step) {
  return (
    step === STEPS.ask_understood ||
    step === STEPS.ask_ready ||
    step === STEPS.ask_replay ||
    step === STEPS.ask_workout
  )
}

/**
 * @param {object} params
 * @param {import('react').RefObject<import('../lib/speechSynthesisCoach.js').ReturnType<import('../lib/speechSynthesisCoach.js').createSpeechQueue>|null>} params.speechQueueRef
 */
export function useSpeechCoach({ onRequestReplay, active, speechQueueRef }) {
  const [step, setStep] = useState(STEPS.ask_understood)
  const [displayPrompt, setDisplayPrompt] = useState('')
  const [assistantStatus, setAssistantStatus] = useState('idle')
  const [micStatus, setMicStatus] = useState('inactive')
  const [lastHeard, setLastHeard] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [listenHint, setListenHint] = useState('')
  const [playbackStatus, setPlaybackStatus] = useState('idle')
  const [playbackDetail, setPlaybackDetail] = useState('')
  const [canRetrySpeech, setCanRetrySpeech] = useState(false)

  const stepRef = useRef(STEPS.ask_understood)
  const speakingRef = useRef(false)
  const listeningRef = useRef(false)
  const recognitionRef = useRef(null)
  const listenAttemptedRef = useRef(false)
  const mountedRef = useRef(true)
  const applyYesRef = useRef(() => {})
  const applyNoRef = useRef(() => {})

  const speechGenerationRef = useRef(0)
  const speechChainRef = useRef(Promise.resolve())
  const lastSpokenTextRef = useRef('')
  const lastSpeakOptionsRef = useRef(null)
  const unclearStreakRef = useRef(0)

  const recognitionSupported = Boolean(getSpeechRecognition())
  const synthesisApiAvailable = Boolean(getSynthesis())

  const stopListening = useCallback(() => {
    const recognition = recognitionRef.current
    if (!recognition) {
      listeningRef.current = false
      return
    }
    listeningRef.current = false
    recognitionRef.current = null
    setMicStatus((prev) => (prev === 'denied' ? 'denied' : 'inactive'))
    try {
      recognition.onresult = null
      recognition.onerror = null
      recognition.onend = null
      recognition.stop()
    } catch {
      /* ignore */
    }
  }, [])

  const invalidateSpeech = useCallback(() => {
    speechGenerationRef.current += 1
    speakingRef.current = false
    speechQueueRef?.current?.cancelOwner('assistant')
  }, [speechQueueRef])

  const runSpeech = useCallback(
    (text, { onComplete, setStepOnComplete } = {}) => {
      const generation = speechGenerationRef.current

      const run = async () => {
        if (!mountedRef.current) {
          return
        }

        stopListening()
        setDisplayPrompt(text)
        setListenHint('')
        setErrorMessage('')
        setCanRetrySpeech(false)
        lastSpokenTextRef.current = text
        lastSpeakOptionsRef.current = { onComplete, setStepOnComplete }

        const speechQueue = speechQueueRef?.current
        if (!speechQueue || !synthesisApiAvailable) {
          setPlaybackStatus('unsupported')
          setPlaybackDetail('api_unavailable')
          setAssistantStatus('idle')
          if (setStepOnComplete) {
            stepRef.current = setStepOnComplete
            setStep(setStepOnComplete)
          }
          onComplete?.()
          return
        }

        speakingRef.current = true
        setAssistantStatus('speaking')
        setPlaybackStatus('initializing')

        await preloadCoachVoices(350)
        if (!mountedRef.current || generation !== speechGenerationRef.current) {
          return
        }

        setPlaybackStatus('speaking')
        setPlaybackDetail('playing')

        const utteranceGeneration = generation
        const result = await speechQueue.enqueueAsync(text, {
          category: 'assistant',
          owner: 'assistant',
          issueId: `assistant_${utteranceGeneration}`,
          priorityLevel: SPEECH_PRIORITY.assistant,
        })

        if (!mountedRef.current || utteranceGeneration !== speechGenerationRef.current) {
          return
        }

        speakingRef.current = false

        if (!result.ok && result.reason === 'cancelled') {
          setPlaybackStatus('idle')
          setPlaybackDetail('cancelled_intentional')
          setAssistantStatus('idle')
          return
        }

        if (!result.ok && result.reason !== 'completed') {
          const described = describeSpeechError(
            result.reason === 'error' ? undefined : result.reason,
          )
          setPlaybackStatus('failed')
          setPlaybackDetail(described.code)
          setAssistantStatus('idle')
          if (described.message) {
            setErrorMessage(described.message)
            setCanRetrySpeech(true)
          }
          onComplete?.()
          return
        }

        setPlaybackStatus('idle')
        setPlaybackDetail('completed')
        if (setStepOnComplete) {
          stepRef.current = setStepOnComplete
          setStep(setStepOnComplete)
        }
        if (stepRef.current === STEPS.camera_prep) {
          setAssistantStatus('done')
        } else {
          setAssistantStatus('idle')
        }
        onComplete?.()
      }

      speechChainRef.current = speechChainRef.current.then(run, run)
      return speechChainRef.current
    },
    [speechQueueRef, stopListening, synthesisApiAvailable],
  )

  const transitionWithSpeech = useCallback(
    (text, nextStep) => {
      listenAttemptedRef.current = false
      runSpeech(text, { setStepOnComplete: nextStep })
    },
    [runSpeech],
  )

  const retrySpeech = useCallback(() => {
    const text = lastSpokenTextRef.current
    if (!text) {
      return
    }
    const options = lastSpeakOptionsRef.current ?? {}
    runSpeech(text, options)
  }, [runSpeech])

  const applyYes = useCallback(() => {
    const current = stepRef.current
    if (current === STEPS.ask_understood) {
      transitionWithSpeech(PROMPTS.ask_ready, STEPS.ask_ready)
      return
    }
    if (current === STEPS.ask_ready || current === STEPS.ask_workout) {
      transitionWithSpeech(PROMPTS.camera_prep, STEPS.camera_prep)
      return
    }
    if (current === STEPS.ask_replay) {
      onRequestReplay?.()
    }
  }, [onRequestReplay, transitionWithSpeech])

  const applyNo = useCallback(() => {
    const current = stepRef.current
    if (current === STEPS.ask_understood) {
      transitionWithSpeech(PROMPTS.ask_replay, STEPS.ask_replay)
      return
    }
    if (current === STEPS.ask_replay) {
      transitionWithSpeech(PROMPTS.ask_workout, STEPS.ask_workout)
      return
    }
    if (current === STEPS.ask_ready) {
      runSpeech(PROMPTS.not_ready_ready, {
        onComplete: () => transitionWithSpeech(PROMPTS.ask_ready, STEPS.ask_ready),
      })
      return
    }
    if (current === STEPS.ask_workout) {
      runSpeech(PROMPTS.not_ready_workout, {
        onComplete: () => transitionWithSpeech(PROMPTS.ask_workout, STEPS.ask_workout),
      })
    }
  }, [runSpeech, transitionWithSpeech])

  useEffect(() => {
    applyYesRef.current = applyYes
    applyNoRef.current = applyNo
  }, [applyNo, applyYes])

  const processTranscript = useCallback((transcript) => {
    setLastHeard(transcript)
    setAssistantStatus('processing')
    const answer = classifySpokenAnswer(transcript, stepRef.current)
    if (answer === 'yes') {
      unclearStreakRef.current = 0
      applyYesRef.current()
      return
    }
    if (answer === 'no') {
      unclearStreakRef.current = 0
      applyNoRef.current()
      return
    }
    unclearStreakRef.current += 1
    setAssistantStatus('idle')
    setListenHint(
      unclearStreakRef.current >= 2
        ? 'Please tap Yes or No to continue.'
        : 'I did not catch yes or no. Please use the buttons or try again.',
    )
  }, [])

  const startListeningSession = useCallback(
    ({ pushToTalk = false } = {}) => {
      if (!mountedRef.current || speakingRef.current || listeningRef.current) {
        return
      }
      if (speechQueueRef?.current?.isSpeaking?.()) {
        return
      }
      if (!recognitionSupported) {
        setListenHint('Voice input is not supported here. Please use Yes or No.')
        return
      }
      if (!pushToTalk && !stepExpectsAnswer(stepRef.current)) {
        return
      }
      const SpeechRecognitionCtor = getSpeechRecognition()
      if (!SpeechRecognitionCtor) {
        return
      }

      listenAttemptedRef.current = true

      const recognition = new SpeechRecognitionCtor()
      recognition.lang = 'en-IN'
      recognition.interimResults = true
      recognition.continuous = false
      recognition.maxAlternatives = 3

      recognitionRef.current = recognition
      listeningRef.current = true
      setMicStatus('listening')
      setAssistantStatus('listening')
      setListenHint(pushToTalk ? 'Push-to-talk active — speak now.' : 'Listening…')

      recognition.onresult = (event) => {
        if (!mountedRef.current) {
          return
        }
        for (let index = event.resultIndex; index < event.results.length; index += 1) {
          const result = event.results[index]
          const transcript = result[0]?.transcript?.trim() ?? ''
          if (!transcript) {
            continue
          }
          const answer = classifySpokenAnswer(transcript, stepRef.current)
          if (result.isFinal || answer) {
            stopListening()
            listenAttemptedRef.current = false
            processTranscript(transcript)
            return
          }
        }
      }

      recognition.onerror = (event) => {
        if (!mountedRef.current) {
          return
        }
        stopListening()
        listenAttemptedRef.current = false
        setAssistantStatus('idle')

        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setMicStatus('denied')
          setErrorMessage('Microphone permission was denied. Use the Yes and No buttons instead.')
          return
        }
        if (event.error === 'no-speech' || event.error === 'aborted') {
          setListenHint('No speech detected. Tap Yes or No.')
          return
        }
        setListenHint('Voice recognition ended. Please use the on-screen buttons.')
      }

      recognition.onend = () => {
        listeningRef.current = false
        listenAttemptedRef.current = false
        if (mountedRef.current) {
          setMicStatus((prev) => (prev === 'denied' ? 'denied' : 'inactive'))
        }
      }

      try {
        recognition.start()
      } catch {
        stopListening()
        setAssistantStatus('idle')
        setListenHint('Could not start listening. Use the buttons below.')
      }
    },
    [processTranscript, recognitionSupported, speechQueueRef, stopListening],
  )

  const startListening = useCallback(() => {
    startListeningSession({ pushToTalk: false })
  }, [startListeningSession])

  const startPushToTalk = useCallback(() => {
    startListeningSession({ pushToTalk: true })
  }, [startListeningSession])

  useEffect(() => {
    if (!active) {
      listenAttemptedRef.current = false
      return undefined
    }

    listenAttemptedRef.current = false
    stepRef.current = STEPS.ask_understood
    speechChainRef.current = Promise.resolve()
    preloadCoachVoices()
    transitionWithSpeech(PROMPTS.ask_understood, STEPS.ask_understood)

    return () => {
      invalidateSpeech()
    }
  }, [active, invalidateSpeech, transitionWithSpeech])

  useEffect(() => {
    if (!active || speakingRef.current || assistantStatus !== 'idle') {
      return
    }
    if (!stepExpectsAnswer(stepRef.current)) {
      return
    }
    listenAttemptedRef.current = false
    const timer = window.setTimeout(() => {
      if (speechQueueRef?.current?.isSpeaking?.()) {
        return
      }
      startListening()
    }, POST_SPEECH_LISTEN_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [active, assistantStatus, displayPrompt, speechQueueRef, startListening, step])

  const answerYes = useCallback(() => {
    stopListening()
    applyYes()
  }, [applyYes, stopListening])

  const answerNo = useCallback(() => {
    stopListening()
    applyNo()
  }, [applyNo, stopListening])

  const continueManual = useCallback(() => {
    stopListening()
    const current = stepRef.current
    if (current === STEPS.ask_understood) {
      applyYes()
      return
    }
    if (current === STEPS.ask_ready || current === STEPS.ask_workout) {
      applyYes()
      return
    }
    if (current === STEPS.ask_replay) {
      applyNo()
    }
  }, [applyNo, applyYes, stopListening])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      stopListening()
      invalidateSpeech()
    }
  }, [invalidateSpeech, stopListening])

  const showYesNo = stepExpectsAnswer(step)
  const showReplayButton = step === STEPS.ask_replay
  const showContinueManual =
    !recognitionSupported || micStatus === 'denied' || Boolean(listenHint)
  const isCameraPrep = step === STEPS.camera_prep

  return {
    step,
    displayPrompt,
    assistantStatus,
    micStatus,
    lastHeard,
    errorMessage,
    listenHint,
    recognitionSupported,
    synthesisApiAvailable,
    playbackStatus,
    playbackDetail,
    canRetrySpeech,
    retrySpeech,
    showYesNo,
    showReplayButton,
    showContinueManual,
    isCameraPrep,
    cameraPrepMessage: PROMPTS.camera_prep,
    answerYes,
    answerNo,
    continueManual,
    requestReplay: () => {
      stopListening()
      onRequestReplay?.()
    },
    startPushToTalk,
    stopPushToTalk: stopListening,
  }
}