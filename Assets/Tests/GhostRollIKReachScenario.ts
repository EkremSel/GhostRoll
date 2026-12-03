/**
 * IK reach - a real inverse-kinematics user (Bitmoji avatar, head + arm) pinches Next, Back and
 * Replay. From the start spot the buttons are ~1.6-1.9 m away, so the IK hand is expected to use
 * the far-field ray (the brief: "pinched at a distance"). Any IK reach diagnostic error
 * (out of FOV, unreachable, convergence timeout) fails the scenario. The head pose is restored.
 */
import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {sleep} from "Leaf.lspkg/Utils/common/Utils"
import {LeafLifecycle} from "Leaf.lspkg/Utils/common/LeafLifecycle"
import {DiagnosticRecorder} from "Leaf.lspkg/Diagnostic/DiagnosticRecorder"
import {createIKInteractor} from "Leaf.lspkg/Interactors/interactor/ik/visualizer/BitmojiAvatar"
import {getMain, log, requireInteractable, waitAnchored} from "./GhostRollTestUtils"

@component
export class GhostRollIKReachScenario extends Scenario {
  async run(): Promise<void> {
    const main = getMain()
    await waitAnchored(main)
    const camT = main.camera.getSceneObject().getTransform()
    const pos0 = camT.getWorldPosition()
    const rot0 = camT.getWorldRotation()

    const ik = createIKInteractor()
    // Registered after the IK interactor, so it runs after the head controller is torn down.
    LeafLifecycle.getInstance().onCleanup.add(() => {
      camT.setWorldPosition(pos0)
      camT.setWorldRotation(rot0)
      log("IK camera/head pose restored")
    })
    await ik.ready
    const recorder = DiagnosticRecorder.getInstance()

    const presses: {name: string; check: () => void}[] = [
      {
        name: "NextButton",
        check: () => expect(main.getStep(), "IK Next: step 1 -> 2").toBe(2),
      },
      {
        name: "BackButton",
        check: () => expect(main.getStep(), "IK Back: step 2 -> 1").toBe(1),
      },
      {
        name: "ReplayButton",
        check: () => {
          expect(main.getStep(), "IK Replay keeps step 1").toBe(1)
          expect(main.getSpeed(), "IK Replay: half speed").toBeCloseTo(0.5, 3)
        },
      },
    ]

    expect(main.getStep(), "IK scenario starts on step 1").toBe(1)
    for (const p of presses) {
      const it = requireInteractable(p.name, true)
      const target = it.getSceneObject().getTransform().getWorldPosition()
      const headDist = target.distance(camT.getWorldPosition())
      const indirect = ik.right.isIndirect(it)
      const before = recorder.getAll().length
      const t0 = getTime()
      await ik.trigger(it)
      await sleep(300)
      const entries = recorder.getAll().slice(before)
      for (const e of entries) {
        log(`IK diagnostic [${e.diagnostic.severity}] ${e.diagnostic.category}: ${e.diagnostic.message}`)
      }
      log(
        `IK ${p.name}: headDist=${headDist.toFixed(1)}cm route=${indirect ? "far-field ray (indirect)" : "direct poke"} ` +
          `took=${(getTime() - t0).toFixed(2)}s diagnostics=${entries.length} step=${main.getStep()} speed=${main.getSpeed()}`,
      )
      expect(recorder.hasErrors(), `IK ${p.name}: reach diagnostics (fallback would hide a failed IK reach)`).toBe(false)
      p.check()
    }
  }
}
