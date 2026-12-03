/**
 * Done criterion 5 - at the end of each step the ghost fades and the markers stay; walking around,
 * the partner, ghost and markers stay fixed on the mat at real size.
 *
 * For each step 1..5 (Next pressed through the real button from step 2 on):
 *  - the fade is gradual (intermediate opacities observed while fading, never rising);
 *  - at drilling: ghost opacity <= 0.01, highlights off, ghost mesh not rendered, the step's
 *    markers still shown, the card expanded again (CardBody shown, dot hidden), chime count +1;
 *  - over 2 s: PartnerDummy, GhostFigure, PartnerFrame, CardStation and the shown Marker_* rings
 *    move < 0.5 cm and keep world scale 1.
 * Walk-around (simulated head): the camera is pinned to 6 poses (50 cm sideways, orbits around the
 * mat, the far side, kneeling) while the same content must not move. The camera pose is restored.
 */
import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {nextFrame, sleep} from "Leaf.lspkg/Utils/common/Utils"
import {LeafLifecycle} from "Leaf.lspkg/Utils/common/LeafLifecycle"
import {GhostRollMain} from "../Scripts/GhostRollMain"
import {
  CameraOverride,
  compareSnapshots,
  EXPECTED_MARKERS,
  fmt,
  getMain,
  horiz,
  horizDist,
  log,
  makeInteractor,
  probeTrackingOverwrite,
  requireObject,
  snapshot,
  STEP_COUNT,
  tap,
  waitAnchored,
  waitForPhase,
} from "./GhostRollTestUtils"

const FIXED_CONTENT = ["PartnerFrame", "PartnerDummy", "GhostFigure", "CardStation"]

function contentNames(step: number): string[] {
  return FIXED_CONTENT.concat(EXPECTED_MARKERS[step].map((id) => `Marker_${id}`))
}

async function holdStill(names: string[], ms: number, label: string): Promise<void> {
  const base = snapshot(names)
  const t0 = getTime()
  let worstDrift = 0
  let worstName = ""
  let worstScale = 0
  let worstScaleName = ""
  let frames = 0
  while ((getTime() - t0) * 1000 < ms) {
    await nextFrame()
    frames++
    const c = compareSnapshots(base, snapshot(names))
    if (c.maxDrift > worstDrift) {
      worstDrift = c.maxDrift
      worstName = c.driftName
    }
    if (c.maxScaleErr > worstScale) {
      worstScale = c.maxScaleErr
      worstScaleName = c.scaleName
    }
  }
  log(`C5 ${label}: ${frames} frames over ${ms}ms maxDrift=${worstDrift.toFixed(3)}cm (${worstName || "-"}) maxScaleErr=${worstScale.toFixed(4)} (${worstScaleName || "-"})`)
  expect(worstDrift, `${label}: content world position drift (cm, worst ${worstName})`).toBeLessThan(0.5)
  expect(worstScale, `${label}: content world scale stays 1 (worst ${worstScaleName})`).toBeLessThan(0.001)
}

async function checkStepEnd(main: GhostRollMain, step: number, chimeBefore: number): Promise<void> {
  await waitForPhase(main, "fading", 10000, step)
  const target = main.ghost.getTargetOpacity()
  const first = main.getGhostOpacity()
  let prev = first
  let mids = 0
  let rises = 0
  let frames = 0
  while (main.getPhase() === "fading" && main.getStep() === step) {
    const o = main.getGhostOpacity()
    if (o > 0.01 && o < target * 0.95) mids++
    if (o > prev + 1e-3) rises++
    prev = o
    frames++
    await nextFrame()
  }
  log(`C5 step ${step} fade: target=${target.toFixed(2)} first=${first.toFixed(2)} frames=${frames} intermediate=${mids} rises=${rises} phaseAfter=${main.getPhase()}`)
  expect(main.getPhase(), `step ${step}: fade ends in drilling`).toBe("drilling")
  expect(mids, `step ${step}: ghost fades gradually (frames with partial opacity)`).toBeGreaterThan(0)
  expect(rises, `step ${step}: ghost opacity never rises while fading`).toBe(0)

  await sleep(600) // card expand tween settles
  const ghostRmv = requireObject("GhostFigure").getComponent("Component.RenderMeshVisual") as RenderMeshVisual
  const shown = main.getVisibleMarkerIds()
  const chimes = main.getChimeCount() - chimeBefore
  log(
    `C5 step ${step} drilling: opacity=${main.getGhostOpacity().toFixed(3)} highlight=${main.getGhostHighlightOpacity().toFixed(3)} ` +
      `ghostMeshEnabled=${ghostRmv ? ghostRmv.enabled : "none"} markers=[${shown.join(",")}] cardExpanded=${main.isCardExpanded()} ` +
      `cardBody=${requireObject("CardBody").isEnabledInHierarchy} dot=${requireObject("StepCardDot").enabled} chimeDelta=${chimes}`,
  )
  expect(main.getGhostOpacity(), `step ${step}: ghost faded out (opacity)`).toBeLessThan(0.01 + 1e-9)
  expect(main.getGhostHighlightOpacity(), `step ${step}: ghost contact highlights faded out`).toBeLessThan(0.01 + 1e-9)
  expect(ghostRmv !== null && ghostRmv.enabled, `step ${step}: ghost mesh not rendered after the fade`).toBe(false)
  expect(shown.join(","), `step ${step}: markers stay after the fade`).toBe(EXPECTED_MARKERS[step].join(","))
  for (const id of EXPECTED_MARKERS[step]) {
    expect(requireObject(`Marker_${id}`).isEnabledInHierarchy, `step ${step}: Marker_${id} still shown`).toBe(true)
  }
  expect(main.isCardExpanded(), `step ${step}: card expanded for drilling`).toBe(true)
  expect(requireObject("CardBody").isEnabledInHierarchy, `step ${step}: card body visible`).toBe(true)
  expect(requireObject("StepCardDot").enabled, `step ${step}: collapsed dot hidden`).toBe(false)
  expect(chimes, `step ${step}: one chime at the end of the step`).toBe(1)
}

@component
export class GhostRollC5FadeFixedScenario extends Scenario {
  async run(): Promise<void> {
    const main = getMain()
    await waitAnchored(main)
    const ui = makeInteractor()

    for (let step = 1; step <= STEP_COUNT; step++) {
      let chimeBefore: number
      if (step === 1) {
        main.goToStep(1) // restart step 1 so its whole fade is observed
        await nextFrame()
        chimeBefore = main.getChimeCount()
      } else {
        chimeBefore = main.getChimeCount()
        await tap(ui, "NextButton")
      }
      expect(main.getStep(), `on step ${step}`).toBe(step)
      await checkStepEnd(main, step, chimeBefore)
      await holdStill(contentNames(step), 2000, `step ${step} drilling, 2 s still`)
    }

    // --- Walk-around: move the simulated head; the content must not follow ---
    const names = contentNames(STEP_COUNT)
    const base = snapshot(names)
    const startPose = main.getStartCameraPose()
    await probeTrackingOverwrite(main.camera)
    const ov = new CameraOverride(main.camera)
    const unsub = LeafLifecycle.getInstance().onCleanup.add(() => ov.restore())
    try {
      const focus = main.getAnchorWorld("matFocus")
      const p0 = ov.originalPosition
      const r = horizDist(p0, focus)
      const b0 = Math.atan2(p0.x - focus.x, p0.z - focus.z)
      const camRight = horiz(ov.originalRotation.multiplyVec3(new vec3(1, 0, 0))).normalize()
      const orbit = (deg: number): vec3 => {
        const b = b0 + (deg * Math.PI) / 180
        return new vec3(focus.x + Math.sin(b) * r, p0.y, focus.z + Math.cos(b) * r)
      }
      const poses: {name: string; pos: vec3}[] = [
        {name: "50 cm sideways", pos: p0.add(camRight.uniformScale(50))},
        {name: "orbit +60 deg", pos: orbit(60)},
        {name: "orbit +120 deg", pos: orbit(120)},
        {name: "far side (180 deg)", pos: orbit(180)},
        {name: "orbit -90 deg", pos: orbit(-90)},
        {name: "kneel at start (Q)", pos: new vec3(p0.x, main.getKneelingEyeWorld().y, p0.z)},
      ]
      log(`C5 walk-around: start cam=${fmt(p0)} focus=${fmt(focus)} radius=${r.toFixed(1)}`)
      let applied = 0
      for (const pose of poses) {
        ov.lookAtFrom(pose.pos, focus)
        for (let i = 0; i < 15; i++) await nextFrame()
        const cur = ov.current()
        const onPose = cur.pos.distance(pose.pos) < 1
        const travelled = cur.pos.distance(p0)
        if (onPose && travelled > 40) applied++
        const c = compareSnapshots(base, snapshot(names))
        log(
          `C5 walk-around "${pose.name}": cam=${fmt(cur.pos)} onPose=${onPose} travelled=${travelled.toFixed(1)}cm ` +
            `contentDrift=${c.maxDrift.toFixed(3)}cm (${c.driftName || "-"}) scaleErr=${c.maxScaleErr.toFixed(4)} anchored=${main.isAnchored()} ` +
            `lensArrowVisible=${main.isArrowVisible()} (false = the Lens saw the head looking at the mat)`,
        )
        expect(c.maxDrift, `walk-around "${pose.name}": content stays fixed (cm, worst ${c.driftName})`).toBeLessThan(0.5)
        expect(c.maxScaleErr, `walk-around "${pose.name}": content keeps world scale 1`).toBeLessThan(0.001)
      }
      const sp = main.getStartCameraPose()
      expect(
        startPose !== null && sp !== null && sp.position.distance(startPose.position) < 0.01,
        "content not re-anchored while walking (start pose unchanged)",
      ).toBe(true)
      log(`C5 walk-around: camera override held on ${applied}/${poses.length} poses`)
      expect(applied, "simulated head actually moved to the walk-around poses").toBe(poses.length)
    } finally {
      ov.restore()
      unsub()
    }
  }
}
