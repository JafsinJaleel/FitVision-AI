import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BODY_STATUS } from '../lib/poseConfig.js'
import { useCamera } from '../hooks/useCamera.js'
import { useSquatWorkoutSession } from '../hooks/useSquatWorkoutSession.js'
import { useWorkoutCountdown } from '../hooks/useWorkoutCountdown.js'
import { useSquatRepAnalyzer } from '../hooks/useSquatRepAnalyzer.js'
import { useWorkoutVoiceCoach } from '../hooks/useWorkoutVoiceCoach.js'
import { useActivityVoiceCoach } from '../hooks/useActivityVoiceCoach.js'
import PoseCameraView from './PoseCameraView.jsx'
import WorkoutDashboard from './WorkoutDashboard.jsx'
import SquatDevDiagnosticsPanel from './SquatDevDiagnosticsPanel.jsx'

const POSITION_HOLD_MS = 650

function cameraStatusLabel(status) {
  if (status === 'starting') {
    return 'Camera: starting…'
  }
  if (status === 'active') {
    return 'Camera: active'
  }
  if (status === 'error') {
    return 'Camera: error'
  }
  return 'Camera: stopped'
}

function CameraSetup({ onBack, speechQueueRef }) {
  const {
    videoRef,
    status: cameraStatus,
    error: cameraError,
    errorCode,
    isActive,
    isStarting,
    start: retryCamera,
    stop: stopCamera,
  } = useCamera({ autoStart: true })

  const trackingHealthRef = useRef(false)
  const squatSnapshotLinkRef = useRef(null)
  const formOverlayRef = useRef({ issueIndices: new Set(), formOk: true, diagnostics: null })
  const repDiagnosticsRef = useRef(null)
  const analyzerDiagnosticRef = useRef(null)
  const workoutTrackingHealthyRef = useRef(false)
  const poseControlsRef = useRef(null)
  const readySinceRef = useRef(null)
  const autoCountdownStartedRef = useRef(false)
  const [personLocked, setPersonLocked] = useState(false)

  const [trackingReady, setTrackingReady] = useState(false)
  const [poseStatus, setPoseStatus] = useState({
    bodyStatusKey: 'position',
    bodyStatusMessage: BODY_STATUS.position,
    selectionStatusKey: 'no_suitable_central_person',
    selectionStatusMessage: '',
    modelStatus: 'idle',
  })
  const [countdownNotice, setCountdownNotice] = useState('')
  const [repDiagnostics, setRepDiagnostics] = useState(null)
  const [formViewUi, setFormViewUi] = useState({ label: '', confidence: 0, checks: [] })

  const session = useSquatWorkoutSession()
  const movementBridge = useMemo(() => session.getMovementBridge(), [session])
  const sessionRef = useRef(session)
  const onRepRef = useRef(null)

  useEffect(() => {
    sessionRef.current = session
    onRepRef.current = (snapshot) => session.handleFsmRep(snapshot)
  })

  const { speakWorkout, resumeWorkoutVoice } = useWorkoutVoiceCoach({
    enabled: session.workoutActive && !session.ended,
    movementBridge,
    sessionRef,
    speechQueueRef,
  })

  useEffect(() => {
    const queue = speechQueueRef?.current
    return () => {
      queue?.cancelOwner('workout')
    }
  }, [speechQueueRef])

  const handleCountdownComplete = useCallback(() => {
    setCountdownNotice('')
    setPersonLocked(true)
    resumeWorkoutVoice()
    session.beginWorkout()
  }, [resumeWorkoutVoice, session])

  const handleCountdownCancel = useCallback(() => {
    setPersonLocked(false)
    autoCountdownStartedRef.current = false
    readySinceRef.current = null
    setCountdownNotice('Countdown cancelled. Adjust your position, then hold steady to try again.')
  }, [])

  const {
    active: countdownActive,
    displayToken,
    startCountdown,
    cancelCountdown,
  } = useWorkoutCountdown({
    isHealthy: () => trackingHealthRef.current,
    onComplete: handleCountdownComplete,
    onCancel: handleCountdownCancel,
  })

  const repEngineActive =
    session.workoutActive &&
    !session.paused &&
    !session.ended &&
    !countdownActive &&
    personLocked &&
    session.workoutPhase !== 'rest' &&
    session.workoutPhase !== 'completed'

  useSquatRepAnalyzer({
    snapshotRef: squatSnapshotLinkRef,
    active: repEngineActive,
    resetKey: session.repEngineResetKey,
    movementBridge,
    onRepRef,
    formOverlayRef,
    repDiagnosticsRef,
    sessionRef,
    workoutTrackingHealthyRef,
    analyzerDiagnosticRef: import.meta.env.DEV ? analyzerDiagnosticRef : undefined,
  })

  const devDiagSources = useMemo(
    () => ({
      trackingHealthRef,
      workoutTrackingHealthyRef,
      poseStatus,
      analyzerDiagnosticRef,
      sessionRef,
      lastRepVerdict: session.lastRepVerdict,
      speechQueueRef,
    }),
    [poseStatus, session.lastRepVerdict, speechQueueRef],
  )

  useEffect(() => {
    if (!import.meta.env.DEV) {
      return undefined
    }
    const id = window.setInterval(() => {
      setRepDiagnostics(repDiagnosticsRef.current)
      const overlay = formOverlayRef.current
      if (overlay) {
        setFormViewUi({
          label: overlay.viewLabel ?? '',
          confidence: overlay.viewConfidence ?? 0,
          checks: overlay.availableChecks ?? [],
        })
      }
    }, 400)
    return () => window.clearInterval(id)
  }, [])

  useActivityVoiceCoach({
    enabled: session.workoutActive && !session.paused && !session.ended,
    sessionRef,
    speak: speakWorkout,
    speechQueueRef,
  })

  const stopMedia = useCallback(() => {
    cancelCountdown()
    poseControlsRef.current?.stopDetection?.()
    stopCamera()
    setPersonLocked(false)
    autoCountdownStartedRef.current = false
    readySinceRef.current = null
  }, [cancelCountdown, stopCamera])

  const handleBack = useCallback(() => {
    stopMedia()
    session.resetSession()
    onBack()
  }, [onBack, session, stopMedia])

  const handleEndWorkout = useCallback(() => {
    session.endWorkout()
    stopMedia()
  }, [session, stopMedia])

  useEffect(() => {
    const controls = poseControlsRef
    return () => {
      cancelCountdown()
      controls.current?.stopDetection?.()
      stopCamera()
    }
  }, [cancelCountdown, stopCamera])

  const flowPhase = (() => {
    if (session.ended) {
      return 'ended'
    }
    if (countdownActive) {
      return 'countdown'
    }
    if (session.workoutActive) {
      return 'workout'
    }
    if (
      cameraStatus === 'error' ||
      !isActive ||
      isStarting ||
      poseStatus.modelStatus === 'loading' ||
      poseStatus.modelStatus === 'idle'
    ) {
      return 'initializing'
    }
    return 'positioning'
  })()

  useEffect(() => {
    if (flowPhase !== 'positioning' || countdownActive || !trackingReady) {
      readySinceRef.current = null
      return undefined
    }

    if (readySinceRef.current == null) {
      readySinceRef.current = performance.now()
    }

    const id = window.setInterval(() => {
      if (autoCountdownStartedRef.current) {
        return
      }
      if (!trackingHealthRef.current) {
        readySinceRef.current = performance.now()
        return
      }
      const startedAt = readySinceRef.current ?? performance.now()
      if (performance.now() - startedAt >= POSITION_HOLD_MS) {
        autoCountdownStartedRef.current = true
        setPersonLocked(true)
        setCountdownNotice('')
        startCountdown()
      }
    }, 100)

    return () => window.clearInterval(id)
  }, [countdownActive, flowPhase, startCountdown, trackingReady])

  const positioningHint =
    poseStatus.bodyStatusKey === 'moveBack'
      ? BODY_STATUS.moveBack
      : poseStatus.bodyStatusKey === 'ready'
        ? 'Hold steady — countdown will begin automatically.'
        : BODY_STATUS.position

  const showDashboard = flowPhase === 'workout' || session.ended
  const lockSelectedPerson = personLocked

  return (
    <section
      className={`camera-setup${showDashboard ? ' camera-setup--workout' : ' camera-setup--prep'}`}
      aria-labelledby="camera-setup-heading"
    >
      <header className="demo-stage__header">
        <h2 id="camera-setup-heading">
          {flowPhase === 'workout'
            ? 'Squat workout'
            : flowPhase === 'countdown'
              ? 'Get ready'
              : 'Camera preparation'}
        </h2>
        <p>
          {flowPhase === 'workout'
            ? 'Complete three practice squats, then official reps will count toward your set.'
            : flowPhase === 'countdown'
              ? 'Hold your position until START.'
              : 'We will turn on your camera and begin when you are centred with full-body visibility.'}
        </p>
      </header>

      <div className="camera-setup__status-bar">
        <span
          className={`camera-setup__pill${
            isActive ? ' camera-setup__pill--active' : ''
          }${isStarting ? ' camera-setup__pill--loading' : ''}`}
        >
          {cameraStatusLabel(cameraStatus)}
        </span>
        <span className="camera-setup__pill">
          Pose: {poseStatus.modelStatus === 'ready' ? 'active' : poseStatus.modelStatus}
        </span>
        {flowPhase === 'countdown' && (
          <span className="camera-setup__pill camera-setup__pill--countdown">Countdown</span>
        )}
        {flowPhase === 'workout' && (
          <span className="camera-setup__pill camera-setup__pill--workout">Workout</span>
        )}
      </div>

      {(isStarting || (flowPhase === 'initializing' && cameraStatus !== 'error')) && (
        <p className="camera-setup__loading" role="status">
          Initializing camera and pose detection…
        </p>
      )}

      {cameraError && (
        <div className="camera-setup__error-panel" role="alert">
          <p className="camera-setup__error">{cameraError}</p>
          <button type="button" className="btn btn--primary" onClick={() => void retryCamera()}>
            Retry camera
          </button>
        </div>
      )}

      {countdownNotice && flowPhase === 'positioning' && (
        <p className="camera-setup__cancel-notice" role="status">
          {countdownNotice}
        </p>
      )}

      {!showDashboard && flowPhase === 'positioning' && isActive && (
        <p className="camera-setup__position-hint" role="status">
          {positioningHint}
        </p>
      )}

      {import.meta.env.DEV && (
        <SquatDevDiagnosticsPanel sources={devDiagSources} />
      )}

      <div className={`workout-layout${showDashboard ? ' workout-layout--with-dashboard' : ''}`}>
        <PoseCameraView
          videoRef={videoRef}
          cameraActive={isActive}
          trackingHealthRef={trackingHealthRef}
          lockSelectedPerson={lockSelectedPerson}
          countdownDisplayToken={countdownActive ? displayToken : null}
          countdownShowCancel={countdownActive}
          onCancelCountdown={cancelCountdown}
          onTrackingReadyChange={setTrackingReady}
          onPoseStatusChange={setPoseStatus}
          poseControlsRef={poseControlsRef}
          squatSnapshotOutRef={squatSnapshotLinkRef}
          formOverlayRef={formOverlayRef}
        />

        {showDashboard && (
          <WorkoutDashboard
            workoutPhase={session.workoutPhase}
            setRepsInSet={session.setRepsInSet}
            repsPerSet={session.repsPerSet}
            totalOfficialReps={session.totalOfficialReps}
            practiceReps={session.practiceReps}
            practiceRepTarget={session.practiceRepTarget}
            practiceComplete={session.practiceComplete}
            practiceAssessment={session.practiceAssessment}
            calibrationMessage={session.calibrationMessage}
            currentSet={session.currentSet}
            totalSets={session.totalSets}
            elapsedLabel={session.elapsedLabel}
            restRemainingLabel={session.restRemainingLabel}
            movementPhase={session.movementPhase}
            trackingReady={trackingReady && personLocked}
            selectionLabel={poseStatus.selectionStatusMessage}
            bodyStatusMessage={poseStatus.bodyStatusMessage}
            postureFeedback={session.postureFeedback}
            lastRepVerdict={session.lastRepVerdict}
            repDiagnostics={repDiagnostics}
            formViewLabel={formViewUi.label}
            formViewConfidence={formViewUi.confidence}
            formChecksAvailable={formViewUi.checks}
            paused={session.paused}
            ended={session.ended}
            onPause={session.pauseWorkout}
            onResume={session.resumeWorkout}
            onEnd={handleEndWorkout}
          />
        )}
      </div>

      <div className="demo-stage__actions demo-stage__actions--row camera-setup__actions">
        {session.ended ? (
          <button type="button" className="btn btn--primary" onClick={handleBack}>
            Back to voice assistant
          </button>
        ) : (
          <button type="button" className="btn btn--ghost" onClick={handleBack} disabled={countdownActive}>
            ← Back
          </button>
        )}
        {errorCode === 'permission_denied' && (
          <p className="camera-setup__hint">
            Grant camera permission in the browser site settings, then tap Retry camera.
          </p>
        )}
      </div>
    </section>
  )
}

export default CameraSetup