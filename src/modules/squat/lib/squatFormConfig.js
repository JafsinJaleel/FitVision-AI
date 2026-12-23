import { DEFAULT_SQUAT_REP_THRESHOLDS } from './squatRepCounter.js'

/** Form evaluation thresholds (image-plane proxies; not clinical rules). */
export const DEFAULT_SQUAT_FORM_THRESHOLDS = {
  visibilityMin: 0.5,
  /** Minimum confidence to surface an issue to the user. */
  issueConfidenceMin: 0.45,
  /** Block official rep when high-severity issue exceeds this confidence. */
  blockingConfidenceMin: 0.62,
  /** Knee must reach at least this depth (max flexion) — aligns with rep counter bottom band. */
  minBottomKneeAngleDeg: DEFAULT_SQUAT_REP_THRESHOLDS.bottomEnterKneeMax + 8,
  /** Frontal-view knee alignment: normalized horizontal offset knee vs ankle/foot. */
  kneeAnkleAlignTolerance: 0.055,
  /** Torso forward lean from vertical (deg proxy) — enter issue above this. */
  maxTorsoForwardDeg: 38,
  /** Clear torso issue only below this (hysteresis). */
  clearTorsoForwardDeg: 32,
  /** Heel lift: heel y above ankle y by this normalized amount. */
  heelLiftTolerance: 0.018,
  /** Left/right knee angle difference (deg) — enter. */
  maxKneeAsymmetryDeg: 18,
  /** Clear asymmetry below (deg). */
  clearKneeAsymmetryDeg: 12,
  /** Abrupt knee angle change per second (deg/s) while descending. */
  maxDescentSpeedDegPerSec: 220,
  /** Stance: ankle span / shoulder span — below = narrow, above = wide. */
  stanceRatioNarrowEnter: 0.72,
  stanceRatioWideEnter: 1.55,
  stanceRatioNarrowClear: 0.8,
  stanceRatioWideClear: 1.42,
  /** Minimum ankle span (normalized) to measure stance. */
  minAnkleSpanForStance: 0.05,
  /** Wrist–shoulder vertical offset asymmetry (normalized y). */
  armAsymmetryEnter: 0.055,
  armAsymmetryClear: 0.038,
  /** Wrist x distance from shoulder (expected arms-forward / neutral band). */
  armReachAsymmetryEnter: 0.07,
  /** Lateral hip shift vs ankle midpoint (normalized x). */
  weightShiftEnter: 0.045,
  weightShiftClear: 0.028,
  /** Issue persistence: must be present this long before confirm (ms). */
  issueConfirmMs: 520,
  /** Issue clears after absent this long (ms). */
  issueReleaseMs: 750,
  /** Extra hold after clear before removing overlay (hysteresis, ms). */
  issueClearHoldMs: 650,
  /** EMA time constant for smoothed form metrics (ms). */
  formMetricTauMs: 120,
  /** Voice: min wait before repeating same issue (ms). */
  coachMinWaitMs: 3200,
  /** Voice: dwell in movement phase before in-rep form speech (ms); form issue confirm unchanged. */
  coachRepPhaseDwellMs: 280,
  /** Voice: max spacing for first repeat window (ms). */
  coachMaxWaitMs: 8000,
  /** Extend wait while user appears to be correcting (ms). */
  coachCorrectingGraceMs: 2200,
  /** Max repeats per issue per set segment before silence. */
  coachMaxRepeatsPerIssue: 4,
}