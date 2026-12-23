import { useCallback, useEffect, useRef, useState } from 'react'

const DEFAULT_ERROR_MESSAGE =
  'The squat demonstration video could not be loaded. Confirm that public/media/squat-demo.mp4 exists and refresh the page.'

function DemoVideo({ src, onComplete }) {
  const videoRef = useRef(null)
  const [hasError, setHasError] = useState(false)
  const [isPlaying, setIsPlaying] = useState(false)
  const [soundOn, setSoundOn] = useState(false)
  const [autoplayBlocked, setAutoplayBlocked] = useState(false)

  const tryPlay = useCallback(async (preferSound) => {
    const video = videoRef.current
    if (!video) {
      return
    }
    video.muted = !preferSound
    try {
      await video.play()
      setIsPlaying(true)
      setAutoplayBlocked(false)
      if (preferSound) {
        setSoundOn(true)
      }
    } catch {
      video.muted = true
      setSoundOn(false)
      setAutoplayBlocked(true)
      try {
        await video.play()
        setIsPlaying(true)
      } catch {
        window.setTimeout(() => {
          const retry = videoRef.current
          if (retry) {
            retry.muted = true
            void retry.play().then(() => setIsPlaying(true))
          }
        }, 300)
      }
    }
  }, [])

  useEffect(() => {
    const video = videoRef.current
    if (!video || hasError) {
      return undefined
    }

    video.muted = true
    if (video.readyState >= 2) {
      void tryPlay(false)
    } else {
      const onReady = () => {
        void tryPlay(false)
      }
      video.addEventListener('loadeddata', onReady, { once: true })
      return () => video.removeEventListener('loadeddata', onReady)
    }

    return undefined
  }, [hasError, src, tryPlay])

  const handleError = () => {
    setHasError(true)
  }

  const handleEnded = () => {
    setIsPlaying(false)
    onComplete?.()
  }

  const toggleSound = useCallback(() => {
    const video = videoRef.current
    if (!video) {
      return
    }
    if (soundOn) {
      video.muted = true
      setSoundOn(false)
      return
    }
    video.muted = false
    void tryPlay(true)
  }, [soundOn, tryPlay])

  if (hasError) {
    return (
      <div className="demo-video demo-video--error" role="alert">
        <p className="demo-video__error-title">Video unavailable</p>
        <p className="demo-video__error-text">{DEFAULT_ERROR_MESSAGE}</p>
        <p className="demo-video__error-path">
          Expected URL: <code>{src}</code>
        </p>
      </div>
    )
  }

  return (
    <div className="demo-video">
      <p className="demo-video__badge" role="status" aria-live="polite">
        {isPlaying ? 'Playing demonstration…' : 'Loading video…'}
        {' · '}
        Sound: {soundOn ? 'on' : 'off'}
        {autoplayBlocked && !soundOn ? ' (tap sound control to unmute)' : ''}
      </p>
      <video
        ref={videoRef}
        className="demo-video__player"
        src={src}
        autoPlay
        playsInline
        muted
        preload="auto"
        onEnded={handleEnded}
        onError={handleError}
        onPlay={() => setIsPlaying(true)}
      >
        Your browser does not support HTML video playback.
      </video>
      <button
        type="button"
        className="demo-video__unmute btn btn--ghost"
        onClick={toggleSound}
        aria-pressed={soundOn}
      >
        {soundOn ? 'Turn sound off' : 'Turn sound on'}
      </button>
    </div>
  )
}

export default DemoVideo