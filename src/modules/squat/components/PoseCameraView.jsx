import { useEffect, useRef } from 'react'
import { usePoseLandmarker } from '../hooks/usePoseLandmarker.js'
import WorkoutCountdownOverlay from './WorkoutCountdownOverlay.jsx'

function PoseCameraView({
  videoRef,
  cameraActive,
  trackingHealthRef,
  lockSelectedPerson = false,
  countdownDisplayToken,
  countdownShowCancel,
  onCancelCountdown,
  onTrackingReadyChange,
  onPoseStatusChange,
  poseControlsRef,
  squatSnapshotOutRef,
  formOverlayRef,
}) {
  const canvasRef = useRef(null)
  const lockRef = useRef(false)
  const {
    modelStatus,
    modelError,
    bodyStatusMessage,
    bodyStatusKey,
    selectionStatusMessage,
    selectionStatusKey,
    trackingReady,
    trackingHealthRef: poseTrackingHealthRef,
    squatSnapshotRef,
    stopDetection,
  } = usePoseLandmarker({
    videoRef,
    canvasRef,
    enabled: cameraActive,
    lockSelectedPersonRef: lockRef,
    formOverlayRef,
  })

  useEffect(() => {
    lockRef.current = lockSelectedPerson
  }, [lockSelectedPerson])

  useEffect(() => {
    onTrackingReadyChange?.(trackingReady)
  }, [onTrackingReadyChange, trackingReady])

  useEffect(() => {
    onPoseStatusChange?.({
      bodyStatusKey,
      bodyStatusMessage,
      selectionStatusKey,
      selectionStatusMessage,
      modelStatus,
      trackingReady,
    })
  }, [
    bodyStatusKey,
    bodyStatusMessage,
    modelStatus,
    onPoseStatusChange,
    selectionStatusKey,
    selectionStatusMessage,
    trackingReady,
  ])

  useEffect(() => {
    if (!squatSnapshotOutRef) {
      return undefined
    }
    squatSnapshotOutRef.current = squatSnapshotRef
    return () => {
      squatSnapshotOutRef.current = null
    }
  }, [squatSnapshotOutRef, squatSnapshotRef])

  useEffect(() => {
    if (!poseControlsRef) {
      return undefined
    }
    poseControlsRef.current = { stopDetection }
    return () => {
      poseControlsRef.current = null
    }
  }, [poseControlsRef, stopDetection])

  useEffect(() => {
    const video = videoRef.current
    if (!video || !cameraActive) {
      return undefined
    }
    video.muted = true
    video.playsInline = true
    const ensurePlay = () => {
      if (video.srcObject) {
        void video.play().catch(() => {})
      }
    }
    ensurePlay()
    video.addEventListener('loadedmetadata', ensurePlay)
    return () => video.removeEventListener('loadedmetadata', ensurePlay)
  }, [cameraActive, videoRef])

  useEffect(() => {
    if (!trackingHealthRef || !cameraActive) {
      return undefined
    }
    const sync = () => {
      trackingHealthRef.current = poseTrackingHealthRef.current
    }
    const id = window.setInterval(sync, 50)
    return () => {
      window.clearInterval(id)
      trackingHealthRef.current = false
    }
  }, [cameraActive, poseTrackingHealthRef, trackingHealthRef])

  return (
    <div className="pose-camera-view">
      <div className="pose-camera-view__frame pose-camera-view__frame--mirror">
        <video
          ref={videoRef}
          className="pose-camera-view__video"
          playsInline
          muted
          autoPlay
        />
        <canvas ref={canvasRef} className="pose-camera-view__canvas" />
        <WorkoutCountdownOverlay
          displayToken={countdownDisplayToken}
          showCancel={countdownShowCancel}
          onCancel={onCancelCountdown}
        />
      </div>

      <div className="pose-camera-view__status-row">
        <p className="pose-camera-view__model-status" role="status">
          Pose model:{' '}
          {modelStatus === 'idle' && 'waiting for camera'}
          {modelStatus === 'loading' && 'loading…'}
          {modelStatus === 'ready' && 'ready'}
          {modelStatus === 'error' && 'failed to load'}
        </p>
        <p className="pose-camera-view__selection-status" role="status" aria-live="polite">
          {cameraActive ? selectionStatusMessage : 'Person selection pending'}
        </p>
        <p
          className={`pose-camera-view__body-status pose-camera-view__body-status--${bodyStatusKey}`}
          role="status"
          aria-live="polite"
        >
          {cameraActive ? bodyStatusMessage : 'Camera is starting…'}
        </p>
      </div>

      {modelError && (
        <p className="pose-camera-view__error" role="alert">
          {modelError}
        </p>
      )}
    </div>
  )
}

export default PoseCameraView