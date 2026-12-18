const SQUAT_EXERCISE = {
  id: 'squat',
  name: 'Squat',
  description:
    'A foundational lower-body movement. AI coaching will track depth, posture, and rep count in later phases.',
  difficulty: 'Intermediate',
  muscles: ['Quadriceps', 'Glutes', 'Hamstrings', 'Core'],
  prescription: { sets: 3, reps: 12, restSeconds: 60 },
}

function SquatIcon({ className }) {
  return (
    <svg
      className={className}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <circle cx="24" cy="10" r="5" stroke="currentColor" strokeWidth="2" />
      <path
        d="M24 15v8M18 23h12M16 28l4 12M32 28l-4 12M20 23v5l-2 8M28 23v5l2 8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function ExerciseSelect({ selectedId, onSelect, onStart }) {
  const isSelected = selectedId === SQUAT_EXERCISE.id

  return (
    <section className="exercise-select" aria-labelledby="exercise-select-heading">
      <header className="exercise-select__header">
        <h2 id="exercise-select-heading">Choose an exercise</h2>
        <p>Select squat to begin your AI-guided session.</p>
      </header>

      <div className="exercise-select__grid">
        <button
          type="button"
          className={`exercise-card${isSelected ? ' exercise-card--selected' : ''}`}
          onClick={() => onSelect(SQUAT_EXERCISE.id)}
          aria-pressed={isSelected}
        >
          <SquatIcon className="exercise-card__icon" />
          <div className="exercise-card__body">
            <div className="exercise-card__title-row">
              <h3>{SQUAT_EXERCISE.name}</h3>
              <span className="exercise-card__difficulty">{SQUAT_EXERCISE.difficulty}</span>
            </div>
            <p className="exercise-card__description">{SQUAT_EXERCISE.description}</p>
            <dl className="exercise-card__meta">
              <div>
                <dt>Target muscles</dt>
                <dd>{SQUAT_EXERCISE.muscles.join(', ')}</dd>
              </div>
              <div>
                <dt>Recommended</dt>
                <dd>
                  {SQUAT_EXERCISE.prescription.sets} sets × {SQUAT_EXERCISE.prescription.reps}{' '}
                  reps · {SQUAT_EXERCISE.prescription.restSeconds}s rest
                </dd>
              </div>
            </dl>
          </div>
          {isSelected && <span className="exercise-card__badge">Selected</span>}
        </button>
      </div>

      <div className="exercise-select__actions">
        <button
          type="button"
          className="btn btn--primary"
          disabled={!isSelected}
          onClick={onStart}
        >
          Start Squat Workout
        </button>
        {!isSelected && (
          <p className="exercise-select__hint">Select the squat card above to enable start.</p>
        )}
      </div>
    </section>
  )
}

export default ExerciseSelect