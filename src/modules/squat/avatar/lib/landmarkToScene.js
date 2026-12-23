/**
 * Map normalized MediaPipe landmark coordinates to Three.js scene space.
 *
 * @module landmarkToScene
 */

import { AVATAR_SCENE_CONFIG } from '../config/avatarSceneConfig.js'

/**
 * @param {{ x?: number, y?: number, z?: number }|null|undefined} landmark
 * @param {typeof AVATAR_SCENE_CONFIG} [config]
 * @returns {{ x: number, y: number, z: number }|null}
 */
export function landmarkToScenePoint(landmark, config = AVATAR_SCENE_CONFIG) {
  if (!landmark || typeof landmark.x !== 'number' || typeof landmark.y !== 'number') {
    return null
  }
  if (!Number.isFinite(landmark.x) || !Number.isFinite(landmark.y)) {
    return null
  }

  let x = (landmark.x - 0.5) * config.bodyScale
  const y = -(landmark.y - 0.5) * config.bodyScale
  const zRaw = typeof landmark.z === 'number' && Number.isFinite(landmark.z) ? landmark.z : 0
  const z = -zRaw * config.bodyScale * 0.55

  if (config.mirrorSelfie) {
    x = -x
  }

  return { x, y, z }
}