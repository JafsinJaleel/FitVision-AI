export { classifySquatRepCycle } from './lib/squatIntentClassifier.js'
export { createRepCycleBuffer } from './lib/repCycleBuffer.js'
export { extractSquatKinematicFeatures } from './lib/squatKinematicFeatures.js'
export { createValidationFeedbackPolicy, validationRepRejectPayload } from './lib/feedbackPolicy.js'
export {
  EXERCISE_VALIDATION_CONFIG,
  VALIDATION_USER_MESSAGES,
  VALIDATION_REJECT_CODE,
} from './config/exerciseValidationConfig.js'
export { createActivityStateMonitor } from './lib/activityStateMonitor.js'
export { computeBodyMotionFeatures } from './lib/activityKinematics.js'
export { ACTIVITY_STATES, ACTIVITY_VOICE_CONFIG, ACTIVITY_MONITOR_CONFIG } from './config/activityVoiceConfig.js'