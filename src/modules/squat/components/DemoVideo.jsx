import { useEffect, useRef, useState } from 'react'

const DEFAULT_ERROR_MESSAGE =
  'The squat demonstration video could not be loaded. Confirm that public/media/squat-demo.mp4 exists and refresh the page.'

function DemoVideo({ src, onComplete }) {
  const videoRef = useRef(null)
  const [hasError, setHasError] = useState(false)
  const [isPlaying, setIsPlaying] = useState(false)

  useEffect(() => {
    const video = videoRef.current
    if (!video || hasError) {
      return undefined
    }

    video.muted = true
    const tryPlay = () => {
      const playPromise = video.play()
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => setIsPlaying(true))
          .catch(() => {
            window.setTimeout(tryPlay, 300)
          })
      }
    }

    if (video.readyState >= 2) {
      tryPlay()
    } else {
      video.addEventListener('loadeddata', tryPlay, { once: true })
    }

    return () => {
      video.removeEventListener('loadeddata', tryPlay)
    }
  }, [hasError, src])

  const handleError = () => {
    setHasError(true)
  }

  const handleEnded = () => {
    setIsPlaying(false)
    onComplete?.()
  }

  const handleUnmute = () => {
    const video = videoRef.current
    if (!video) {
      return
    }
    video.muted = false
    void video.play()
  }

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
      <button type="button" className="demo-video__unmute btn btn--ghost" onClick={handleUnmute}>
        Turn sound on
      </button>
    </div>
  )
}

export default DemoVideo