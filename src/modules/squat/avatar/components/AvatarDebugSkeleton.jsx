import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { PoseLandmarker } from '@mediapipe/tasks-vision'
import { useAvatarPoseContext } from '../context/AvatarPoseContext.js'
import { AVATAR_SMOOTHING_CONFIG } from '../config/avatarSmoothingConfig.js'

function resolvePair(connection) {
  if (Array.isArray(connection)) {
    return connection
  }
  if (connection && typeof connection.start === 'number') {
    return [connection.start, connection.end]
  }
  return null
}

const CONNECTIONS = PoseLandmarker.POSE_CONNECTIONS
const JOINT_RADIUS = 0.035
const BONE_COLOR = '#5eead4'
const JOINT_COLOR = '#f8fafc'
const DIM_COLOR = '#64748b'

function AvatarDebugSkeleton() {
  const { positionsRef, statusRef, visibleRef } = useAvatarPoseContext()
  const lineRef = useRef(/** @type {THREE.LineSegments|null} */ (null))
  const jointsRef = useRef(/** @type {THREE.InstancedMesh|null} */ (null))
  const tmpMatrix = useMemo(() => new THREE.Matrix4(), [])
  const tmpPosition = useMemo(() => new THREE.Vector3(), [])
  const tmpScale = useMemo(() => new THREE.Vector3(1, 1, 1), [])
  const tmpQuat = useMemo(() => new THREE.Quaternion(), [])

  const segmentCount = useMemo(() => {
    let n = 0
    for (const c of CONNECTIONS) {
      const pair = resolvePair(c)
      if (pair) {
        n += 1
      }
    }
    return n
  }, [])

  const lineGeometry = useMemo(() => {
    const positions = new Float32Array(segmentCount * 2 * 3)
    const colors = new Float32Array(segmentCount * 2 * 3)
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    return geo
  }, [segmentCount])

  useEffect(() => {
    return () => lineGeometry.dispose()
  }, [lineGeometry])

  useFrame(() => {
    const pts = positionsRef.current
    const line = lineRef.current
    const joints = jointsRef.current
    if (!pts || !line) {
      return
    }

    const posAttr = line.geometry.attributes.position
    const colAttr = line.geometry.attributes.color
    const tracking = statusRef.current.tracking

    let seg = 0
    for (const connection of CONNECTIONS) {
      const pair = resolvePair(connection)
      if (!pair) {
        continue
      }
      const [a, b] = pair
      if (a >= AVATAR_SMOOTHING_CONFIG.landmarkCount || b >= AVATAR_SMOOTHING_CONFIG.landmarkCount) {
        continue
      }

      const a3 = a * 3
      const b3 = b * 3
      const vi = seg * 6

      const ax = pts[a3]
      const ay = pts[a3 + 1]
      const az = pts[a3 + 2]
      const bx = pts[b3]
      const by = pts[b3 + 1]
      const bz = pts[b3 + 2]

      const vis = visibleRef.current
      const valid = vis && vis[a] === 1 && vis[b] === 1

      posAttr.array[vi] = ax
      posAttr.array[vi + 1] = ay
      posAttr.array[vi + 2] = az
      posAttr.array[vi + 3] = bx
      posAttr.array[vi + 4] = by
      posAttr.array[vi + 5] = bz

      const color = tracking && valid ? BONE_COLOR : DIM_COLOR
      const cr = parseInt(color.slice(1, 3), 16) / 255
      const cg = parseInt(color.slice(3, 5), 16) / 255
      const cb = parseInt(color.slice(5, 7), 16) / 255
      for (let c = 0; c < 2; c += 1) {
        const base = vi + c * 3
        colAttr.array[base] = cr
        colAttr.array[base + 1] = cg
        colAttr.array[base + 2] = cb
      }

      seg += 1
    }

    posAttr.needsUpdate = true
    colAttr.needsUpdate = true

    const vis = visibleRef.current
    if (joints) {
      for (let i = 0; i < AVATAR_SMOOTHING_CONFIG.landmarkCount; i += 1) {
        const i3 = i * 3
        tmpPosition.set(pts[i3], pts[i3 + 1], pts[i3 + 2])
        const scale = vis && vis[i] === 1 ? JOINT_RADIUS : 0.001
        tmpScale.set(scale, scale, scale)
        tmpMatrix.compose(tmpPosition, tmpQuat, tmpScale)
        joints.setMatrixAt(i, tmpMatrix)
      }
      joints.instanceMatrix.needsUpdate = true
    }
  })

  return (
    <group>
      <lineSegments ref={lineRef} geometry={lineGeometry}>
        <lineBasicMaterial vertexColors linewidth={2} />
      </lineSegments>
      <instancedMesh
        ref={jointsRef}
        args={[undefined, undefined, AVATAR_SMOOTHING_CONFIG.landmarkCount]}
      >
        <sphereGeometry args={[1, 10, 10]} />
        <meshStandardMaterial color={JOINT_COLOR} emissive="#334155" emissiveIntensity={0.35} />
      </instancedMesh>
    </group>
  )
}

export default AvatarDebugSkeleton