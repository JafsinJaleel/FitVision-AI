/**
 * Configurable coach voice delivery (I3.6). Tune here without changing queue logic.
 *
 * @module speechVoiceConfig
 */

/** Baseline from original FitVision coach (first commit). */
export const LEGACY_COACH_DELIVERY = {
  rate: 0.94,
  pitch: 1.06,
  volume: 1,
  lang: 'en-US',
}

/**
 * Friendly professional coach — slightly slower than browser default, not chipmunk-fast.
 */
export const DEFAULT_WORKOUT_DELIVERY = {
  /** Longer posture / camera / rest lines */
  instructionRate: 0.96,
  instructionPitch: 1.03,
  /** Short in-rep cues: same natural pace (not 1.08+ rush). */
  cueRate: 1,
  cuePitch: 1.02,
  volume: 0.98,
  lang: 'en-US',
  /** Breathing hints */
  breathRate: 0.98,
  breathPitch: 1.02,
}

export const DEFAULT_ASSISTANT_DELIVERY = {
  rate: 0.94,
  pitch: 1.04,
  volume: 0.98,
  lang: 'en-US',
}

/** Gap after long instructional lines so the next cue does not feel clipped. */
export const INSTRUCTION_PAUSE_MS = 260

/** Preferred voice name substrings (higher quality). Order matters for ties. */
export const PREFERRED_VOICE_NAME_PATTERNS = [
  /\bnatural\b/i,
  /\bneural\b/i,
  /\bonline\b/i,
  /\bgoogle\s+.*english\b/i,
  /\b(microsoft|ms)\s+(aria|jenny|guy|ryan|sonia|libby|emma|david|mark)\b/i,
  /\bjenny\b/i,
  /\baria\b/i,
  /\bsonia\b/i,
  /\bsamantha\b/i,
  /\bkaren\b/i,
  /\bdaniel\b/i,
  /\bgeorge\b/i,
  /\bdavid\b/i,
  /\bmark\b/i,
]

/** Avoid obviously robotic / legacy voices when better options exist. */
export const DEPRIORITIZED_VOICE_PATTERNS = [
  /\bespeak\b/i,
  /\bcompact\b/i,
  /\bandroid\b/i,
  /\bcrank\b/i,
  /\bklatt\b/i,
  /\bfestival\b/i,
  /\bold\s+voice\b/i,
]

/**
 * @param {Partial<typeof DEFAULT_WORKOUT_DELIVERY>} [overrides]
 */
export function mergeSpeechQueueOptions(overrides = {}) {
  return {
    rate: overrides.rate ?? DEFAULT_WORKOUT_DELIVERY.instructionRate,
    pitch: overrides.pitch ?? DEFAULT_WORKOUT_DELIVERY.instructionPitch,
    volume: overrides.volume ?? DEFAULT_WORKOUT_DELIVERY.volume,
    workoutCueRate: overrides.workoutCueRate ?? DEFAULT_WORKOUT_DELIVERY.cueRate,
    workoutCuePitch: overrides.workoutCuePitch ?? DEFAULT_WORKOUT_DELIVERY.cuePitch,
    workoutBreathRate: overrides.workoutBreathRate ?? DEFAULT_WORKOUT_DELIVERY.breathRate,
    workoutBreathPitch: overrides.workoutBreathPitch ?? DEFAULT_WORKOUT_DELIVERY.breathPitch,
    assistantRate: overrides.assistantRate ?? DEFAULT_ASSISTANT_DELIVERY.rate,
    assistantPitch: overrides.assistantPitch ?? DEFAULT_ASSISTANT_DELIVERY.pitch,
    assistantVolume: overrides.assistantVolume ?? DEFAULT_ASSISTANT_DELIVERY.volume,
    instructionPauseMs: overrides.instructionPauseMs ?? INSTRUCTION_PAUSE_MS,
    preferredLang: overrides.preferredLang ?? DEFAULT_WORKOUT_DELIVERY.lang,
    voiceLoadTimeoutMs: overrides.voiceLoadTimeoutMs ?? 750,
    ...overrides,
  }
}