# SCHOGYM FitVision — 3D avatar module (Phase I1–I2)

## Purpose

Isolated **debug skeleton** that mirrors smoothed MediaPipe landmarks. This is **not** the final grey anatomical character with orange muscle highlights.

## Sandbox (development)

1. `npm run dev`
2. Open **`http://localhost:5173/avatar-sandbox.html`**
3. Allow camera access; centre your full body.

The main squat app at `/` is unchanged.

## Data contract

Read-only consumer of `squatSnapshotRef` / `squatSnapshotLinkRef`:

- `poseLandmarks` — 33 BlazePose points (already EMA-smoothed in `usePoseLandmarker`)
- `timestampMs`, `frameId`

Do **not** write to workout, form, or rep logic from this module.

## Next phases (not implemented here)

- Rigged anatomical GLB + IK (`blazeBoneMap`, `twoBoneIk`)
- Orange emissive materials on quad/glute meshes
- Optional integration in `CameraSetup.jsx` via `squatSnapshotLinkRef`

## Files

| Area | Role |
|------|------|
| `lib/snapshotReader.js` | Safe ref read |
| `lib/landmarkToScene.js` | Normalized coords → Three.js space + mirror |
| `lib/jointPositions.js` | Grounding + targets |
| `lib/positionSmoothing.js` | Avatar-only EMA |
| `hooks/useAvatarPoseDriver.js` | R3F `useFrame` driver |
| `components/AvatarDebugSkeleton.jsx` | Lines + joint spheres |
| `pages/AvatarSandboxPage.jsx` | Sandbox pose + camera wiring |