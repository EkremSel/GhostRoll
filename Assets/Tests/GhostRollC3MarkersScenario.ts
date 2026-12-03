/**
 * Done criterion 3 - each step shows its markers on the right spots, and only for that step.
 *
 * Per step (entered with the public goToStep so marker checks are isolated from button input):
 *  - getVisibleMarkerIds() equals the brief's set exactly, at intro, mid-playing and drilling;
 *  - each expected Marker_<id> is enabled in the hierarchy and within 2 cm of getAnchorWorld(id)
 *    (rings sit 0.5 cm off the surface along the anchor normal);
 *  - every other Marker_* is disabled;
 *  - "right spot": the ring is on the named body part of the partner, checked in the partner
 *    frame (+X partner's right, +Z toward the head) against the dummy's own joints. Tolerances
 *    are the rig's limb radii (GhostRollTechnique RIG_BONES) plus a few cm.
 */
import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {nextFrame} from "Leaf.lspkg/Utils/common/Utils"
import {GhostRollMain} from "../Scripts/GhostRollMain"
import {
  ALL_MARKER_IDS,
  EXPECTED_MARKERS,
  fmt,
  getMain,
  log,
  requireObject,
  segmentDistance,
  STEP_COUNT,
  toPartnerLocal,
  waitAnchored,
  waitForPhase,
} from "./GhostRollTestUtils"

function checkMarkers(main: GhostRollMain, step: number, when: string): void {
  const want = EXPECTED_MARKERS[step]
  const got = main.getVisibleMarkerIds()
  log(`C3 step ${step} ${when}: visible=[${got.join(",")}] expected=[${want.join(",")}] phase=${main.getPhase()}`)
  expect(got.join(","), `step ${step} ${when}: getVisibleMarkerIds()`).toBe(want.join(","))
  for (const id of ALL_MARKER_IDS) {
    const so = requireObject(`Marker_${id}`)
    if (want.indexOf(id) >= 0) {
      expect(so.isEnabledInHierarchy, `step ${step} ${when}: Marker_${id} shown`).toBe(true)
      const p = so.getTransform().getWorldPosition()
      const a = main.getAnchorWorld(id)
      const d = p.distance(a)
      expect(d, `step ${step} ${when}: Marker_${id} within 2 cm of its anchor (cm)`).toBeLessThan(2)
    } else {
      expect(so.enabled, `step ${step} ${when}: Marker_${id} hidden`).toBe(false)
    }
  }
}

/** Is the ring on the body part the brief names? (partner-local cm) */
function checkRightSpot(main: GhostRollMain, id: string): void {
  const m = toPartnerLocal(requireObject(`Marker_${id}`).getTransform().getWorldPosition())
  const j = (name: string): vec3 => toPartnerLocal(main.dummy.getJointWorld(name)!)
  switch (id) {
    case "collar": {
      // Collar: on the upper chest by the neck, near the midline (torso radius 12-13 cm).
      const d = m.distance(j("neck"))
      log(`C3 spot collar local=${fmt(m)} distToNeck=${d.toFixed(1)}`)
      expect(d, "collar ring near the partner's neck/collar (cm)").toBeLessThan(20)
      expect(Math.abs(m.x), "collar ring near the partner's midline (cm)").toBeLessThan(12)
      expect(m.z, "collar ring between chest and head along the body (cm)").toBeWithinRange(j("chest").z, j("head").z)
      break
    }
    case "rightKneeGrip": {
      // Pants grip at the partner's RIGHT knee (knee radius 7 cm).
      const d = m.distance(j("rightKnee"))
      log(`C3 spot rightKneeGrip local=${fmt(m)} distToRightKnee=${d.toFixed(1)}`)
      expect(d, "knee-grip ring on the partner's right knee (cm)").toBeLessThan(10)
      expect(m.x, "knee-grip ring on the partner's right side (x)").toBeGreaterThan(0)
      break
    }
    case "kneeLine": {
      // On the partner's right thigh, at the knee end (thigh radius 8 -> 7 cm).
      const s = segmentDistance(m, j("rightHip"), j("rightKnee"))
      log(`C3 spot kneeLine local=${fmt(m)} distToRightThighAxis=${s.d.toFixed(1)} t=${s.t.toFixed(2)}`)
      expect(s.d, "knee-line ring on the partner's right thigh (cm from thigh axis)").toBeLessThan(10)
      expect(s.t, "knee-line ring on the knee half of the thigh (0 hip .. 1 knee)").toBeWithinRange(0.5, 1)
      expect(m.x, "knee-line ring on the partner's right side (x)").toBeGreaterThan(0)
      break
    }
    case "matLanding": {
      // On the mat, outside the partner's right hip (hip x 9 + radius 8 = 17 cm).
      log(`C3 spot matLanding local=${fmt(m)}`)
      expect(Math.abs(m.y), "mat-landing ring on the mat (cm above mat)").toBeLessThan(1)
      expect(m.x, "mat-landing ring outside the partner's right hip (x, cm)").toBeGreaterThan(17)
      expect(Math.abs(m.z - j("pelvis").z), "mat-landing ring beside the hips along the body (cm)").toBeLessThan(30)
      break
    }
    case "farArmUnderhook": {
      // Partner's far (LEFT) upper arm (radius 5 cm).
      const s = segmentDistance(m, j("leftShoulder"), j("leftElbow"))
      log(`C3 spot farArmUnderhook local=${fmt(m)} distToLeftUpperArm=${s.d.toFixed(1)} t=${s.t.toFixed(2)}`)
      expect(m.x, "underhook ring on the partner's left (far) side (x)").toBeLessThan(0)
      expect(s.d, "underhook ring on the partner's left upper arm (cm from arm axis)").toBeLessThan(8)
      break
    }
    case "sideControl": {
      // On the mat at the partner's right side, alongside the torso (torso radius 12-13 cm).
      log(`C3 spot sideControl local=${fmt(m)}`)
      expect(Math.abs(m.y), "side-control ring on the mat (cm above mat)").toBeLessThan(1)
      expect(m.x, "side-control ring on the partner's right side, outside the torso (x, cm)").toBeGreaterThan(15)
      expect(m.z, "side-control ring alongside the torso between hips and shoulders (z, cm)").toBeWithinRange(j("pelvis").z - 10, j("rightShoulder").z)
      break
    }
  }
}

@component
export class GhostRollC3MarkersScenario extends Scenario {
  async run(): Promise<void> {
    const main = getMain()
    await waitAnchored(main)

    for (let step = 1; step <= STEP_COUNT; step++) {
      main.goToStep(step)
      await nextFrame()
      checkMarkers(main, step, "intro")
      for (const id of EXPECTED_MARKERS[step]) checkRightSpot(main, id)
      await waitForPhase(main, "playing", 8000, step)
      await nextFrame()
      checkMarkers(main, step, "playing")
      await waitForPhase(main, "drilling", 15000, step)
      checkMarkers(main, step, "drilling")
    }
  }
}
