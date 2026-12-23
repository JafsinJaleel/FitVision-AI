/**
 * Build scene-space joint targets from BlazePose landmarks.
 *
 * @module jointPositions
 */

import { getLandmarkScore } from '../../lib/poseConfig.js'
import { AVATAR_SCENE_CONFIG } from '../config/avatarSceneConfig.js'
import { AVATAR_SMOOTHING_CONFIG } from '../config/avatarSmoothingConfig.js'
import { landmarkToScenePoint } from './landmarkToScene.js'

const LEFT_ANKLE = 27
const RIGHT_ANKLE = 28
const LEFT_HIP = 23
const RIGHT_HIP = 24

/**
 * @param {Array<{ x?: number, y?: number, z?: number, visibility?: number, presence?: number }>} poseLandmarks
 * @param {typeof AVATAR_SCENE_CONFIG} [sceneConfig]
 * @param {typeof AVATAR_SMOOTHING_CONFIG} [smoothConfig]
 * @returns {{ targets: Float32Array, reliable: Uint8Array, visibleCount: number, grounded: boolean }}
 */
export function computeJointPositions(
  poseLandmarks,
  sceneConfig = AVATAR_SCENE_CONFIG,
  smoothConfig = AVATAR_SMOOTHING_CONFIG,
) {
  const count = smoothConfig.landmarkCount
  const targets = new Float32Array(count * 3)
  const reliable = new Uint8Array(count)
  let visibleCount = 0

  const raw = []
  for (let i = 0; i < count; i += 1) {
    const lm = poseLandmarks[i]
    const score = getLandmarkScore(lm)
    const point = landmarkToScenePoint(lm, sceneConfig)
    const ok = score >= smoothConfig.visibilityMin && point
    if (ok) {
      raw[i] = point
      reliable[i] = 1
      visibleCount += 1
    } else {
      raw[i] = null
    }
  }

  let offsetY = 0
  const ankles = [LEFT_ANKLE, RIGHT_ANKLE].filter((idx) => raw[idx])
  if (ankles.length > 0) {
    const meanAnkleY =
      ankles.reduce((sum, idx) => sum + raw[idx].y, 0) / ankles.length
    offsetY = sceneConfig.floorY - meanAnkleY
  } else {
    const hips = [LEFT_HIP, RIGHT_HIP].filter((idx) => raw[idx])
    if (hips.length > 0) {
      const meanHipY = hips.reduce((sum, idx) => sum + raw[idx].y, 0) / hips.length
      offsetY = sceneConfig.floorY + sceneConfig.bodyScale * 0.52 - meanHipY
    }
  }

  for (let i = 0; i < count; i += 1) {
    const p = raw[i]
    const i3 = i * 3
    if (!p) {
      continue
    }
    targets[i3] = p.x
    targets[i3 + 1] = p.y + offsetY
    targets[i3 + 2] = p.z
  }

  return {
    targets,
    reliable,
    visibleCount,
    grounded: ankles.length > 0,
  }
}