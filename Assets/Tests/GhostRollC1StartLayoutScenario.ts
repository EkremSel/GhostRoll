/**
 * Done criterion 1 - start layout, judged from the kneeling eye.
 *
 * The preview camera starts standing, so the brief's "from kneeling height (eyes about 75 cm
 * above the mat)" is evaluated from getKneelingEyeWorld() = (startCam.x, floorY + 75, startCam.z),
 * the design eye the layout is built from. Live-camera values are logged for reference only.
 */
import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {findInteractableByName} from "Leaf.lspkg/Interactors/InteractableUtils"
import {
  angleDeg,
  fmt,
  getMain,
  horiz,
  horizDist,
  log,
  partnerAxes,
  requireObject,
  toPartnerLocal,
  waitAnchored,
  worldPos,
} from "./GhostRollTestUtils"

@component
export class GhostRollC1StartLayoutScenario extends Scenario {
  async run(): Promise<void> {
    const main = getMain()
    await waitAnchored(main)

    // --- Anchored once on the real floor; the design eye sits above the start position ---
    const floorY = main.getFloorY()
    const eye = main.getKneelingEyeWorld()
    const start = main.getStartCameraPose()
    log(`C1 floorSource=${main.getFloorSource()} floorY=${floorY.toFixed(1)} eye=${fmt(eye)} startCam=${start ? fmt(start.position) : "null"}`)
    expect(isFinite(floorY), "floorY is a number after anchoring").toBe(true)
    expect(start !== null, "start camera pose recorded").toBe(true)
    expect(horizDist(eye, start!.position), "kneeling eye is directly above the start position (cm)").toBeLessThan(1)

    // Mat 75 +-2 cm below the kneeling eye: both the floor the root sits on and the partner's mat plane.
    const rootY = worldPos("GhostRollRoot").y
    const partnerY = worldPos("PartnerFrame").y
    log(`C1 eye-floor=${(eye.y - floorY).toFixed(2)} eye-root=${(eye.y - rootY).toFixed(2)} eye-partnerMat=${(eye.y - partnerY).toFixed(2)}`)
    expect(eye.y - floorY, "mat (floorY) below kneeling eye, cm").toBeWithinRange(73, 77)
    expect(eye.y - partnerY, "partner's mat plane below kneeling eye, cm").toBeWithinRange(73, 77)
    expect(Math.abs(rootY - floorY), "content root sits on the found floor, cm").toBeLessThan(0.5)

    // --- Partner lies on its back on the mat, adult length ---
    const ax = partnerAxes()
    const dummy = main.dummy
    const headL = toPartnerLocal(dummy.getJointWorld("head")!)
    const toeL = toPartnerLocal(dummy.getJointWorld("leftToe")!)
    const toeR = toPartnerLocal(dummy.getJointWorld("rightToe")!)
    const pelvisL = toPartnerLocal(dummy.getJointWorld("pelvis")!)
    // head sphere r=10 and toe cap r=3.5 (rig radii) extend the joint span to the body's length
    const bodyLen = headL.z + 10 - (Math.min(toeL.z, toeR.z) - 3.5)
    log(`C1 dummy head=${fmt(headL)} pelvis=${fmt(pelvisL)} toes=${fmt(toeL)}/${fmt(toeR)} length=${bodyLen.toFixed(1)}`)
    expect(headL.y, "dummy head height above mat (lying, not standing), cm").toBeWithinRange(0, 25)
    expect(pelvisL.y, "dummy pelvis height above mat, cm").toBeWithinRange(0, 25)
    expect(bodyLen, "dummy head-to-toe length (brief: about 175 cm), cm").toBeWithinRange(160, 190)

    // --- Hips about 1.5 m away, seen from the partner's right near the feet at ~45 deg, looking slightly down ---
    const hips = main.getAnchorWorld("hipsCenter")
    const dist3 = hips.distance(eye)
    const toEye = horiz(eye.sub(hips))
    const angRight = angleDeg(toEye, horiz(ax.right))
    const angFeet = angleDeg(toEye, horiz(ax.feet))
    const v = hips.sub(eye)
    const elevDeg = (Math.atan2(v.y, horiz(v).length) * 180) / Math.PI
    log(
      `C1 hips=${fmt(hips)} dist3D=${dist3.toFixed(1)} angFromPartnerRight=${angRight.toFixed(1)} ` +
        `angFromFeetAxis=${angFeet.toFixed(1)} hipsElevationFromEye=${elevDeg.toFixed(1)} ` +
        `partnerRight=${fmt(ax.right)} feetAxis=${fmt(ax.feet)}`,
    )
    expect(dist3, "hips 150+-15 cm from the kneeling eye (3D)").toBeWithinRange(135, 165)
    expect(angRight, "hips->eye 45+-10 deg from the partner's right axis").toBeWithinRange(35, 55)
    expect(angFeet, "hips->eye 45+-10 deg from the partner's feet axis").toBeWithinRange(35, 55)
    expect(elevDeg, "hips seen slightly below eye level (deg)").toBeWithinRange(-35, -15)

    // --- Card stand beside the outside of the partner's LEFT knee ---
    const stand = worldPos("CardStand")
    const leftKnee = main.getAnchorWorld("leftKnee")
    const lateral = horiz(stand.sub(leftKnee)).dot(horiz(ax.right).normalize())
    const kneeDist = horizDist(stand, leftKnee)
    log(`C1 cardStand=${fmt(stand)} leftKnee=${fmt(leftKnee)} lateral(along partner right)=${lateral.toFixed(1)} horizDist=${kneeDist.toFixed(1)}`)
    expect(lateral, "card stand on the partner's left, outside the left knee (cm along partner right)").toBeLessThan(-15 + 1e-6)
    expect(kneeDist, "card stand within 40 cm (horizontal) of the left knee").toBeWithinRange(0, 40)
    expect(Math.abs(stand.y - floorY), "card stand stands on the mat, cm").toBeLessThan(1)

    // Step card about 40 cm above the mat; buttons on the same stand, directly under it.
    const card = worldPos("StepCardRoot")
    const bar = worldPos("ControlBarRoot")
    log(`C1 cardHeight=${(card.y - floorY).toFixed(1)} barHeight=${(bar.y - floorY).toFixed(1)} bar-card horiz=${horizDist(bar, card).toFixed(2)}`)
    expect(card.y - floorY, "step card 40+-5 cm above the mat").toBeWithinRange(35, 45)
    expect(bar.y, "control bar lower than the card").toBeLessThan(card.y)
    expect(horizDist(bar, card), "control bar within 6 cm (horizontal) of the card").toBeWithinRange(0, 6)

    for (const name of ["BackButton", "NextButton", "ReplayButton"]) {
      const it = findInteractableByName(name)
      expect(it !== undefined, `${name} Interactable exists`).toBe(true)
      expect(it!.colliders.length, `${name} has a collider to pinch`).toBeGreaterThan(0)
      const d = it!.getSceneObject().getTransform().getWorldPosition().distance(bar)
      expect(d, `${name} sits on the control bar (cm from ControlBarRoot)`).toBeLessThan(25)
      expect(requireObject(name).isEnabledInHierarchy, `${name} visible`).toBe(true)
    }

    // "Step 1/5" card at start.
    const title = main.getCardTitle()
    log(`C1 title="${title}" step=${main.getStep()} phase=${main.getPhase()}`)
    expect(main.getStep(), "starts on step 1").toBe(1)
    expect(title.indexOf("Step 1/5") === 0, `card title starts with "Step 1/5" (got "${title}")`).toBe(true)

    // Reference only: the live (standing) preview camera and the card's angle from the view centre.
    const cam = main.camera.getSceneObject().getTransform().getWorldPosition()
    const focus = main.getAnchorWorld("matFocus")
    const cardOff = angleDeg(horiz(card.sub(eye)), horiz(focus.sub(eye)))
    log(
      `C1 INFO liveCam=${fmt(cam)} liveCam->hips=${cam.distance(hips).toFixed(1)}cm ` +
        `card horizontal offset from matFocus seen from the kneeling eye=${cardOff.toFixed(1)}deg`,
    )
  }
}
