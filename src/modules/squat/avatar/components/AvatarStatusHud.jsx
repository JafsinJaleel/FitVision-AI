import { useEffect, useState } from 'react'

/**
 * @param {{
 *   driverHandlesRef?: import('react').MutableRefObject<import('../hooks/useAvatarPoseDriver.js').AvatarPoseDriverHandles|null>,
 *   fallbackStatusRef: import('react').RefObject<{ tracking: boolean, visibleCount: number, frameId: number|null, grounded: boolean }>,
 *   modelStatus?: string,
 *   cameraStatus?: string,
 *   poseMessage?: string,
 * }} props
 */
function AvatarStatusHud({
  driverHandlesRef,
  fallbackStatusRef,
  modelStatus = '—',
  cameraStatus = '—',
  poseMessage = '',
}) {
  const [hud, setHud] = useState({
    tracking: false,
    visibleCount: 0,
    frameId: null,
    grounded: false,
  })

  useEffect(() => {
    const id = window.setInterval(() => {
      const statusRef = driverHandlesRef?.current?.statusRef ?? fallbackStatusRef
      const s = statusRef.current
      setHud({
        tracking: s.tracking,
        visibleCount: s.visibleCount,
        frameId: s.frameId,
        grounded: s.grounded,
      })
    }, 250)
    return () => window.clearInterval(id)
  }, [driverHandlesRef, fallbackStatusRef])

  return (
    <div className="avatar-status-hud" aria-live="polite">
      <p className="avatar-status-hud__title">Avatar sandbox (debug skeleton)</p>
      <ul className="avatar-status-hud__list">
        <li>
          <span>Camera</span>
          <strong>{cameraStatus}</strong>
        </li>
        <li>
          <span>Pose model</span>
          <strong>{modelStatus}</strong>
        </li>
        <li>
          <span>3D tracking</span>
          <strong>{hud.tracking ? 'Live' : 'Waiting'}</strong>
        </li>
        <li>
          <span>Visible joints</span>
          <strong>
            {hud.visibleCount}
            /33
          </strong>
        </li>
        <li>
          <span>Frame</span>
          <strong>{hud.frameId ?? '—'}</strong>
        </li>
        <li>
          <span>Floor lock</span>
          <strong>{hud.grounded ? 'Ankles' : 'Estimate'}</strong>
        </li>
      </ul>
      {poseMessage ? (
        <p className="avatar-status-hud__pose">{poseMessage}</p>
      ) : (
        <p className="avatar-status-hud__note">
          This is a temporary debug skeleton, not the final anatomical character.
        </p>
      )}
    </div>
  )
}

export default AvatarStatusHud