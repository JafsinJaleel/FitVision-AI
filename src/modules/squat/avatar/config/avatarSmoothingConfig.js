/**
 * Avatar-only position smoothing (does not alter MediaPipe landmark EMA).
 *
 * @module avatarSmoothingConfig
 */

import { POSE_VISIBILITY_MIN } from '../../lib/poseConfig.js'

export const AVATAR_SMOOTHING_CONFIG = {
  landmarkCount: 33,
  visibilityMin: POSE_VISIBILITY_MIN * 0.9,
  /** Time constant (ms) for bone/joint position EMA in the 3D view. */
  tauMs: 65,
  minDtMs: 8,
  maxDtMs: 120,
  /** Hold last good position per joint when briefly occluded (ms). */
  holdMs: 420,
}