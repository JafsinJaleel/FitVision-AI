/**
 * Side-view debug scene layout (not final anatomical presentation tuning).
 *
 * @module avatarSceneConfig
 */

export const AVATAR_SCENE_CONFIG = {
  /** Match selfie-style mirroring used in the 2D camera overlay. */
  mirrorSelfie: true,
  /** Approximate human height in scene units (meters). */
  bodyScale: 1.75,
  floorY: 0,
  background: '#0c1016',
  camera: {
    position: [2.35, 1.05, 0.15],
    fov: 42,
    near: 0.1,
    far: 50,
    lookAt: [0, 0.95, 0],
  },
  lights: {
    ambientIntensity: 0.55,
    keyIntensity: 1.1,
    keyPosition: [3, 4, 2],
    fillPosition: [-2, 2, -2],
  },
  grid: { size: 6, divisions: 12, y: 0 },
}