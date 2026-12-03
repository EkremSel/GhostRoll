/**
 * Extra (brief "When things show", not a numbered done criterion): if the user turns away from the
 * mat, a small arrow points back to it. Turns the simulated head away and back; restores the camera.
 */
import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {nextFrame, sleep} from "Leaf.lspkg/Utils/common/Utils"
import {LeafLifecycle} from "Leaf.lspkg/Utils/common/LeafLifecycle"
import {
  CameraOverride,
  cameraLookRotation,
  fmt,
  getMain,
  horiz,
  log,
  probeTrackingOverwrite,
  requireObject,
  waitAnchored,
} from "./GhostRollTestUtils"

@component
export class GhostRollArrowScenario extends Scenario {
  async run(): Promise<void> {
    const main = getMain()
    await waitAnchored(main)
    await probeTrackingOverwrite(main.camera)
    log(`ARROW at start (standing preview head, level look): arrowVisible=${main.isArrowVisible()}`)
    const ov = new CameraOverride(main.camera)
    const unsub = LeafLifecycle.getInstance().onCleanup.add(() => ov.restore())
    try {
      const p0 = ov.originalPosition
      const focus = main.getAnchorWorld("matFocus")

      ov.lookAtFrom(p0, focus)
      for (let i = 0; i < 20; i++) await nextFrame()
      await sleep(500)
      log(`ARROW facing the mat from ${fmt(p0)}: arrowVisible=${main.isArrowVisible()}`)
      expect(main.isArrowVisible(), "arrow hidden while the mat is in view").toBe(false)

      ov.set(p0, cameraLookRotation(horiz(p0.sub(focus))))
      for (let i = 0; i < 20; i++) await nextFrame()
      await sleep(800) // arrow fade-in
      const arrowObj = requireObject("OffscreenArrow")
      log(`ARROW turned away: arrowVisible=${main.isArrowVisible()} OffscreenArrow enabledInHierarchy=${arrowObj.isEnabledInHierarchy}`)
      expect(main.isArrowVisible(), "arrow shown after turning away from the mat").toBe(true)
      expect(arrowObj.isEnabledInHierarchy, "OffscreenArrow object shown").toBe(true)

      ov.lookAtFrom(p0, focus)
      for (let i = 0; i < 20; i++) await nextFrame()
      await sleep(800) // arrow fade-out
      log(`ARROW facing the mat again: arrowVisible=${main.isArrowVisible()}`)
      expect(main.isArrowVisible(), "arrow hidden again once the mat is back in view").toBe(false)
    } finally {
      ov.restore()
      unsub()
    }
  }
}
