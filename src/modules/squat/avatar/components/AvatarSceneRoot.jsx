import { useLayoutEffect } from 'react'
import { AvatarPoseContext } from '../context/AvatarPoseContext.js'
import { useAvatarPoseDriver } from '../hooks/useAvatarPoseDriver.js'
import { AVATAR_SCENE_CONFIG } from '../config/avatarSceneConfig.js'
import AvatarDebugSkeleton from './AvatarDebugSkeleton.jsx'

/**
 * @param {{
 *   snapshotRef: import('react').RefObject<{ current: import('../../lib/squatLandmarks.js').SquatLandmarkSnapshot|null }>|null|undefined,
 *   driverHandlesRef?: import('react').MutableRefObject<import('../hooks/useAvatarPoseDriver.js').AvatarPoseDriverHandles|null>,
 * }} props
 */
function AvatarSceneRoot({ snapshotRef, driverHandlesRef }) {
  const driver = useAvatarPoseDriver(snapshotRef)
  const { grid } = AVATAR_SCENE_CONFIG

  useLayoutEffect(() => {
    if (driverHandlesRef) {
      driverHandlesRef.current = driver
    }
  }, [driver, driverHandlesRef])

  return (
    <AvatarPoseContext.Provider value={driver}>
      <ambientLight intensity={AVATAR_SCENE_CONFIG.lights.ambientIntensity} />
      <directionalLight
        position={AVATAR_SCENE_CONFIG.lights.keyPosition}
        intensity={AVATAR_SCENE_CONFIG.lights.keyIntensity}
      />
      <directionalLight
        position={AVATAR_SCENE_CONFIG.lights.fillPosition}
        intensity={0.45}
      />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, grid.y, 0]} receiveShadow>
        <planeGeometry args={[grid.size, grid.size]} />
        <meshStandardMaterial color="#1a2230" roughness={0.92} metalness={0.05} />
      </mesh>
      <gridHelper args={[grid.size, grid.divisions, '#2dd4bf', '#243044']} position={[0, grid.y + 0.001, 0]} />
      <AvatarDebugSkeleton />
    </AvatarPoseContext.Provider>
  )
}

export default AvatarSceneRoot