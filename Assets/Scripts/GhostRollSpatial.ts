// GhostRollSpatial.ts
// Plain math helpers (no @component, no scene writes). Used by GhostRollMain for the
// one-time yaw-only anchoring of the content root and the off-screen arrow.
// Lens Studio convention: cameras look down local -Z, +X right, +Y up. Units: cm.

const RAD2DEG = 180 / Math.PI;
const DEG2RAD = Math.PI / 180;

export interface AnchorPose { position: vec3; rotation: quat; yawDeg: number; }
export interface OffscreenResult { offscreen: boolean; screenAngleDeg: number; hAngleDeg: number; vAngleDeg: number; }

export function isFiniteVec3(v: vec3): boolean {
  return !!v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
}

export function lookDirection(cameraTransform: Transform): vec3 {
  return cameraTransform.getWorldRotation().multiplyVec3(new vec3(0, 0, -1));
}

/**
 * Yaw-only anchor pose: position sits eyeHeightCm below the camera (world up),
 * rotation maps the root's local -Z onto the normalized XZ projection d of the look dir.
 *
 * Identity check: rotating about +Y by yaw maps (0,0,-1) to (-sin(yaw), 0, -cos(yaw)).
 * Setting that equal to d gives sin(yaw) = -d.x, cos(yaw) = -d.z => yaw = atan2(-d.x, -d.z).
 *   look (0,0,-1) -> yaw = atan2(0, 1)  = 0
 *   look (-1,0,0) -> yaw = atan2(1, 0)  = +90 deg; (-sin90, 0, -cos90) = (-1,0,0)  OK
 */
export function computeAnchorPose(camPos: vec3, camLookDir: vec3, eyeHeightCm: number): AnchorPose | null {
  if (!isFiniteVec3(camPos) || !isFiniteVec3(camLookDir)) return null;
  const len = Math.sqrt(camLookDir.x * camLookDir.x + camLookDir.z * camLookDir.z);
  if (!(len >= 1e-3)) return null; // looking straight up/down (or NaN)
  const dx = camLookDir.x / len;
  const dz = camLookDir.z / len;
  const eye = Number.isFinite(eyeHeightCm) ? eyeHeightCm : 0;
  const position = new vec3(camPos.x, camPos.y - eye, camPos.z);
  const yaw = Math.atan2(-dx, -dz);
  const rotation = quat.angleAxis(yaw, vec3.up());
  return { position, rotation, yawDeg: yaw * RAD2DEG };
}

/**
 * Off-screen test for a world point against the camera frustum, with hysteresis.
 * Enter off-screen past (half-FOV + margin); return on-screen only when strictly inside half-FOV.
 * screenAngleDeg: 0 = right, 90 = up in the view plane; -90 when the target is dead behind.
 */
export function offscreen(camera: Camera, targetWorld: vec3, marginDeg: number, wasOffscreen: boolean): OffscreenResult {
  const p = camera.getSceneObject().getTransform().getInvertedWorldTransform().multiplyPoint(targetWorld);

  let fov = camera.fov;
  if (!(fov > 0)) fov = 0.8;
  let aspect = camera.aspect;
  if (!(aspect > 0)) aspect = 1;

  const vHalfDeg = (fov / 2) * RAD2DEG;
  const hHalfDeg = Math.atan(Math.tan(fov / 2) * aspect) * RAD2DEG;
  const margin = Number.isFinite(marginDeg) ? marginDeg : 0;

  const behind = p.z >= -1e-3;
  // Informational when behind (values approach +/-180).
  const hAngleDeg = Math.atan2(p.x, -p.z) * RAD2DEG;
  const vAngleDeg = Math.atan2(p.y, -p.z) * RAD2DEG;
  const absH = Math.abs(hAngleDeg);
  const absV = Math.abs(vAngleDeg);

  let isOff: boolean;
  if (!wasOffscreen) {
    isOff = behind || absH > hHalfDeg + margin || absV > vHalfDeg + margin;
  } else {
    isOff = !(!behind && absH < hHalfDeg && absV < vHalfDeg);
  }

  let screenAngleDeg: number;
  if (Math.abs(p.x) < 1e-4 && Math.abs(p.y) < 1e-4) {
    screenAngleDeg = -90; // dead behind/ahead on axis: point down toward the mat
  } else {
    screenAngleDeg = Math.atan2(p.y, p.x) * RAD2DEG;
  }

  return { offscreen: isOff, screenAngleDeg, hAngleDeg, vAngleDeg };
}

// Exported for callers that want consistent conversions.
export const SPATIAL_DEG2RAD = DEG2RAD;
export const SPATIAL_RAD2DEG = RAD2DEG;
