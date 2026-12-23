import { useCallback, useEffect, useRef, useState } from 'react'
import { createSpeechQueue, preloadCoachVoices } from './lib/speechSynthesisCoach.js'
import { mergeSpeechQueueOptions } from './lib/speechVoiceConfig.js'
import DemoVideo from './components/DemoVideo.jsx'
import ExerciseSelect from './components/ExerciseSelect.jsx'
import CameraSetup from './components/CameraSetup.jsx'
import VoiceAssistant from './components/VoiceAssistant.jsx'
import './squat-workout.css'

const DEMO_VIDEO_SRC = '/media/squat-demo.mp4'

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'workouts', label: 'Workouts' },
  { id: 'progress', label: 'Progress' },
]

function SquatWorkoutPage() {
  const [stage, setStage] = useState('select')
  const [selectedExerciseId, setSelectedExerciseId] = useState(null)
  const [activeNav] = useState('workouts')
  const [demoReplayKey, setDemoReplayKey] = useState(0)
  const [voiceSessionKey, setVoiceSessionKey] = useState(0)

  const speechQueueRef = useRef(null)
  if (speechQueueRef.current === null) {
    speechQueueRef.current = createSpeechQueue(mergeSpeechQueueOptions())
  }

  useEffect(() => {
    void preloadCoachVoices()
  }, [])

  useEffect(() => {
    const queue = speechQueueRef.current
    if (!queue) {
      return
    }
    if (stage === 'camera-setup') {
      queue.cancelOwner('assistant')
    } else if (stage === 'voice-assistant') {
      queue.cancelOwner('workout')
    }
  }, [stage])

  const handleStart = () => {
    if (selectedExerciseId === 'squat') {
      setStage('demonstration')
    }
  }

  const handleBackToSelect = () => {
    setStage('select')
  }

  const enterVoiceAssistant = useCallback(() => {
    setVoiceSessionKey((key) => key + 1)
    setStage('voice-assistant')
  }, [])

  const handleDemoComplete = () => {
    enterVoiceAssistant()
  }

  const handleReplayDemo = () => {
    setDemoReplayKey((key) => key + 1)
    setStage('demonstration')
  }

  const handleContinueAfterDemo = () => {
    enterVoiceAssistant()
  }

  const handleEnterCameraSetup = useCallback(() => {
    setStage('camera-setup')
  }, [])

  const handleBackFromCamera = useCallback(() => {
    setStage('voice-assistant')
  }, [])

  return (
    <div className="squat-dashboard">
      <aside className="squat-dashboard__sidebar" aria-label="Main navigation">
        <div className="squat-dashboard__brand">
          <span className="squat-dashboard__logo" aria-hidden="true">
            FV
          </span>
          <div>
            <p className="squat-dashboard__brand-name">FitVision AI</p>
            <p className="squat-dashboard__brand-tag">Smart workout coaching</p>
          </div>
        </div>

        <nav className="squat-dashboard__nav">
          <ul>
            {NAV_ITEMS.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={`squat-dashboard__nav-item${
                    activeNav === item.id ? ' squat-dashboard__nav-item--active' : ''
                  }`}
                  aria-current={activeNav === item.id ? 'page' : undefined}
                >
                  {item.label}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="squat-dashboard__sidebar-footer">
          <p>Stage A · Camera &amp; workout</p>
        </div>
      </aside>

      <main className={`squat-dashboard__main${stage === 'camera-setup' ? ' squat-dashboard__main--camera' : ''}`}>
        <header className="squat-dashboard__topbar">
          <div>
            <p className="squat-dashboard__eyebrow">Workouts</p>
            <h1>Squat module</h1>
          </div>
          <span className="squat-dashboard__status-pill">AI session ready</span>
        </header>

        <div className="squat-dashboard__stage">
        {stage === 'select' && (
          <ExerciseSelect
            selectedId={selectedExerciseId}
            onSelect={setSelectedExerciseId}
            onStart={handleStart}
          />
        )}

        {stage === 'demonstration' && (
          <section className="demo-stage" aria-labelledby="demo-stage-heading">
            <header className="demo-stage__header">
              <h2 id="demo-stage-heading">Demonstration</h2>
              <p>Review proper squat form before calibration and live coaching.</p>
            </header>
            <div className="demo-stage__panel">
              <DemoVideo
                key={demoReplayKey}
                src={DEMO_VIDEO_SRC}
                onComplete={handleDemoComplete}
              />
            </div>
            <div className="demo-stage__actions demo-stage__actions--row">
              <button type="button" className="btn btn--ghost" onClick={handleBackToSelect}>
                ← Back
              </button>
              <button type="button" className="btn btn--primary" onClick={handleContinueAfterDemo}>
                Continue
              </button>
            </div>
          </section>
        )}

        {stage === 'demonstration-complete' && (
          <section className="demo-stage" aria-labelledby="demo-complete-heading">
            <header className="demo-stage__header">
              <h2 id="demo-complete-heading">Demonstration complete</h2>
            </header>
            <div className="demo-stage__complete-panel">
              <p>
                Demonstration completed. Voice assistant will start here in the next phase.
              </p>
            </div>
            <div className="demo-stage__actions demo-stage__actions--row">
              <button type="button" className="btn btn--ghost" onClick={handleReplayDemo}>
                Replay Demo
              </button>
              <button type="button" className="btn btn--primary" onClick={handleContinueAfterDemo}>
                Continue
              </button>
            </div>
          </section>
        )}

        {stage === 'voice-assistant' && (
          <VoiceAssistant
            key={voiceSessionKey}
            active={stage === 'voice-assistant'}
            speechQueueRef={speechQueueRef}
            onRequestReplay={handleReplayDemo}
            onBack={handleBackToSelect}
            onEnterCameraSetup={handleEnterCameraSetup}
          />
        )}

        {stage === 'camera-setup' && (
          <CameraSetup speechQueueRef={speechQueueRef} onBack={handleBackFromCamera} />
        )}
        </div>
      </main>
    </div>
  )
}

export default SquatWorkoutPage