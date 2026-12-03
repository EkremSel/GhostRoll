/**
 * GhostRollTestUtils.ts - shared helpers for the Ghost Roll LEAF scenarios (test-only).
 *
 * Reads the Lens through GhostRollMain's public test API and the fixed SceneObject names
 * from GhostRollSceneContracts. Never mutates Lens state except through the public API
 * (goToStep) or the real UIKit buttons, and the camera override used for the walk-around
 * checks, which always restores the original camera pose.
 */
import {GhostRollMain} from "../Scripts/GhostRollMain"
import {Interactable} from "InteractionKit.lspkg/Components/Interaction/Interactable/Interactable"
import {DefaultLeafInteractor} from "Leaf.lspkg/Interactors/interactor/DefaultLeafInteractor"
import {findInteractableByName} from "Leaf.lspkg/Interactors/InteractableUtils"
import {
  DEFAULT_EVENT_TIMEOUT_MS,
  findSceneObjectByName,
  nextFrame,
  waitUntil,
} from "Leaf.lspkg/Utils/common/Utils"
import {UpdateDispatcher} from "Leaf.lspkg/Utils/common/UpdateDispatcher"

export const TAG = "[GhostRollTest]"

export const STEP_COUNT = 5

/** Marker ids in GhostRollSceneContracts.MARKER_IDS order. */
export const ALL_MARKER_IDS: string[] = [
  "collar",
  "rightKneeGrip",
  "kneeLine",
  "matLanding",
  "farArmUnderhook",
  "sideControl",
]

/** Brief "The technique" + done criterion 3: the markers each step shows (MARKER_IDS order). */
export const EXPECTED_MARKERS: {[step: number]: string[]} = {
  1: ["collar", "rightKneeGrip"],
  2: ["kneeLine"],
  3: ["matLanding"],
  4: ["farArmUnderhook"],
  5: ["sideControl"],
}

export function log(msg: string): void {
  print(`${TAG} ${msg}`)
}

export function fmt(v: vec3 | null | undefined): string {
  if (!v) return "null"
  return `(${v.x.toFixed(1)}, ${v.y.toFixed(1)}, ${v.z.toFixed(1)})`
}

export function horiz(v: vec3): vec3 {
  return new vec3(v.x, 0, v.z)
}

export function horizDist(a: vec3, b: vec3): number {
  return horiz(a.sub(b)).length
}

export function angleDeg(a: vec3, b: vec3): number {
  const la = a.length
  const lb = b.length
  if (la < 1e-6 || lb < 1e-6) return NaN
  const c = Math.max(-1, Math.min(1, a.dot(b) / (la * lb)))
  return (Math.acos(c) * 180) / Math.PI
}

export function requireObject(name: string): SceneObject {
  const so = findSceneObjectByName(name)
  if (!so || isNull(so)) {
    throw new Error(`SceneObject "${name}" not found`)
  }
  return so
}

export function worldPos(name: string): vec3 {
  return requireObject(name).getTransform().getWorldPosition()
}

export function getMain(): GhostRollMain {
  const root = requireObject("GhostRollRoot")
  const main = root.getComponent(GhostRollMain.getTypeName()) as GhostRollMain
  if (!main || isNull(main)) {
    throw new Error("GhostRollMain component not found on GhostRollRoot")
  }
  return main
}

/** Every scenario starts on a freshly reset Lens: wait for the one-time floor anchoring. */
export async function waitAnchored(main: GhostRollMain, timeoutMs: number = 15000): Promise<void> {
  await waitUntil(
    () => main.isAnchored() && main.getPhase() !== "anchoring",
    timeoutMs,
    () => `isAnchored=${main.isAnchored()} phase=${main.getPhase()} floorSource=${main.getFloorSource()}`,
  )
  // Let the UIKit buttons finish their first frames (Interactables registered with IK).
  await waitUntil(
    () =>
      findInteractableByName("NextButton") !== undefined &&
      findInteractableByName("ReplayButton") !== undefined &&
      findInteractableByName("BackButton") !== undefined,
    5000,
    () => "Back/Next/Replay Interactables not found",
  )
  await nextFrame()
  log(
    `anchored: floorSource=${main.getFloorSource()} floorY=${main.getFloorY().toFixed(1)} ` +
      `kneelingEye=${fmt(main.getKneelingEyeWorld())} step=${main.getStep()} phase=${main.getPhase()}`,
  )
}

export async function waitForPhase(
  main: GhostRollMain,
  phase: string,
  timeoutMs: number,
  step?: number,
): Promise<void> {
  await waitUntil(
    () => main.getPhase() === phase && (step === undefined || main.getStep() === step),
    timeoutMs,
    () => `waiting for phase=${phase}${step !== undefined ? ` step=${step}` : ""}; now phase=${main.getPhase()} step=${main.getStep()}`,
  )
}

/** A scripted IK interactor that fails with a named timeout instead of hanging. */
export function makeInteractor(timeoutMs: number = DEFAULT_EVENT_TIMEOUT_MS): DefaultLeafInteractor {
  const interactor = new DefaultLeafInteractor()
  interactor.eventTimeoutMs = timeoutMs
  return interactor
}

export function requireInteractable(name: string, enabledOnly: boolean): Interactable {
  const it = findInteractableByName(name, undefined, enabledOnly)
  if (!it) {
    throw new Error(`Interactable "${name}" not found${enabledOnly ? " or not enabled" : ""}`)
  }
  return it
}

/** Pinch a control-bar button through the LEAF interactor (hover -> trigger start -> trigger end). */
export async function tap(interactor: DefaultLeafInteractor, name: string): Promise<void> {
  const it = requireInteractable(name, true)
  await interactor.trigger(it)
  await nextFrame()
  await nextFrame()
}

/** Partner-frame axes in world space (technique frame: +X partner's right, +Z toward the head). */
export function partnerAxes(): {right: vec3; feet: vec3; origin: vec3; inv: mat4} {
  const t = requireObject("PartnerFrame").getTransform()
  const rot = t.getWorldRotation()
  return {
    right: rot.multiplyVec3(new vec3(1, 0, 0)),
    feet: rot.multiplyVec3(new vec3(0, 0, -1)),
    origin: t.getWorldPosition(),
    inv: t.getInvertedWorldTransform(),
  }
}

export function toPartnerLocal(world: vec3): vec3 {
  return partnerAxes().inv.multiplyPoint(world)
}

/** Distance from p to segment ab and the segment parameter t of the closest point. */
export function segmentDistance(p: vec3, a: vec3, b: vec3): {d: number; t: number} {
  const ab = b.sub(a)
  const len2 = ab.dot(ab)
  let t = len2 > 1e-9 ? p.sub(a).dot(ab) / len2 : 0
  t = Math.max(0, Math.min(1, t))
  const closest = a.add(ab.uniformScale(t))
  return {d: p.sub(closest).length, t: t}
}

// ---------------------------------------------------------------------------
// World-fixed content snapshots (done criterion 5)
// ---------------------------------------------------------------------------

export type Snapshot = {[name: string]: {pos: vec3; scale: vec3}}

export function snapshot(names: string[]): Snapshot {
  const out: Snapshot = {}
  for (const n of names) {
    const t = requireObject(n).getTransform()
    out[n] = {pos: t.getWorldPosition(), scale: t.getWorldScale()}
  }
  return out
}

/** Largest position drift (cm) and largest |scale - 1| between two snapshots. */
export function compareSnapshots(a: Snapshot, b: Snapshot): {maxDrift: number; driftName: string; maxScaleErr: number; scaleName: string} {
  let maxDrift = 0
  let driftName = ""
  let maxScaleErr = 0
  let scaleName = ""
  for (const n of Object.keys(a)) {
    if (!b[n]) continue
    const d = a[n].pos.distance(b[n].pos)
    if (d > maxDrift) {
      maxDrift = d
      driftName = n
    }
    const s = b[n].scale
    const e = Math.max(Math.abs(s.x - 1), Math.abs(s.y - 1), Math.abs(s.z - 1))
    if (e > maxScaleErr) {
      maxScaleErr = e
      scaleName = n
    }
  }
  return {maxDrift, driftName, maxScaleErr, scaleName}
}

// ---------------------------------------------------------------------------
// Simulated head / camera override (walk-around and look-away checks)
// ---------------------------------------------------------------------------

/** World rotation that makes a camera (looking down its local -Z) face `dir`. */
export function cameraLookRotation(dir: vec3): quat {
  const d = dir.normalize()
  const a = quat.lookAt(d, vec3.up())
  const b = quat.lookAt(d.uniformScale(-1), vec3.up())
  const la = a.multiplyVec3(new vec3(0, 0, -1)).dot(d)
  const lb = b.multiplyVec3(new vec3(0, 0, -1)).dot(d)
  return la >= lb ? a : b
}

/**
 * Diagnostic: writes the camera once (+37 cm along Z), waits a few frames and reads it back.
 * reverted=true means the preview's DeviceTracking re-applies the simulated head pose every
 * frame, so a plain script write is only seen by code running later in the same frame.
 */
export async function probeTrackingOverwrite(camera: Camera): Promise<boolean> {
  const t = camera.getSceneObject().getTransform()
  const p0 = t.getWorldPosition()
  const test = p0.add(new vec3(0, 0, 37))
  t.setWorldPosition(test)
  for (let i = 0; i < 3; i++) await nextFrame()
  const p1 = t.getWorldPosition()
  t.setWorldPosition(p0)
  await nextFrame()
  const reverted = p1.distance(test) > 1
  log(`camera write probe: wrote ${fmt(test)}, read ${fmt(p1)} 3 frames later -> trackingOverwritesEachFrame=${reverted}`)
  return reverted
}

/**
 * Simulated head. Pauses the camera's DeviceTracking (so the preview's simulated head does not
 * overwrite the pose before the Lens scripts read it) and pins the camera to a pose every Update
 * and LateUpdate. restore() puts the original pose back and re-enables DeviceTracking.
 */
export class CameraOverride {
  private readonly t: Transform
  private readonly origPos: vec3
  private readonly origRot: quat
  private readonly tracking: Component | null
  private readonly trackingWasEnabled: boolean
  private pose: {pos: vec3; rot: quat} | null = null
  private unsubs: (() => void)[] = []
  private restored = false

  constructor(camera: Camera) {
    this.t = camera.getSceneObject().getTransform()
    this.origPos = this.t.getWorldPosition()
    this.origRot = this.t.getWorldRotation()
    const dt = camera.getSceneObject().getComponent("Component.DeviceTracking")
    this.tracking = dt && !isNull(dt) ? dt : null
    this.trackingWasEnabled = this.tracking ? this.tracking.enabled : false
    if (this.tracking) this.tracking.enabled = false
    const apply = () => {
      if (this.pose) {
        this.t.setWorldPosition(this.pose.pos)
        this.t.setWorldRotation(this.pose.rot)
      }
    }
    this.unsubs.push(UpdateDispatcher.getInstance().onUpdate.add(apply))
    this.unsubs.push(UpdateDispatcher.getInstance().onLateUpdate.add(apply))
  }

  get originalPosition(): vec3 {
    return this.origPos
  }

  get originalRotation(): quat {
    return this.origRot
  }

  set(pos: vec3, rot: quat): void {
    this.pose = {pos, rot}
    this.t.setWorldPosition(pos)
    this.t.setWorldRotation(rot)
  }

  lookAtFrom(pos: vec3, target: vec3): void {
    this.set(pos, cameraLookRotation(target.sub(pos)))
  }

  current(): {pos: vec3; rot: quat} {
    return {pos: this.t.getWorldPosition(), rot: this.t.getWorldRotation()}
  }

  restore(): void {
    if (this.restored) return
    this.restored = true
    for (const u of this.unsubs) u()
    this.unsubs = []
    this.pose = null
    this.t.setWorldPosition(this.origPos)
    this.t.setWorldRotation(this.origRot)
    if (this.tracking && !isNull(this.tracking)) this.tracking.enabled = this.trackingWasEnabled
    log(`camera restored to ${fmt(this.origPos)}; DeviceTracking enabled=${this.tracking ? this.tracking.enabled : "n/a"}`)
  }
}
