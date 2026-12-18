/**
 * Pure pose-selection utilities for multi-person camera scenes.
 * Coordinates are normalized [0, 1] in the original (unmirrored) camera image.
 *
 * @module poseSelection
 */

import {
  getLandmarkScore,
  POSE_VISIBILITY_MIN,
  SETUP_LANDMARK_INDICES,
} from './poseConfig.js'

/** @typedef {{ x: number, y: number, z?: number, visibility?: number, presence?: number }} Landmark */

/**
 * @typedef {Object} PoseBBox
 * @property {number} minX
 * @property {number} minY
 * @property {number} maxX
 * @property {number} maxY
 * @property {number} width
 * @property {number} height
 * @property {number} centroidX
 * @property {number} centroidY
 * @property {number} visibleCount
 */

/**
 * @typedef {Object} PoseCandidateScore
 * @property {boolean} accepted
 * @property {number} score
 * @property {{ x: number, y: number }} centroid
 * @property {PoseBBox|null} bbox
 * @property {string|null} rejectionReason
 * @property {number} centrality
 * @property {number} visibilityMean
 * @property {number} completeness
 */

/**
 * @typedef {Object} SelectionOptions
 * @property {number} [visibilityMin]
 * @property {number} [minVisibleLandmarksForBBox]
 * @property {number} [minBBoxWidth]
 * @property {number} [minBBoxHeight]
 * @property {number} [edgeMargin]
 * @property {number} [minVisibleSetupLandmarks]
 * @property {number} [setupLandmarkCount]
 * @property {number} [centralityWeight]
 * @property {number} [visibilityWeight]
 * @property {number} [completenessWeight]
 * @property {number} [maxCentralityDistance]
 * @property {number} [switchMargin]
 * @property {number} [minSwitchFrames]
 * @property {number} [maxLostFrames]
 * @property {number} [associationMaxDistance]
 * @property {number} [minIoU]
 * @property {boolean} [preventPersonSwitch] When true, never switch to another person (workout lock).
 */

/**
 * @typedef {Object} PreviousSelection
 * @property {{ x: number, y: number }} centroid
 * @property {PoseBBox|null} [bbox]
 * @property {number} [score]
 */

/**
 * @typedef {Object} ScoredCandidate
 * @property {number} index
 * @property {Landmark[]} landmarks
 * @property {boolean} accepted
 * @property {number} score
 * @property {{ x: number, y: number }} centroid
 * @property {PoseBBox|null} bbox
 * @property {string|null} rejectionReason
 */

/**
 * @typedef {Object} SelectionTrackerState
 * @property {number|null} activePoseIndex Index in the current frame's `poses` array (not a person ID).
 * @property {{ x: number, y: number }|null} centroid
 * @property {PoseBBox|null} bbox
 * @property {number} score
 * @property {number|null} challengerIndex
 * @property {number} challengerStreak
 * @property {number} lostFrames
 */

export const DEFAULT_SELECTION_OPTIONS = {
  visibilityMin: POSE_VISIBILITY_MIN,
  minVisibleLandmarksForBBox: 4,
  minBBoxWidth: 0.08,
  minBBoxHeight: 0.14,
  edgeMargin: 0.06,
  minVisibleSetupLandmarks: 6,
  setupLandmarkCount: 12,
  centralityWeight: 0.35,
  visibilityWeight: 0.35,
  completenessWeight: 0.3,
  maxCentralityDistance: 0.42,
  switchMargin: 0.08,
  minSwitchFrames: 10,
  maxLostFrames: 15,
  associationMaxDistance: 0.14,
  minIoU: 0.15,
}

const FRAME_CENTRE = { x: 0.5, y: 0.5 }

/**
 * @param {SelectionOptions} [options]
 * @returns {Required<SelectionOptions>}
 */
export function mergeSelectionOptions(options) {
  return { ...DEFAULT_SELECTION_OPTIONS, ...options }
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value)
}

/**
 * @param {Landmark[]|null|undefined} landmarks
 * @param {SelectionOptions} [options]
 * @returns {PoseBBox|null}
 */
export function computePoseBoundingBox(landmarks, options) {
  const opts = mergeSelectionOptions(options)
  if (!Array.isArray(landmarks) || landmarks.length === 0) {
    return null
  }

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  let visibleCount = 0

  for (const landmark of landmarks) {
    const confidence = getLandmarkScore(landmark)
    if (confidence < opts.visibilityMin) {
      continue
    }
    if (!isFiniteNumber(landmark?.x) || !isFiniteNumber(landmark?.y)) {
      continue
    }
    visibleCount += 1
    minX = Math.min(minX, landmark.x)
    minY = Math.min(minY, landmark.y)
    maxX = Math.max(maxX, landmark.x)
    maxY = Math.max(maxY, landmark.y)
  }

  if (visibleCount < opts.minVisibleLandmarksForBBox) {
    return null
  }

  const width = maxX - minX
  const height = maxY - minY
  if (!isFiniteNumber(width) || !isFiniteNumber(height) || width <= 0 || height <= 0) {
    return null
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    width,
    height,
    centroidX: (minX + maxX) / 2,
    centroidY: (minY + maxY) / 2,
    visibleCount,
  }
}

/**
 * @param {{ x: number, y: number }} a
 * @param {{ x: number, y: number }} b
 * @returns {number}
 */
function centroidDistance(a, b) {
  const dx = a.x - b.x
  const dy = a.y - b.y
  return Math.sqrt(dx * dx + dy * dy)
}

/**
 * @param {PoseBBox|null} a
 * @param {PoseBBox|null} b
 * @returns {number}
 */
export function boundingBoxIoU(a, b) {
  if (!a || !b) {
    return 0
  }

  const interMinX = Math.max(a.minX, b.minX)
  const interMinY = Math.max(a.minY, b.minY)
  const interMaxX = Math.min(a.maxX, b.maxX)
  const interMaxY = Math.min(a.maxY, b.maxY)

  const interW = Math.max(0, interMaxX - interMinX)
  const interH = Math.max(0, interMaxY - interMinY)
  const interArea = interW * interH
  const unionArea = a.width * a.height + b.width * b.height - interArea
  if (unionArea <= 0) {
    return 0
  }
  return interArea / unionArea
}

/**
 * @param {Landmark[]|null|undefined} landmarks
 * @param {number} [_frameWidth]
 * @param {number} [_frameHeight]
 * @param {SelectionOptions} [options]
 * @returns {PoseCandidateScore}
 */
export function scorePoseCandidate(landmarks, frameWidth = 1, frameHeight = 1, options) {
  void frameWidth
  void frameHeight
  const opts = mergeSelectionOptions(options)
  const rejected = (
    /** @type {string} */ reason,
  ) => ({
    accepted: false,
    score: 0,
    centroid: { x: 0.5, y: 0.5 },
    bbox: null,
    rejectionReason: reason,
    centrality: 0,
    visibilityMean: 0,
    completeness: 0,
  })

  const bbox = computePoseBoundingBox(landmarks, opts)
  if (!bbox) {
    return rejected('insufficient_visible_landmarks')
  }

  if (bbox.width < opts.minBBoxWidth || bbox.height < opts.minBBoxHeight) {
    return rejected('pose_too_small')
  }

  if (
    bbox.minX < opts.edgeMargin ||
    bbox.minY < opts.edgeMargin ||
    bbox.maxX > 1 - opts.edgeMargin ||
    bbox.maxY > 1 - opts.edgeMargin
  ) {
    return rejected('too_close_to_frame_edge')
  }

  const setupIndices = Object.values(SETUP_LANDMARK_INDICES)
  let visibleSetup = 0
  let visibilitySum = 0

  for (const index of setupIndices) {
    const landmark = landmarks[index]
    const confidence = getLandmarkScore(landmark)
    visibilitySum += confidence
    if (confidence >= opts.visibilityMin && isFiniteNumber(landmark?.x) && isFiniteNumber(landmark?.y)) {
      visibleSetup += 1
    }
  }

  const completeness = visibleSetup / opts.setupLandmarkCount
  const visibilityMean = visibilitySum / opts.setupLandmarkCount

  if (visibleSetup < opts.minVisibleSetupLandmarks) {
    return rejected('incomplete_body')
  }

  const centroid = { x: bbox.centroidX, y: bbox.centroidY }
  const centralityDistance = centroidDistance(centroid, FRAME_CENTRE)
  if (centralityDistance > opts.maxCentralityDistance) {
    return rejected('too_far_from_centre')
  }

  const centrality = Math.max(0, 1 - centralityDistance / opts.maxCentralityDistance)
  const score =
    centrality * opts.centralityWeight +
    visibilityMean * opts.visibilityWeight +
    completeness * opts.completenessWeight

  if (!isFiniteNumber(score) || score <= 0) {
    return rejected('unreliable_pose')
  }

  return {
    accepted: true,
    score,
    centroid,
    bbox,
    rejectionReason: null,
    centrality,
    visibilityMean,
    completeness,
  }
}

/**
 * Score every pose in a frame and return the best centre candidate.
 *
 * @param {Landmark[][]|null|undefined} poses
 * @param {SelectionOptions} [options]
 * @returns {{ selectedIndex: number, score: number, candidate: PoseCandidateScore }|null}
 */
export function selectCentrePose(poses, options) {
  if (!Array.isArray(poses) || poses.length === 0) {
    return null
  }

  const opts = mergeSelectionOptions(options)
  let best = null

  for (let index = 0; index < poses.length; index += 1) {
    const result = scorePoseCandidate(poses[index], 1, 1, opts)
    if (!result.accepted) {
      continue
    }
    if (!best || result.score > best.score) {
      best = { selectedIndex: index, score: result.score, candidate: result }
    }
  }

  return best
}

/**
 * @param {Landmark[][]} poses
 * @param {SelectionOptions} options
 * @returns {ScoredCandidate[]}
 */
function scoreAllPoses(poses, options) {
  const opts = mergeSelectionOptions(options)
  return poses.map((landmarks, index) => {
    const scored = scorePoseCandidate(landmarks, 1, 1, opts)
    return {
      index,
      landmarks,
      accepted: scored.accepted,
      score: scored.score,
      centroid: scored.centroid,
      bbox: scored.bbox,
      rejectionReason: scored.rejectionReason,
    }
  })
}

/**
 * Match the previous selection to a candidate in the current frame without relying on array index.
 *
 * @param {ScoredCandidate[]} candidates
 * @param {PreviousSelection|null|undefined} previousSelection
 * @param {SelectionOptions} [options]
 * @returns {{ matchedIndex: number|null, matchMetric: number }}
 */
export function associateSelectedPose(candidates, previousSelection, options) {
  const opts = mergeSelectionOptions(options)
  if (!previousSelection?.centroid || !Array.isArray(candidates) || candidates.length === 0) {
    return { matchedIndex: null, matchMetric: 0 }
  }

  let matchedIndex = null
  let matchMetric = 0

  for (const candidate of candidates) {
    if (!candidate.accepted || !candidate.bbox) {
      continue
    }

    const distance = centroidDistance(candidate.centroid, previousSelection.centroid)
    const iou = boundingBoxIoU(candidate.bbox, previousSelection.bbox ?? null)
    const distanceScore = Math.max(0, 1 - distance / opts.associationMaxDistance)
    const metric = iou * 0.55 + distanceScore * 0.45

    const isMatch =
      distance <= opts.associationMaxDistance ||
      iou >= opts.minIoU ||
      (distance <= opts.associationMaxDistance * 1.25 && iou >= opts.minIoU * 0.75)

    if (!isMatch || metric <= matchMetric) {
      continue
    }

    matchMetric = metric
    matchedIndex = candidate.index
  }

  return { matchedIndex, matchMetric }
}

/**
 * @returns {SelectionTrackerState}
 */
export function createSelectionTracker() {
  return {
    activePoseIndex: null,
    centroid: null,
    bbox: null,
    score: 0,
    challengerIndex: null,
    challengerStreak: 0,
    lostFrames: 0,
  }
}

/**
 * @param {ScoredCandidate} candidate
 * @param {PoseCandidateScore} scored
 * @returns {SelectionTrackerState}
 */
function lockTrackerToCandidate(candidate, scored) {
  return {
    activePoseIndex: candidate.index,
    centroid: scored.centroid,
    bbox: scored.bbox,
    score: scored.score,
    challengerIndex: null,
    challengerStreak: 0,
    lostFrames: 0,
  }
}

/**
 * Frame-to-frame centre selection with association, hysteresis, and short recovery.
 *
 * @param {SelectionTrackerState} trackerState
 * @param {Landmark[][]|null|undefined} poses
 * @param {SelectionOptions} [options]
 * @returns {{
 *   state: SelectionTrackerState,
 *   selectedIndex: number|null,
 *   score: number,
 *   recovering: boolean,
 *   message: string|null,
 * }}
 */
export function updateSelectionTracker(trackerState, poses, options) {
  const opts = mergeSelectionOptions(options)
  const state = { ...trackerState }

  if (!Array.isArray(poses) || poses.length === 0) {
    state.lostFrames += 1
    if (state.lostFrames > opts.maxLostFrames) {
      return {
        state: createSelectionTracker(),
        selectedIndex: null,
        score: 0,
        recovering: false,
        message: 'no_suitable_central_person',
      }
    }
    return {
      state,
      selectedIndex: null,
      score: state.score,
      recovering: state.activePoseIndex !== null,
      message: 'recovering_selection',
    }
  }

  const scoredCandidates = scoreAllPoses(poses, opts)
  const acceptedCandidates = scoredCandidates.filter((item) => item.accepted)
  const centrePick = selectCentrePose(poses, opts)

  if (state.activePoseIndex === null && state.centroid === null) {
    if (!centrePick) {
      return {
        state,
        selectedIndex: null,
        score: 0,
        recovering: false,
        message: 'no_suitable_central_person',
      }
    }
    const candidate = scoredCandidates[centrePick.selectedIndex]
    const locked = lockTrackerToCandidate(candidate, centrePick.candidate)
    return {
      state: locked,
      selectedIndex: centrePick.selectedIndex,
      score: centrePick.score,
      recovering: false,
      message: null,
    }
  }

  const association = associateSelectedPose(
    acceptedCandidates,
    { centroid: state.centroid, bbox: state.bbox, score: state.score },
    opts,
  )

  if (association.matchedIndex === null) {
    state.lostFrames += 1
    if (state.lostFrames > opts.maxLostFrames) {
      const fresh = createSelectionTracker()
      if (opts.preventPersonSwitch) {
        return {
          state: fresh,
          selectedIndex: null,
          score: 0,
          recovering: false,
          message: 'no_suitable_central_person',
        }
      }
      if (!centrePick) {
        return {
          state: fresh,
          selectedIndex: null,
          score: 0,
          recovering: false,
          message: 'no_suitable_central_person',
        }
      }
      const candidate = scoredCandidates[centrePick.selectedIndex]
      const locked = lockTrackerToCandidate(candidate, centrePick.candidate)
      return {
        state: locked,
        selectedIndex: centrePick.selectedIndex,
        score: centrePick.score,
        recovering: false,
        message: null,
      }
    }

    return {
      state,
      selectedIndex: null,
      score: state.score,
      recovering: true,
      message: 'recovering_selection',
    }
  }

  state.lostFrames = 0
  const matched = scoredCandidates[association.matchedIndex]
  const matchedScore = scorePoseCandidate(matched.landmarks, 1, 1, opts)
  state.activePoseIndex = matched.index
  state.centroid = matchedScore.centroid
  state.bbox = matchedScore.bbox
  state.score = matchedScore.score

  if (
    !opts.preventPersonSwitch &&
    centrePick &&
    centrePick.selectedIndex !== matched.index &&
    centrePick.score >= matchedScore.score + opts.switchMargin
  ) {
    if (state.challengerIndex === centrePick.selectedIndex) {
      state.challengerStreak += 1
    } else {
      state.challengerIndex = centrePick.selectedIndex
      state.challengerStreak = 1
    }

    if (state.challengerStreak >= opts.minSwitchFrames) {
      const challenger = scoredCandidates[centrePick.selectedIndex]
      const locked = lockTrackerToCandidate(challenger, centrePick.candidate)
      return {
        state: locked,
        selectedIndex: centrePick.selectedIndex,
        score: centrePick.score,
        recovering: false,
        message: 'selection_switched',
      }
    }
  } else {
    state.challengerIndex = null
    state.challengerStreak = 0
  }

  return {
    state,
    selectedIndex: matched.index,
    score: matchedScore.score,
    recovering: false,
    message: null,
  }
}