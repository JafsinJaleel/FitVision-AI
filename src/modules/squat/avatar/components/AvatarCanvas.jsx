import { Component, Suspense } from 'react'
import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import AvatarSceneRoot from './AvatarSceneRoot.jsx'
import { AVATAR_SCENE_CONFIG } from '../config/avatarSceneConfig.js'

const CAMERA = AVATAR_SCENE_CONFIG.camera

class AvatarCanvasErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { failed: false }
  }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="avatar-canvas-fallback" role="alert">
          <p>3D preview unavailable</p>
          <p className="avatar-canvas-fallback__hint">
            WebGL failed to start. Pose tracking and the squat workout are unaffected.
          </p>
        </div>
      )
    }
    return this.props.children
  }
}

/**
 * @param {{
 *   snapshotRef: import('react').RefObject<{ current: import('../../lib/squatLandmarks.js').SquatLandmarkSnapshot|null }>|null|undefined,
 *   driverHandlesRef?: import('react').MutableRefObject<import('../hooks/useAvatarPoseDriver.js').AvatarPoseDriverHandles|null>,
 *   className?: string,
 * }} props
 */
function AvatarCanvas({ snapshotRef, driverHandlesRef, className = '' }) {
  return (
    <AvatarCanvasErrorBoundary>
      <div className={`avatar-canvas-wrap ${className}`.trim()}>
        <Suspense
          fallback={
            <div className="avatar-canvas-fallback" role="status">
              Loading 3D preview…
            </div>
          }
        >
          <Canvas
            className="avatar-canvas"
            dpr={[1, 1.5]}
            camera={{
              position: CAMERA.position,
              fov: CAMERA.fov,
              near: CAMERA.near,
              far: CAMERA.far,
            }}
            gl={{ antialias: true, powerPreference: 'high-performance' }}
            onCreated={({ gl }) => {
              gl.setClearColor(AVATAR_SCENE_CONFIG.background)
            }}
          >
            <OrbitControls
              enablePan={false}
              target={CAMERA.lookAt}
              minPolarAngle={Math.PI / 3}
              maxPolarAngle={Math.PI / 2.05}
              minDistance={1.6}
              maxDistance={4.5}
            />
            <AvatarSceneRoot snapshotRef={snapshotRef} driverHandlesRef={driverHandlesRef} />
          </Canvas>
        </Suspense>
      </div>
    </AvatarCanvasErrorBoundary>
  )
}

export default AvatarCanvas