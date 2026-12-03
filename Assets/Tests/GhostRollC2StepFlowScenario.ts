/**
 * Done criterion 2 - Next plays the ghost through each step and the card counts up through all 5;
 * Back returns to the previous step; Back is greyed out on step 1; on step 5 Next reads "Restart"
 * and returns to step 1. Every press goes through the real UIKit buttons via the LEAF interactor.
 */
import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {isEnabled} from "Leaf.lspkg/Interactors/InteractableUtils"
import {nextFrame, sleep} from "Leaf.lspkg/Utils/common/Utils"
import {GhostRollMain} from "../Scripts/GhostRollMain"
import {
  fmt,
  getMain,
  log,
  makeInteractor,
  requireInteractable,
  STEP_COUNT,
  tap,
  waitAnchored,
  waitForPhase,
} from "./GhostRollTestUtils"

const TRACKED_JOINTS = ["pelvis", "rightHand", "leftHand", "rightKnee", "leftKnee", "chest"]

/** Watches one step's playing phase: ghost opacity and joint motion. */
async function checkGhostPlays(main: GhostRollMain, step: number): Promise<void> {
  await waitForPhase(main, "playing", 8000, step)
  const t0 = getTime()
  const start: {[j: string]: vec3} = {}
  for (const j of TRACKED_JOINTS) start[j] = main.getGhostJointWorld(j)
  let minOpacity = 1
  const samples: {t: number; pos: {[j: string]: vec3}}[] = []
  while (main.getPhase() === "playing" && main.getStep() === step) {
    minOpacity = Math.min(minOpacity, main.getGhostOpacity())
    const pos: {[j: string]: vec3} = {}
    for (const j of TRACKED_JOINTS) pos[j] = main.getGhostJointWorld(j)
    samples.push({t: getTime() - t0, pos})
    await nextFrame()
  }
  const playSec = getTime() - t0
  // End pose: fading/drilling hold the step's final keyframe.
  const end: {[j: string]: vec3} = {}
  for (const j of TRACKED_JOINTS) end[j] = main.getGhostJointWorld(j)
  let moverJ = TRACKED_JOINTS[0]
  let moverD = 0
  for (const j of TRACKED_JOINTS) {
    const d = end[j].distance(start[j])
    if (d > moverD) {
      moverD = d
      moverJ = j
    }
  }
  // Mid-play displacement of the biggest mover: proves continuous motion, not a pop.
  let midFrac = -1
  if (samples.length > 0) {
    let best = samples[0]
    for (const s of samples) if (Math.abs(s.t - playSec / 2) < Math.abs(best.t - playSec / 2)) best = s
    midFrac = moverD > 1e-6 ? best.pos[moverJ].distance(start[moverJ]) / moverD : -1
  }
  log(
    `C2 step ${step}: playing ${playSec.toFixed(2)}s samples=${samples.length} minOpacity=${minOpacity.toFixed(2)} ` +
      `biggest mover=${moverJ} ${moverD.toFixed(1)}cm midFrac=${midFrac.toFixed(2)} phaseAfter=${main.getPhase()}`,
  )
  expect(samples.length, `step ${step}: observed the playing phase`).toBeGreaterThan(3)
  expect(minOpacity, `step ${step}: ghost visible while playing (opacity)`).toBeGreaterThan(0.3)
  expect(moverD, `step ${step}: ghost joint ${moverJ} moved during the step (cm)`).toBeGreaterThan(10)
  expect(midFrac, `step ${step}: ${moverJ} part-way through its move at mid-play (fraction)`).toBeWithinRange(0.05, 0.95)
}

function expectStep(main: GhostRollMain, n: number, why: string): void {
  const title = main.getCardTitle()
  log(`C2 ${why}: step=${main.getStep()} title="${title}" back=${main.isBackEnabled()} next="${main.getNextLabel()}" phase=${main.getPhase()}`)
  expect(main.getStep(), `${why}: getStep()`).toBe(n)
  expect(title.indexOf(`Step ${n}/${STEP_COUNT}`) === 0, `${why}: title starts with "Step ${n}/${STEP_COUNT}" (got "${title}")`).toBe(true)
}

@component
export class GhostRollC2StepFlowScenario extends Scenario {
  async run(): Promise<void> {
    const main = getMain()
    await waitAnchored(main)
    const ui = makeInteractor()

    // Step 1 at start: Back greyed out, ghost plays step 1.
    expectStep(main, 1, "start")
    expect(main.getNextLabel(), "step 1: Next label").toBe("Next")
    await checkGhostPlays(main, 1)

    // Back on step 1: greyed out (UIKit inactive, Interactable disabled) and does nothing.
    const backButton = main.controlBar.getBackButton()
    const backIt = requireInteractable("BackButton", false)
    log(`C2 step 1 Back: isBackEnabled=${main.isBackEnabled()} uikitInactive=${backButton ? backButton.inactive : "null"} interactableEnabled=${isEnabled(backIt)}`)
    expect(main.isBackEnabled(), "step 1: isBackEnabled()").toBe(false)
    expect(backButton !== null && backButton.inactive, "step 1: Back button greyed out (UIKit inactive)").toBe(true)
    const probe = makeInteractor(3000)
    let backError = ""
    try {
      await probe.trigger(backIt)
    } catch (e) {
      backError = `${e}`
    }
    await sleep(300)
    log(`C2 step 1 Back press result: ${backError === "" ? "trigger completed" : `trigger rejected (${backError})`}; step now ${main.getStep()}`)
    expect(main.getStep(), "step 1: pressing Back leaves the step at 1").toBe(1)

    // Next through steps 2..5: the card counts up and the ghost plays each step.
    for (let n = 2; n <= STEP_COUNT; n++) {
      await tap(ui, "NextButton")
      expectStep(main, n, `after Next to ${n}`)
      expect(main.isBackEnabled(), `step ${n}: Back enabled`).toBe(true)
      await checkGhostPlays(main, n)
      if (n === 2) {
        await waitForPhase(main, "drilling", 5000, 2)
        const knee = main.getGhostJointWorld("rightKnee")
        const kneeLine = main.getAnchorWorld("kneeLine")
        const d = knee.distance(kneeLine)
        log(`C2 step 2 end: ghost rightKnee=${fmt(knee)} kneeLine=${fmt(kneeLine)} dist=${d.toFixed(2)}cm`)
        expect(d, "end of step 2: ghost right knee on the knee-line anchor (cm)").toBeLessThan(8)
      }
    }

    // Step 5: Next reads Restart and goes back to step 1.
    expect(main.getNextLabel(), "step 5: Next label").toBe("Restart")
    await tap(ui, "NextButton")
    expectStep(main, 1, "after Restart")
    expect(main.getNextLabel(), "after Restart: Next label").toBe("Next")
    expect(main.isBackEnabled(), "after Restart: Back greyed out again").toBe(false)

    // From step 3, Back goes to step 2.
    await tap(ui, "NextButton")
    await tap(ui, "NextButton")
    expectStep(main, 3, "after Next x2")
    await tap(ui, "BackButton")
    expectStep(main, 2, "after Back from 3")
    expect(main.getVisibleMarkerIds().join(","), "after Back: step 2 markers").toBe("kneeLine")
  }
}
