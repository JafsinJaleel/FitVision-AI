import { createContext, useContext } from 'react'

/**
 * @typedef {Object} AvatarPoseContextValue
 * @property {import('react').RefObject<Float32Array|null>} positionsRef
 * @property {import('react').RefObject<{ tracking: boolean, visibleCount: number, frameId: number|null, grounded: boolean }>} statusRef
 * @property {import('react').RefObject<Uint8Array|null>} visibleRef
 */

/** @type {import('react').Context<AvatarPoseContextValue|null>} */
export const AvatarPoseContext = createContext(null)

export function useAvatarPoseContext() {
  const ctx = useContext(AvatarPoseContext)
  if (!ctx) {
    throw new Error('useAvatarPoseContext must be used within AvatarSceneRoot')
  }
  return ctx
}