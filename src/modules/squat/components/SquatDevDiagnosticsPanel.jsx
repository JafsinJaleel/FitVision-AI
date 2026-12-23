import { useCallback, useEffect, useState } from 'react'
import {
  collectSquatDevDiagnosticSnapshot,
  formatDiagValue,
} from '../lib/squatDevDiagnostics.js'

const POLL_MS = 180

/**
 * @param {{ label: string, value: unknown, tone?: 'ok'|'warn'|'bad'|'muted' }} props
 */
function DiagRow({ label, value, tone = 'muted' }) {
  return (
    <p className={`squat-dev-diag__row squat-dev-diag__row--${tone}`}>
      <span className="squat-dev-diag__label">{label}</span>
      <span className="squat-dev-diag__value">{formatDiagValue(value)}</span>
    </p>
  )
}

/**
 * @param {{ title: string, children: import('react').ReactNode }} props
 */
function DiagSection({ title, children }) {
  return (
    <div className="squat-dev-diag__section">
      <h3 className="squat-dev-diag__section-title">{title}</h3>
      {children}
    </div>
  )
}

/**
 * Development-only squat + voice diagnostics (read-only).
 */
function SquatDevDiagnosticsPanel({ sources }) {
  const [expanded, setExpanded] = useState(true)
  const [snapshot, setSnapshot] = useState(() => collectSquatDevDiagnosticSnapshot(sources))

  const refresh = useCallback(() => {
    setSnapshot(collectSquatDevDiagnosticSnapshot(sources))
  }, [sources])

  useEffect(() => {
    const id = window.setInterval(refresh, POLL_MS)
    return () => window.clearInterval(id)
  }, [refresh])

  if (!import.meta.env.DEV) {
    return null
  }

  const tr = snapshot.tracking
  const ex = snapshot.exercise
  const sq = snapshot.squat
  const voice = snapshot.voice
  const activityDebug = ex.activityDebug ?? {}
  const depth = sq.depth ?? {}
  const angles = sq.angles ?? {}
  const lastRep = sq.lastRepVerdict

  const trackingTone =
    tr.workoutTrackingHealthy === true
      ? 'ok'
      : tr.trackingHealth === true
        ? 'warn'
        : 'bad'

  return (
    <aside
      className={`squat-dev-diag${expanded ? ' squat-dev-diag--open' : ''}`}
      aria-label="Development diagnostics"
    >
      <header className="squat-dev-diag__header">
        <button
          type="button"
          className="squat-dev-diag__toggle"
          onClick={() => setExpanded((open) => !open)}
          aria-expanded={expanded}
        >
          Dev diagnostics
        </button>
        <span className="squat-dev-diag__badge">DEV</span>
      </header>

      {expanded && (
        <div className="squat-dev-diag__body">
          <DiagSection title="Tracking">
            <DiagRow label="Pose model" value={tr.modelStatus} />
            <DiagRow label="Tracking health" value={tr.trackingHealth} tone={trackingTone} />
            <DiagRow label="Workout tracking OK" value={tr.workoutTrackingHealthy} tone={trackingTone} />
            <DiagRow label="Person detected" value={tr.personDetected} />
            <DiagRow label="Body visibility" value={tr.bodyVisibilityKey} />
            <DiagRow label="Selection" value={tr.selectionStatus} />
            <DiagRow label="Camera view" value={sq.cameraViewLabel || sq.view} />
            <DiagRow label="View confidence" value={sq.viewConfidence} />
          </DiagSection>

          <DiagSection title="Activity & FSM">
            <DiagRow label="Activity state" value={ex.activityState} />
            <DiagRow label="Activity candidate" value={activityDebug.candidateState} />
            <DiagRow label="Candidate frames" value={activityDebug.candidateCount} />
            <DiagRow label="Motion score" value={activityDebug.motionScore} />
            <DiagRow label="FSM phase" value={ex.fsmPhase} />
            <DiagRow
              label="Rep cycle"
              value={
                ex.repCycle?.active
                  ? `active (${ex.repCycle.phasesSeen?.join(' → ') ?? ''})`
                  : 'idle'
              }
            />
            <DiagRow label="Classifier" value={ex.classificationLabel} />
            <DiagRow label="Allow rep count" value={ex.classificationAllowRep} />
            <DiagRow label="Class. age (ms)" value={ex.classificationAgeMs} />
            <DiagRow label="Class. reasons" value={ex.classificationReasons} />
          </DiagSection>

          <DiagSection title="Squat metrics">
            <DiagRow label="Knee L (°)" value={angles.leftKnee} />
            <DiagRow label="Knee R (°)" value={angles.rightKnee} />
            <DiagRow label="Flexion (°)" value={angles.flexionKnee} />
            <DiagRow label="Depth achieved" value={depth.depthAchieved} />
            <DiagRow label="Hip depth" value={depth.hipDepthAchieved} />
            <DiagRow label="Min flexion" value={depth.minFlexionObserved} />
            <DiagRow label="Form OK" value={sq.formOk} tone={sq.formOk ? 'ok' : 'warn'} />
            <DiagRow label="Active coach issue" value={sq.activeCoachIssue} />
            <DiagRow
              label="FSM diag"
              value={
                sq.fsmDiagnostic
                  ? `${sq.fsmDiagnostic.code}: ${sq.fsmDiagnostic.detail}`
                  : null
              }
            />
            <DiagRow
              label="Last rep"
              value={lastRep ? `${lastRep.type}: ${lastRep.message}` : null}
              tone={lastRep?.type === 'accepted' ? 'ok' : lastRep?.type === 'rejected' ? 'warn' : 'muted'}
            />
          </DiagSection>

          <DiagSection title="Voice queue">
            <DiagRow label="Speaking" value={voice?.speaking} tone={voice?.speaking ? 'warn' : 'muted'} />
            <DiagRow label="Queue paused" value={voice?.queuePaused} />
            <DiagRow label="Pending" value={voice?.pendingCount} />
            <DiagRow label="Owner" value={voice?.currentOwner} />
            <DiagRow label="Priority" value={voice?.currentPriority} />
            <DiagRow label="Issue ID" value={voice?.currentIssueId} />
            <DiagRow label="Now playing" value={voice?.currentTextPreview} />
            <DiagRow label="Last spoken" value={voice?.lastSpoken?.text} />
            <DiagRow label="Last issue" value={voice?.lastSpoken?.issueId} />
            <DiagRow label="Pinned voice URI" value={voice?.pinnedVoiceUri} />
          </DiagSection>

          <p className="squat-dev-diag__foot">
            Poll {POLL_MS}ms · analyzer{' '}
            {snapshot.analyzerUpdatedAt ? 'live' : 'idle'}
          </p>
        </div>
      )}
    </aside>
  )
}

export default SquatDevDiagnosticsPanel