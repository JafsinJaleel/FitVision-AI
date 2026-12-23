/**
 * Pure helpers to build dev diagnostic snapshots from existing refs (read-only).
 *
 * @module squatDevDiagnostics
 */

/**
 * @param {unknown} value
 */
export function formatDiagValue(value) {
  if (value === null || value === undefined || value === '') {
    return 'N/A'
  }
  if (typeof value === 'boolean') {
    return value ? 'yes' : 'no'
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(Math.round(value * 100) / 100) : 'N/A'
  }
  if (Array.isArray(value)) {
    return value.length ? value.join(', ') : 'N/A'
  }
  return String(value)
}

/**
 * @param {string} selectionStatusKey
 */
export function personDetectedFromSelection(selectionStatusKey) {
  if (!selectionStatusKey) {
    return null
  }
  return selectionStatusKey !== 'no_suitable_central_person'
}

/**
 * @param {{
 *   trackingHealthRef?: import('react').RefObject<boolean>,
 *   workoutTrackingHealthyRef?: import('react').RefObject<boolean>,
 *   poseStatus?: { bodyStatusKey?: string, selectionStatusKey?: string, modelStatus?: string },
 *   analyzerDiagnosticRef?: import('react').RefObject<Record<string, unknown>|null>,
 *   sessionRef?: import('react').RefObject<Record<string, unknown>|null>,
 *   lastRepVerdict?: { type?: string, message?: string }|null,
 *   speechQueueRef?: import('react').RefObject<{ getDiagnostics?: () => object }|null>,
 * }} sources
 */
export function collectSquatDevDiagnosticSnapshot(sources) {
  const analyzer = sources.analyzerDiagnosticRef?.current ?? null
  const session = sources.sessionRef?.current ?? null
  const speech = sources.speechQueueRef?.current?.getDiagnostics?.() ?? null
  const pose = sources.poseStatus ?? {}
  const personDetected = personDetectedFromSelection(pose.selectionStatusKey ?? '')

  return {
    tracking: {
      modelStatus: pose.modelStatus ?? null,
      trackingHealth: sources.trackingHealthRef?.current ?? null,
      workoutTrackingHealthy: sources.workoutTrackingHealthyRef?.current ?? null,
      personDetected,
      bodyVisibilityKey: pose.bodyStatusKey ?? null,
      selectionStatus: pose.selectionStatusKey ?? null,
    },
    exercise: {
      activityState: analyzer?.activityState ?? session?.activityStateRef?.current ?? null,
      activityDebug: analyzer?.activityDebug ?? null,
      fsmPhase: analyzer?.fsmPhase ?? session?.movementPhase ?? null,
      repCycle: analyzer?.repCycle ?? null,
      classificationLabel: analyzer?.classificationLabel ?? null,
      classificationAllowRep: analyzer?.classificationAllowRep ?? null,
      classificationReasons: analyzer?.classificationReasons ?? null,
      classificationAgeMs: analyzer?.classificationAgeMs ?? null,
    },
    squat: {
      angles: analyzer?.angles ?? null,
      depth: analyzer?.depth ?? null,
      fsmDiagnostic: analyzer?.fsmDiagnostic ?? null,
      view: analyzer?.view ?? null,
      viewConfidence: analyzer?.viewConfidence ?? null,
      cameraViewLabel: analyzer?.cameraViewLabel ?? null,
      formOk: analyzer?.formOk ?? null,
      activeCoachIssue: analyzer?.activeCoachIssue ?? null,
      strategy: analyzer?.strategy ?? null,
      lastRepVerdict: sources.lastRepVerdict ?? null,
      workoutPhase: session?.workoutPhase ?? null,
      paused: session?.paused ?? null,
    },
    voice: speech,
    analyzerUpdatedAt: analyzer?.updatedAt ?? null,
  }
}