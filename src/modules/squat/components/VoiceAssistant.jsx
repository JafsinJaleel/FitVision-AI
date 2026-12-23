import { useEffect } from 'react'
import { useSpeechCoach } from '../hooks/useSpeechCoach.js'

function VoiceAssistantIcon({ className }) {
  return (
    <svg
      className={className}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <circle cx="32" cy="32" r="30" stroke="currentColor" strokeWidth="2" opacity="0.35" />
      <circle cx="32" cy="26" r="10" stroke="currentColor" strokeWidth="2" />
      <path
        d="M20 42c0-8 5.4-14 12-14s12 6 12 14"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M32 50v6M24 56h16"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M44 22c3 3 5 7 5 11"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M48 18c5 5 8 11 8 18"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.6"
      />
    </svg>
  )
}

function statusLabel(assistantStatus, micStatus) {
  if (assistantStatus === 'speaking') {
    return 'Assistant is speaking'
  }
  if (assistantStatus === 'listening' || micStatus === 'listening') {
    return 'Listening for your answer'
  }
  if (assistantStatus === 'processing') {
    return 'Processing your response'
  }
  if (assistantStatus === 'done') {
    return 'Session ready for camera setup'
  }
  return 'Waiting for your response'
}

function speechOutputLabel(apiAvailable, playbackStatus, playbackDetail) {
  if (!apiAvailable) {
    return 'Speech output: API unavailable'
  }
  if (playbackStatus === 'initializing') {
    return 'Speech output: loading voices…'
  }
  if (playbackStatus === 'speaking') {
    return 'Speech output: speaking'
  }
  if (playbackStatus === 'failed') {
    return `Speech output: failed (${playbackDetail || 'error'})`
  }
  if (playbackStatus === 'unsupported') {
    return 'Speech output: unsupported'
  }
  return 'Speech output: ready (idle)'
}

function micLabel(micStatus, recognitionSupported) {
  if (!recognitionSupported) {
    return 'Microphone: voice input not supported in this browser'
  }
  if (micStatus === 'denied') {
    return 'Microphone: permission denied'
  }
  if (micStatus === 'listening') {
    return 'Microphone: active'
  }
  return 'Microphone: idle'
}

function VoiceAssistant({ active, speechQueueRef, onRequestReplay, onBack, onEnterCameraSetup }) {
  const coach = useSpeechCoach({ active, speechQueueRef, onRequestReplay })

  const {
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
    cameraPrepMessage,
    answerYes,
    answerNo,
    continueManual,
    requestReplay,
    startPushToTalk,
    stopPushToTalk,
  } = coach

  const speaking = assistantStatus === 'speaking'

  useEffect(() => {
    if (!active || !isCameraPrep || assistantStatus !== 'done') {
      return
    }
    onEnterCameraSetup?.()
  }, [active, assistantStatus, isCameraPrep, onEnterCameraSetup])

  return (
    <section className="voice-assistant" aria-labelledby="voice-assistant-heading">
      <header className="demo-stage__header">
        <h2 id="voice-assistant-heading">Voice assistant</h2>
        <p>Answer out loud or use the buttons below.</p>
      </header>

      <div className="voice-assistant__card">
        <div className="voice-assistant__avatar-wrap">
          <VoiceAssistantIcon
            className={`voice-assistant__avatar${speaking ? ' voice-assistant__avatar--speaking' : ''}`}
          />
        </div>

        <p className="voice-assistant__status" role="status" aria-live="polite">
          {statusLabel(assistantStatus, micStatus)}
        </p>

        <blockquote className="voice-assistant__prompt">
          {isCameraPrep ? cameraPrepMessage : displayPrompt || '…'}
        </blockquote>

        <ul className="voice-assistant__meta" aria-label="Voice session status">
          <li
            className={`voice-assistant__pill${micStatus === 'listening' ? ' voice-assistant__pill--active' : ''}`}
          >
            {micLabel(micStatus, recognitionSupported)}
          </li>
          <li
            className={`voice-assistant__pill${
              playbackStatus === 'speaking' ? ' voice-assistant__pill--active' : ''
            }`}
          >
            {speechOutputLabel(synthesisApiAvailable, playbackStatus, playbackDetail)}
          </li>
          <li className="voice-assistant__pill">
            Voice recognition: {recognitionSupported ? 'available' : 'unavailable'}
          </li>
        </ul>

        {lastHeard && (
          <p className="voice-assistant__heard">
            Last heard: <span>{lastHeard}</span>
          </p>
        )}

        {errorMessage && (
          <p className="voice-assistant__error" role="alert">
            {errorMessage}
          </p>
        )}

        {listenHint && !errorMessage && (
          <p className="voice-assistant__hint">{listenHint}</p>
        )}

        {!recognitionSupported && (
          <p className="voice-assistant__compat" role="note">
            This browser does not support the Web Speech recognition API (common in Firefox).
            Use the Yes, No, and Continue buttons.
          </p>
        )}

        {isCameraPrep && (
          <div className="demo-stage__complete-panel voice-assistant__camera-panel">
            <p>{cameraPrepMessage}</p>
            <p className="voice-assistant__camera-next">
              Opening camera setup… or use the button below.
            </p>
          </div>
        )}
      </div>

      <div className="demo-stage__actions demo-stage__actions--row voice-assistant__actions">
        {recognitionSupported && showYesNo && !isCameraPrep && (
          <button
            type="button"
            className="btn btn--ghost"
            disabled={speaking}
            onMouseDown={startPushToTalk}
            onMouseUp={stopPushToTalk}
            onMouseLeave={stopPushToTalk}
            onTouchStart={(event) => {
              event.preventDefault()
              startPushToTalk()
            }}
            onTouchEnd={stopPushToTalk}
          >
            Hold to speak
          </button>
        )}

        {showYesNo && !isCameraPrep && (
          <>
            <button
              type="button"
              className="btn btn--primary"
              disabled={speaking}
              onClick={answerYes}
            >
              Yes
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              disabled={speaking}
              onClick={answerNo}
            >
              No
            </button>
          </>
        )}

        {showReplayButton && (
          <button
            type="button"
            className="btn btn--ghost"
            disabled={speaking}
            onClick={requestReplay}
          >
            Replay Demo
          </button>
        )}

        {showContinueManual && showYesNo && !isCameraPrep && (
          <button
            type="button"
            className="btn btn--ghost"
            disabled={speaking}
            onClick={continueManual}
          >
            Continue
          </button>
        )}

        {canRetrySpeech && !speaking && (
          <button type="button" className="btn btn--ghost" onClick={retrySpeech}>
            Retry speech
          </button>
        )}

        {isCameraPrep && (
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => onEnterCameraSetup?.()}
          >
            Open camera setup
          </button>
        )}

        <button type="button" className="btn btn--ghost" onClick={onBack}>
          ← Back to exercises
        </button>
      </div>
    </section>
  )
}

export default VoiceAssistant