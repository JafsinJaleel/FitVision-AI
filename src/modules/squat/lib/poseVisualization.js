import { getLandmarkScore, POSE_VISIBILITY_MIN } from './poseConfig.js'

function resolveConnectionEndpoints(connection) {
  if (Array.isArray(connection)) {
    return { start: connection[0], end: connection[1] }
  }
  if (connection && typeof connection.start === 'number' && typeof connection.end === 'number') {
    return { start: connection.start, end: connection.end }
  }
  return null
}

export function landmarkDisplayState(landmark, visibilityMin = POSE_VISIBILITY_MIN) {
  if (!landmark || typeof landmark.x !== 'number' || typeof landmark.y !== 'number') {
    return 'missing'
  }
  if (!Number.isFinite(landmark.x) || !Number.isFinite(landmark.y)) {
    return 'missing'
  }
  const score = getLandmarkScore(landmark)
  if (score >= visibilityMin) {
    return 'reliable'
  }
  return 'weak'
}

function landmarkToCanvasPoint(landmark, width, height) {
  return {
    x: landmark.x * width,
    y: landmark.y * height,
  }
}

const COLORS = {
  issue: '#ef4444',
  issueLine: 'rgba(239, 68, 68, 0.92)',
  good: '#22c55e',
  goodLine: 'rgba(34, 197, 94, 0.75)',
  weak: '#6b7280',
  weakLine: 'rgba(107, 114, 128, 0.45)',
  neutral: '#a7f3d0',
  neutralLine: 'rgba(61, 214, 198, 0.72)',
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {Array<{ x?: number, y?: number, visibility?: number, presence?: number }>} landmarks
 * @param {Array<{ start: number, end: number }|readonly [number, number]>} connections
 * @param {{
 *   selected?: boolean,
 *   visibilityMin?: number,
 *   issueIndices?: Set<number>|null,
 * }} options
 */
export function drawPoseWithVisibility(ctx, landmarks, connections, options = {}) {
  if (!Array.isArray(landmarks) || landmarks.length === 0 || !connections?.length) {
    return
  }

  const { selected = false, visibilityMin = POSE_VISIBILITY_MIN, issueIndices = null } = options
  const width = ctx.canvas.width
  const height = ctx.canvas.height
  if (!width || !height) {
    return
  }

  const issues = selected && issueIndices && issueIndices.size > 0 ? issueIndices : null

  for (const connection of connections) {
    const pair = resolveConnectionEndpoints(connection)
    if (!pair) {
      continue
    }
    const a = landmarks[pair.start]
    const b = landmarks[pair.end]
    const stateA = landmarkDisplayState(a, visibilityMin)
    const stateB = landmarkDisplayState(b, visibilityMin)
    if (stateA === 'missing' || stateB === 'missing') {
      continue
    }

    const pointA = landmarkToCanvasPoint(a, width, height)
    const pointB = landmarkToCanvasPoint(b, width, height)
    const reliable = stateA === 'reliable' && stateB === 'reliable'

    const startIssue = issues?.has(pair.start)
    const endIssue = issues?.has(pair.end)
    const lineIssue = Boolean(issues && (startIssue || endIssue))

    let stroke = selected ? COLORS.neutralLine : COLORS.weakLine
    let lineWidth = reliable ? (selected ? 2.2 : 1.1) : 1

    if (!reliable) {
      stroke = COLORS.weakLine
    } else if (lineIssue && startIssue && endIssue) {
      stroke = COLORS.issueLine
      lineWidth = 2.75
    } else if (lineIssue) {
      stroke = COLORS.issueLine
      lineWidth = 2.1
    }

    ctx.beginPath()
    ctx.moveTo(pointA.x, pointA.y)
    ctx.lineTo(pointB.x, pointB.y)
    ctx.strokeStyle = stroke
    ctx.lineWidth = lineWidth
    ctx.setLineDash([])
    ctx.stroke()
  }

  for (let index = 0; index < landmarks.length; index += 1) {
    const point = landmarks[index]
    const state = landmarkDisplayState(point, visibilityMin)
    if (state === 'missing') {
      continue
    }
    const { x, y } = landmarkToCanvasPoint(point, width, height)
    const reliable = state === 'reliable'
    const isIssue = Boolean(issues?.has(index))

    let radius = reliable ? (selected ? 3.75 : 2) : 2
    let fill = reliable ? (selected ? COLORS.neutral : COLORS.weak) : COLORS.weak

    if (isIssue && reliable) {
      fill = COLORS.issue
      radius = selected ? 5 : 3
    } else if (isIssue) {
      fill = COLORS.weak
    }

    ctx.beginPath()
    ctx.arc(x, y, radius, 0, Math.PI * 2)
    ctx.fillStyle = fill
    ctx.fill()
    ctx.strokeStyle = isIssue && reliable ? '#fecaca' : 'transparent'
    ctx.lineWidth = isIssue ? 1 : 0
    if (isIssue && reliable) {
      ctx.stroke()
    }
  }
}