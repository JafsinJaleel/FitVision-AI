import { useCallback, useEffect, useRef, useState } from 'react'
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'
import {
  BODY_STATUS,
  evaluateSetupVisibility,
  MEDIAPIPE_WASM_BASE,
  POSE_MODEL_PATH,
} from '../lib/poseConfig.js'
import { createSelectionTracker, updateSelectionTracker } from '../lib/poseSelection.js'
import { createLandmarkSmoother } from '../lib/landmarkSmoothing.js'
import { buildSquatLandmarkSnapshot } from '../lib/squatLandmarks.js'
import { drawPoseWithVisibility } from '../lib/poseVisualization.js'

const VISIBILITY_UPDATE_MS = 400

/** User-facing copy keyed by `updateSelectionTracker().message` or internal keys. */
const SELECTION_STATUS_LABELS = {
  centre_person_selected: 'Centre person selected',
  no_suitable_central_person: 'No suitable central person detected',
  recovering_selection: 'Recovering person selection…',
  selection_switched: 'Centre person selection switched',
  person_locked: 'Workout person locked',
}

/**
 * @param {number|null} selectedIndex
 * @param {string|null} message
 * @param {boolean} recovering
 */
function resolveSelectionStatusKey(selectedIndex, message, recovering) {
  if (message) {
    return message
  }
  if (recovering) {
    return 'recovering_selection'
  }
  if (selectedIndex !== null) {
    return 'centre_person_selected'
  }
  return 'no_suitable_central_person'
}

export function usePoseLandmarker({ videoRef, canvasRef, enabled, lockSelectedPersonRef, formOverlayRef }) {
  const landmarkerRef = useRef(null)
  const lastVideoTimeRef = useRef(-1)
  const lastVisibilityUpdateRef = useRef(0)
  const bodyStatusRef = useRef('position')

  const selectionTrackerRef = useRef(createSelectionTracker())
  const squatSnapshotRef = useRef(null)
  const rawSelectedPoseRef = useRef(null)
  const landmarkSmootherRef = useRef(null)
  const frameIdRef = useRef(0)
  const selectionStatusRef = useRef('no_suitable_central_person')
  const mountedRef = useRef(true)
  const trackingHealthRef = useRef(false)
  const lastPublishedTrackingReadyRef = useRef(false)

  const [modelStatus, setModelStatus] = useState('idle')
  const [modelError, setModelError] = useState('')
  const [bodyStatusKey, setBodyStatusKey] = useState('position')
  const [selectionStatusKey, setSelectionStatusKey] = useState('no_suitable_central_person')
  const [trackingReady, setTrackingReady] = useState(false)

  const resetSessionRefs = useCallback(() => {
    selectionTrackerRef.current = createSelectionTracker()
    squatSnapshotRef.current = null
    rawSelectedPoseRef.current = null
    if (landmarkSmootherRef.current == null) {
      landmarkSmootherRef.current = createLandmarkSmoother()
    } else {
      landmarkSmootherRef.current.reset()
    }
    frameIdRef.current = 0
    lastVideoTimeRef.current = -1
    lastVisibilityUpdateRef.current = 0
    selectionStatusRef.current = 'no_suitable_central_person'
    trackingHealthRef.current = false
    lastPublishedTrackingReadyRef.current = false
    if (mountedRef.current) {
      setTrackingReady(false)
    }
  }, [])

  const publishBodyStatus = useCallback((key) => {
    if (bodyStatusRef.current === key) {
      return
    }
    bodyStatusRef.current = key
    if (mountedRef.current) {
      setBodyStatusKey(key)
    }
  }, [])

  const publishTrackingReady = useCallback((ready) => {
    trackingHealthRef.current = ready
    if (lastPublishedTrackingReadyRef.current === ready) {
      return
    }
    lastPublishedTrackingReadyRef.current = ready
    if (mountedRef.current) {
      setTrackingReady(ready)
    }
  }, [])

  const publishSelectionStatus = useCallback((selectedIndex, message, recovering) => {
    const key = resolveSelectionStatusKey(selectedIndex, message, recovering)
    if (key === selectionStatusRef.current) {
      return
    }
    selectionStatusRef.current = key
    if (mountedRef.current) {
      setSelectionStatusKey(key)
    }
  }, [])

  const closeLandmarker = useCallback(() => {
    try {
      landmarkerRef.current?.close()
    } catch {
      /* ignore */
    }
    landmarkerRef.current = null
  }, [])

  const initModel = useCallback(async () => {
    if (landmarkerRef.current) {
      return landmarkerRef.current
    }

    if (mountedRef.current) {
      setModelStatus('loading')
      setModelError('')
    }

    const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_BASE)
    const landmarker = await PoseLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: POSE_MODEL_PATH,
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numPoses: 3,
    })
    landmarkerRef.current = landmarker
    if (mountedRef.current) {
      setModelStatus('ready')
    }
    return landmarker
  }, [])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    if (!enabled) {
      resetSessionRefs()
      publishBodyStatus('position')
      if (mountedRef.current) {
        setSelectionStatusKey('no_suitable_central_person')
      }
      return undefined
    }

    resetSessionRefs()

    let disposed = false
    let rafId = 0
    let tabVisible = typeof document !== 'undefined' ? !document.hidden : true

    const onVisibility = () => {
      tabVisible = !document.hidden
    }
    document.addEventListener('visibilitychange', onVisibility)

    const syncCanvasSize = () => {
      const video = videoRef.current
      const canvas = canvasRef.current
      if (!video || !canvas || !video.videoWidth || !video.videoHeight) {
        return false
      }
      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth
        canvas.height = video.videoHeight
      }
      return true
    }

    const runFrame = (landmarker) => {
      if (disposed) {
        return
      }
      if (!tabVisible) {
        rafId = requestAnimationFrame(() => runFrame(landmarker))
        return
      }

      const video = videoRef.current
      const canvas = canvasRef.current

      if (!video || !canvas || !landmarker || video.readyState < 2) {
        rafId = requestAnimationFrame(() => runFrame(landmarker))
        return
      }

      if (!syncCanvasSize()) {
        rafId = requestAnimationFrame(() => runFrame(landmarker))
        return
      }

      const ctx = canvas.getContext('2d')
      if (!ctx) {
        rafId = requestAnimationFrame(() => runFrame(landmarker))
        return
      }

      if (video.currentTime !== lastVideoTimeRef.current) {
        lastVideoTimeRef.current = video.currentTime
        frameIdRef.current += 1
        const results = landmarker.detectForVideo(video, performance.now())
        const poses = results.landmarks ?? []
        const now = performance.now()

        const preventPersonSwitch = lockSelectedPersonRef?.current === true
        const selectionResult = updateSelectionTracker(
          selectionTrackerRef.current,
          poses,
          preventPersonSwitch ? { preventPersonSwitch: true } : undefined,
        )
        selectionTrackerRef.current = selectionResult.state

        const selectedIndex = selectionResult.selectedIndex
        const hasValidSelection =
          selectedIndex !== null &&
          Number.isInteger(selectedIndex) &&
          selectedIndex >= 0 &&
          selectedIndex < poses.length

        ctx.clearRect(0, 0, canvas.width, canvas.height)

        let smoothedSelectedPose = null

        if (landmarkSmootherRef.current == null) {
          landmarkSmootherRef.current = createLandmarkSmoother()
        }

        if (hasValidSelection) {
          if (selectionResult.message === 'selection_switched') {
            landmarkSmootherRef.current.reset()
          }
          const selectedPose = poses[selectedIndex]
          rawSelectedPoseRef.current = selectedPose
          smoothedSelectedPose = landmarkSmootherRef.current.update(selectedPose, now)
        } else {
          rawSelectedPoseRef.current = null
          landmarkSmootherRef.current.reset()
        }

        if (poses.length > 0) {
          for (let index = 0; index < poses.length; index += 1) {
            const isSelected = hasValidSelection && index === selectedIndex
            const landmarks =
              isSelected && smoothedSelectedPose ? smoothedSelectedPose : poses[index]
            const overlay = isSelected ? formOverlayRef?.current : null
            drawPoseWithVisibility(ctx, landmarks, PoseLandmarker.POSE_CONNECTIONS, {
              selected: isSelected,
              issueIndices: overlay?.issueIndices ?? null,
            })
          }
        }

        let selectionMessage = selectionResult.message
        if (preventPersonSwitch && selectedIndex !== null) {
          if (selectionResult.recovering) {
            selectionMessage = 'recovering_selection'
          } else if (selectionResult.message === 'no_suitable_central_person') {
            selectionMessage = 'no_suitable_central_person'
          } else {
            selectionMessage = 'person_locked'
          }
        }
        publishSelectionStatus(selectedIndex, selectionMessage, selectionResult.recovering)

        if (hasValidSelection && smoothedSelectedPose) {
          squatSnapshotRef.current = buildSquatLandmarkSnapshot(smoothedSelectedPose, {
            timestampMs: now,
            frameId: frameIdRef.current,
            selectionScore: selectionResult.score,
            centroid: selectionResult.state.centroid ?? undefined,
            selection: {
              selectedIndex,
              message: selectionResult.message,
              recovering: selectionResult.recovering,
              smoothed: true,
            },
          })

          const visibilityKey = evaluateSetupVisibility(smoothedSelectedPose)
          const selectionStable =
            !selectionResult.recovering && selectionResult.message !== 'no_suitable_central_person'
          publishTrackingReady(
            selectionStable &&
              visibilityKey === 'ready' &&
              squatSnapshotRef.current.allRequiredVisible === true,
          )

          if (now - lastVisibilityUpdateRef.current >= VISIBILITY_UPDATE_MS) {
            lastVisibilityUpdateRef.current = now
            publishBodyStatus(visibilityKey)
          }
        } else {
          squatSnapshotRef.current = null
          publishTrackingReady(false)
          if (now - lastVisibilityUpdateRef.current >= VISIBILITY_UPDATE_MS) {
            lastVisibilityUpdateRef.current = now
            publishBodyStatus('position')
          }
        }
      }

      rafId = requestAnimationFrame(() => runFrame(landmarker))
    }

    const start = async () => {
      try {
        const landmarker = await initModel()
        if (disposed || !landmarker) {
          return
        }
        rafId = requestAnimationFrame(() => runFrame(landmarker))
      } catch (err) {
        if (disposed || !mountedRef.current) {
          return
        }
        const message =
          err instanceof Error ? err.message : 'Failed to load the pose detection model.'
        setModelError(message)
        setModelStatus('error')
        closeLandmarker()
      }
    }

    start()

    return () => {
      disposed = true
      document.removeEventListener('visibilitychange', onVisibility)
      cancelAnimationFrame(rafId)
      resetSessionRefs()
    }
  }, [
    canvasRef,
    closeLandmarker,
    enabled,
    initModel,
    publishBodyStatus,
    publishSelectionStatus,
    publishTrackingReady,
    resetSessionRefs,
    lockSelectedPersonRef,
    formOverlayRef,
    videoRef,
  ])

  useEffect(() => {
    return () => {
      closeLandmarker()
    }
  }, [closeLandmarker])

  return {
    modelStatus,
    modelError,
    bodyStatusMessage: BODY_STATUS[bodyStatusKey] ?? BODY_STATUS.position,
    bodyStatusKey,
    selectionStatusKey,
    selectionStatusMessage:
      SELECTION_STATUS_LABELS[selectionStatusKey] ??
      SELECTION_STATUS_LABELS.no_suitable_central_person,
    squatSnapshotRef,
    rawSelectedPoseRef,
    trackingReady,
    trackingHealthRef,
    stopDetection: () => {
      closeLandmarker()
      resetSessionRefs()
      setModelStatus('idle')
      publishBodyStatus('position')
      setSelectionStatusKey('no_suitable_central_person')
      publishTrackingReady(false)
    },
  }
}