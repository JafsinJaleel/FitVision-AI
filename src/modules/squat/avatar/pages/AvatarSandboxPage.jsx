import { useRef } from 'react'
import { useCamera } from '../../hooks/useCamera.js'
import { usePoseLandmarker } from '../../hooks/usePoseLandmarker.js'
import AvatarCanvas from '../components/AvatarCanvas.jsx'
import AvatarStatusHud from '../components/AvatarStatusHud.jsx'
import '../avatar-sandbox.css'

function AvatarSandboxPage() {
  const canvasRef = useRef(null)
  const lockRef = useRef(false)
  const formOverlayRef = useRef({ issueIndices: new Set(), formOk: true, diagnostics: null })
  const avatarDriverHandlesRef = useRef(null)
  const fallbackStatusRef = useRef({
    tracking: false,
    visibleCount: 0,
    frameId: null,
    grounded: false,
  })

  const { videoRef, status: cameraStatus, error: cameraError, isActive, start } = useCamera({
    autoStart: true,
  })

  const {
    modelStatus,
    modelError,
    selectionStatusMessage,
    squatSnapshotRef,
    trackingReady,
  } = usePoseLandmarker({
    videoRef,
    canvasRef,
    enabled: isActive,
    lockSelectedPersonRef: lockRef,
    formOverlayRef,
  })

  return (
    <div className="avatar-sandbox">
      <header className="avatar-sandbox__header">
        <h1>SCHOGYM FitVision — 3D avatar sandbox</h1>
        <p>
          Development-only page. Debug skeleton mirrors smoothed MediaPipe landmarks (read-only).
          Not integrated with the main squat workout screen.
        </p>
        <p className="avatar-sandbox__link-hint">
          URL: <code>/avatar-sandbox.html</code> (separate entry; main app unchanged)
        </p>
      </header>

      <div className="avatar-sandbox__layout">
        <section className="avatar-sandbox__camera" aria-label="Live camera preview">
          <div className="avatar-sandbox__video-wrap avatar-sandbox__video-wrap--mirror">
            <video ref={videoRef} className="avatar-sandbox__video" playsInline muted autoPlay />
            <canvas ref={canvasRef} className="avatar-sandbox__pose-canvas" />
          </div>
          {cameraError && (
            <div className="avatar-sandbox__alert" role="alert">
              <p>{cameraError}</p>
              <button type="button" className="avatar-sandbox__btn" onClick={() => void start()}>
                Retry camera
              </button>
            </div>
          )}
          {modelError && (
            <p className="avatar-sandbox__alert" role="alert">
              {modelError}
            </p>
          )}
          <AvatarStatusHud
            driverHandlesRef={avatarDriverHandlesRef}
            fallbackStatusRef={fallbackStatusRef}
            cameraStatus={cameraStatus}
            modelStatus={modelStatus}
            poseMessage={selectionStatusMessage}
          />
        </section>

        <section className="avatar-sandbox__avatar" aria-label="3D debug skeleton side view">
          <AvatarCanvas
            snapshotRef={squatSnapshotRef}
            driverHandlesRef={avatarDriverHandlesRef}
            className="avatar-sandbox__canvas"
          />
          {!trackingReady && (
            <p className="avatar-sandbox__waiting" role="status">
              Centre your full body in the camera to drive the 3D skeleton.
            </p>
          )}
        </section>
      </div>
    </div>
  )
}

export default AvatarSandboxPage