/**
 * Read-only access to squat landmark snapshots.
 *
 * @module snapshotReader
 */

/**
 * @typedef {import('../../lib/squatLandmarks.js').SquatLandmarkSnapshot} SquatLandmarkSnapshot
 */

/**
 * @param {import('react').RefObject<{ current: SquatLandmarkSnapshot|null }>|null|undefined} snapshotRef
 * @returns {{ poseLandmarks: NonNullable<SquatLandmarkSnapshot['poseLandmarks']>, timestampMs: number|null, frameId: number|null }|null}
 */
export function readSnapshot(snapshotRef) {
  const snap = snapshotRef?.current ?? null
  if (!snap?.poseLandmarks?.length) {
    return null
  }
  return {
    poseLandmarks: snap.poseLandmarks,
    timestampMs: snap.timestampMs ?? null,
    frameId: snap.frameId ?? null,
  }
}