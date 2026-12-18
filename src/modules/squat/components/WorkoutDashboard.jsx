import { SQUAT_MOVEMENT_PHASE } from '../lib/squatMovementBridge.js'

const MOVEMENT_LABELS = {
  [SQUAT_MOVEMENT_PHASE.idle]: 'Idle',
  [SQUAT_MOVEMENT_PHASE.standing]: 'Standing',
  [SQUAT_MOVEMENT_PHASE.descending]: 'Descending',
  [SQUAT_MOVEMENT_PHASE.bottom]: 'Bottom',
  [SQUAT_MOVEMENT_PHASE.ascending]: 'Ascending',
}

const PHASE_LABELS = {
  practice: 'Practice',
  workout: 'Workout',
  rest: 'Rest',
  completed: 'Completed',
}

function WorkoutDashboard({
  workoutPhase,
  setRepsInSet,
  repsPerSet,
  totalOfficialReps,
  practiceReps,
  practiceRepTarget,
  practiceComplete,
  practiceAssessment,
  calibrationMessage,
  currentSet,
  totalSets,
  elapsedLabel,
  restRemainingLabel,
  movementPhase,
  trackingReady,
  trackingHealthLabel,
  selectionLabel,
  bodyStatusMessage,
  postureFeedback,
  lastRepVerdict,
  repDiagnostics,
  formViewLabel,
  formViewConfidence,
  formChecksAvailable,
  paused,
  ended,
  onPause,
  onResume,
  onEnd,
}) {
  const trackingLabel = trackingHealthLabel || (trackingReady ? 'Locked on you' : selectionLabel || 'Tracking…')
  const officialSetDisplay = practiceComplete
    ? `${setRepsInSet}/${repsPerSet}`
    : '0/' + String(repsPerSet)
  const practiceDisplay = practiceComplete
    ? `${practiceRepTarget}/${practiceRepTarget}`
    : `${practiceReps}/${practiceRepTarget}`

  return (
    <aside className="workout-dashboard" aria-label="Workout metrics">
      {calibrationMessage && (
        <p className="workout-dashboard__calibration" role="status">
          {calibrationMessage}
        </p>
      )}
      {practiceAssessment && workoutPhase === 'workout' && practiceComplete && (
        <p className="workout-dashboard__assessment" role="status">
          {practiceAssessment.narrative}
        </p>
      )}
      {lastRepVerdict && (
        <p
          className={`workout-dashboard__rep-verdict workout-dashboard__rep-verdict--${lastRepVerdict.type}`}
          role="status"
        >
          {lastRepVerdict.message}
        </p>
      )}

      <div className="workout-dashboard__grid">
        <StatTile label="Phase" value={PHASE_LABELS[workoutPhase] ?? workoutPhase} highlight />
        <StatTile label="Set" value={`${currentSet} of ${totalSets}`} />
        <StatTile label="Set reps" value={officialSetDisplay} highlight />
        <StatTile label="Practice" value={practiceDisplay} />
        <StatTile label="Total reps" value={totalOfficialReps} />
        <StatTile
          label={workoutPhase === 'rest' ? 'Rest' : 'Elapsed'}
          value={workoutPhase === 'rest' ? restRemainingLabel : elapsedLabel}
          mono
        />
      </div>

      {import.meta.env.DEV && repDiagnostics && (
        <p className="workout-dashboard__dev-diag" role="status">
          Rep engine: {repDiagnostics.code} — {repDiagnostics.detail}
        </p>
      )}

      {(formViewLabel || (formChecksAvailable && formChecksAvailable.length > 0)) && (
        <p className="workout-dashboard__form-view" role="status">
          {formViewLabel && (
            <span>
              {formViewLabel}
              {typeof formViewConfidence === 'number' && formViewConfidence > 0 && (
                <span> ({Math.round(formViewConfidence * 100)}% confidence)</span>
              )}
              .{' '}
            </span>
          )}
          {formChecksAvailable?.length > 0 && (
            <span>Checks: {formChecksAvailable.join(', ')}</span>
          )}
        </p>
      )}

      <dl className="workout-dashboard__status-list">
        <StatusRow label="Movement" value={MOVEMENT_LABELS[movementPhase] ?? movementPhase} />
        <StatusRow label="Tracking" value={trackingLabel} />
        <StatusRow label="Body visibility" value={bodyStatusMessage} />
        <StatusRow label="Posture feedback" value={postureFeedback || '—'} />
        <StatusRow label="Session" value={ended ? 'Ended' : paused ? 'Paused' : 'Active'} />
      </dl>

      {workoutPhase === 'rest' && !ended && (
        <p className="workout-dashboard__rest-notice" role="status">
          Set {currentSet} complete. Rest before set {currentSet + 1}. Rep counting is paused.
        </p>
      )}

      {paused && !ended && (
        <p className="workout-dashboard__paused-notice" role="status">
          Workout is paused. Rep counting and rest timers are suspended until you press Resume.
        </p>
      )}

      <div className="workout-dashboard__actions">
        {!ended && workoutPhase !== 'completed' && (
          paused ? (
            <button type="button" className="btn btn--primary" onClick={onResume}>
              Resume
            </button>
          ) : (
            <button type="button" className="btn btn--primary" onClick={onPause}>
              Pause
            </button>
          )
        )}
        <button type="button" className="btn btn--ghost" onClick={onEnd}>
          End workout
        </button>
      </div>
    </aside>
  )
}

function StatTile({ label, value, highlight = false, mono = false }) {
  return (
    <div className={`workout-dashboard__stat${highlight ? ' workout-dashboard__stat--primary' : ''}`}>
      <p className="workout-dashboard__stat-label">{label}</p>
      <p className={`workout-dashboard__stat-value${mono ? ' workout-dashboard__stat-value--mono' : ''}`}>
        {value}
      </p>
    </div>
  )
}

function StatusRow({ label, value }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </>
  )
}

export default WorkoutDashboard