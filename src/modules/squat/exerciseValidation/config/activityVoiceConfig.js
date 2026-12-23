/**
 * Live activity states and voice copy/cooldowns (Phase I3.1).
 */

export const ACTIVITY_STATES = {
  idle: 'idle',
  squat_valid: 'squat_valid',
  squat_incomplete: 'squat_incomplete',
  other_activity: 'other_activity',
  partial_activity: 'partial_activity',
  ambiguous: 'ambiguous',
  tracking_lost: 'tracking_lost',
}

export const ACTIVITY_MONITOR_CONFIG = {
  sampleWindowSize: 18,
  minSamplesToClassify: 6,
  /** Landmark / angle motion below this → likely idle. */
  idleMotionScoreMax: 0.018,
  /** Motion above this while standing → non-squat activity. */
  otherActivityMotionMin: 0.045,
  kneeFlexionSquatMinDeg: 22,
  hingeHipDeltaDeg: 28,
  hingeKneeDeltaMaxDeg: 14,
  lungeAsymmetryDeg: 32,
  viewConfidenceAmbiguous: 0.38,
  /** Arm-dominant motion without leg flexion → partial_activity. */
  partialUpperMotionMin: 0.028,
  partialLowerMotionMax: 0.022,
  partialKneeFlexionMaxDeg: 14,
  partialWristRangeMin: 0.035,
  /** Lower-body non-squat motion before other_activity. */
  otherLowerBodyMotionMin: 0.04,
  /** Intervals (× coach tick) before full wrong-exercise speech. */
  /** × coach tick interval (~800 ms) before wrong-exercise speech. */
  otherActivityVoiceConfirmTicks: 4,
  partialActivityVoiceCooldownMs: 12_000,
  ambiguousVoiceCooldownMs: 14_000,
  /** Frames stable before committing a new state. */
  enterHysteresisFrames: 4,
  /** Faster exit from idle when motion appears. */
  exitIdleHysteresisFrames: 2,
}

export const ACTIVITY_VOICE_CONFIG = {
  wrongExerciseCooldownMs: 9000,
  wrongExerciseShortCooldownMs: 9000,
  formCorrectionCooldownMs: 7000,
  restReminderCooldownMs: 8000,
  squatTechniqueOncePerSession: true,
  messages: {
    restIdle:
      'You have been resting for a while. Continue your workout when you are ready for the next squat.',
    wrongExerciseIntro:
      'That is the wrong exercise for this session. Please do a squat correctly — feet about shoulder-width, hips back, knees bent, then stand tall.',
    wrongExerciseShort:
      'Wrong exercise — please come back to a controlled squat.',
    squatTechnique:
      'Feet about shoulder-width apart. Chest up, back neutral. Sit your hips back, bend your knees, then stand tall through your feet.',
    partialActivity:
      'Wrong exercise — I am mostly seeing arm movement. Bend your hips and knees together for a squat.',
    ambiguousActivity:
      'I could not read that clearly. Face the camera and try a slow, controlled squat.',
  },
}