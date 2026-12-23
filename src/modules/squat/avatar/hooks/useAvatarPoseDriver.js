import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { readSnapshot } from '../lib/snapshotReader.js'
import { computeJointPositions } from '../lib/jointPositions.js'
import { createPositionSmoothingState, updateSmoothedPositions } from '../lib/positionSmoothing.js'

/**
 * @typedef {ReturnType<typeof useAvatarPoseDriver>} AvatarPoseDriverHandles
 */

/**
 * Drives debug skeleton positions from a read-only squat snapshot ref (no React state per frame).
 *
 * @param {import('react').RefObject<{ current: import('../../lib/squatLandmarks.js').SquatLandmarkSnapshot|null }>|null|undefined} snapshotRef
 */
export function useAvatarPoseDriver(snapshotRef) {
  const positionsRef = useRef(/** @type {Float32Array|null} */ (null))
  const smoothStateRef = useRef(null)
  const visibleRef = useRef(/** @type {Uint8Array|null} */ (null))
  const statusRef = useRef({
    tracking: false,
    visibleCount: 0,
    frameId: null,
    grounded: false,
  })

  if (smoothStateRef.current == null) {
    smoothStateRef.current = createPositionSmoothingState()
  }

  useFrame(() => {
    const snap = readSnapshot(snapshotRef)
    if (!snap) {
      statusRef.current.tracking = false
      return
    }

    const { targets, reliable, visibleCount, grounded } = computeJointPositions(snap.poseLandmarks)
    const timestampMs = snap.timestampMs ?? performance.now()
    const smoothed = updateSmoothedPositions(
      smoothStateRef.current,
      targets,
      reliable,
      timestampMs,
    )
    positionsRef.current = smoothed
    visibleRef.current = smoothStateRef.current.visible
    statusRef.current = {
      tracking: visibleCount >= 8,
      visibleCount,
      frameId: snap.frameId,
      grounded,
    }
  })

  return { positionsRef, statusRef, visibleRef }
}