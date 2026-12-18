/** Configurable workout plan defaults (Stage advanced coaching). */
export const DEFAULT_WORKOUT_PLAN = {
  practiceReps: 3,
  repsPerSet: 12,
  totalSets: 3,
  restDurationMs: 60_000,
  /** Idle while standing between reps before continue prompt. */
  inactivityReminderMs: 6_000,
  /** Minimum gap between inactivity voice reminders. */
  inactivityVoiceCooldownMs: 8_000,
}

/** @typedef {typeof DEFAULT_WORKOUT_PLAN} WorkoutPlanConfig */