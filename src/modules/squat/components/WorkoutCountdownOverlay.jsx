function WorkoutCountdownOverlay({ displayToken, onCancel, showCancel }) {
  if (displayToken == null) {
    return null
  }

  const label = displayToken === 'start' ? 'START' : String(displayToken)

  return (
    <div className="workout-countdown" role="status" aria-live="assertive">
      <p className="workout-countdown__title">Get Ready!</p>
      <p
        className={`workout-countdown__number${
          displayToken === 'start' ? ' workout-countdown__number--start' : ''
        }`}
        aria-label={label}
      >
        {label}
      </p>
      {showCancel && (
        <button type="button" className="btn btn--ghost workout-countdown__cancel" onClick={onCancel}>
          Cancel countdown
        </button>
      )}
    </div>
  )
}

export default WorkoutCountdownOverlay