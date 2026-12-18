import { useCallback, useEffect, useRef, useState } from 'react'

function mapCameraError(error) {
  if (!error) {
    return { code: 'unknown', message: 'Could not access the camera.' }
  }
  const name = error.name || ''
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return {
      code: 'permission_denied',
      message: 'Camera permission was denied. Allow camera access in your browser settings and try again.',
    }
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      code: 'not_found',
      message: 'No camera was found on this device.',
    }
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return {
      code: 'in_use',
      message: 'The camera is already in use by another application.',
    }
  }
  if (name === 'OverconstrainedError') {
    return {
      code: 'unsupported',
      message: 'The requested camera settings are not supported.',
    }
  }
  if (name === 'SecurityError') {
    return {
      code: 'insecure_context',
      message: 'Camera access requires a secure context (HTTPS or localhost).',
    }
  }
  return {
    code: 'init_failed',
    message: error.message || 'Could not access the camera.',
  }
}

/**
 * @param {HTMLVideoElement} video
 * @param {number} [timeoutMs]
 */
function waitForVideoReady(video, timeoutMs = 12000) {
  return new Promise((resolve, reject) => {
    if (video.readyState >= 2 && video.videoWidth > 0) {
      resolve()
      return
    }

    const onReady = () => {
      if (video.videoWidth > 0) {
        cleanup()
        resolve()
      }
    }

    const onError = () => {
      cleanup()
      reject(new Error('Camera video failed to initialize.'))
    }

    const timer = window.setTimeout(() => {
      cleanup()
      reject(new Error('Camera video timed out while starting.'))
    }, timeoutMs)

    const cleanup = () => {
      video.removeEventListener('loadeddata', onReady)
      video.removeEventListener('loadedmetadata', onReady)
      video.removeEventListener('error', onError)
      window.clearTimeout(timer)
    }

    video.addEventListener('loadeddata', onReady)
    video.addEventListener('loadedmetadata', onReady)
    video.addEventListener('error', onError)
  })
}

/**
 * @param {{ autoStart?: boolean }} [options]
 */
export function useCamera({ autoStart = false } = {}) {
  const videoRef = useRef(null)
  const streamRef = useRef(null)
  const startingRef = useRef(false)
  const autoStartedRef = useRef(false)

  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const [errorCode, setErrorCode] = useState('')

  const stop = useCallback(() => {
    const stream = streamRef.current
    if (stream) {
      for (const track of stream.getTracks()) {
        track.stop()
      }
    }
    streamRef.current = null
    const video = videoRef.current
    if (video) {
      video.srcObject = null
    }
    startingRef.current = false
    setStatus('idle')
  }, [])

  const start = useCallback(async () => {
    if (startingRef.current || streamRef.current) {
      return true
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('error')
      setErrorCode('unsupported')
      setError('This browser does not support camera access.')
      return false
    }

    startingRef.current = true
    stop()
    setError('')
    setErrorCode('')
    setStatus('starting')

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      })

      streamRef.current = stream
      const video = videoRef.current
      if (video) {
        video.srcObject = stream
        await video.play()
        await waitForVideoReady(video)
      }
      setStatus('active')
      startingRef.current = false
      return true
    } catch (err) {
      const mapped = mapCameraError(err)
      setStatus('error')
      setErrorCode(mapped.code)
      setError(mapped.message)
      startingRef.current = false
      stop()
      return false
    }
  }, [stop])

  useEffect(() => {
    if (!autoStart || autoStartedRef.current) {
      return undefined
    }
    autoStartedRef.current = true
    void start()
    return undefined
  }, [autoStart, start])

  useEffect(() => {
    return () => {
      const stream = streamRef.current
      if (stream) {
        for (const track of stream.getTracks()) {
          track.stop()
        }
      }
      streamRef.current = null
      startingRef.current = false
    }
  }, [])

  return {
    videoRef,
    status,
    error,
    errorCode,
    isActive: status === 'active',
    isStarting: status === 'starting',
    start,
    stop,
  }
}