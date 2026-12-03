/**
 * Done criterion 4 - Replay plays the current step again at half speed.
 *
 * Measures step 1's playing phase at 1x as a baseline, then (in drilling) pinches ReplayButton:
 * the step is unchanged, getSpeed() is 0.5, the ghost restarts from the step's start pose and is
 * visible, and the measured playing phase lasts 6.0 s +-15% (about 2x the baseline).
 * Next afterwards resets the speed to 1.0.
 */
import {Scenario} from "Leaf.lspkg/Scenarios/scenario/Scenario"
import {expect} from "Leaf.lspkg/Utils/common/Expect"
import {nextFrame, waitUntil} from "Leaf.lspkg/Utils/common/Utils"
import {GhostRollMain} from "../Scripts/GhostRollMain"
import {fmt, getMain, log, makeInteractor, STEP_COUNT, tap, waitAnchored, waitForPhase} from "./GhostRollTestUtils"

/** Times one playing phase of `step` (frame resolution) and the lowest ghost opacity in it. */
async function measurePlaying(main: GhostRollMain, step: number): Promise<{sec: number; minOpacity: number; moved: number}> {
  await waitForPhase(main, "playing", 10000, step)
  const t0 = getTime()
  const knee0 = main.getGhostJointWorld("rightHand")
  let minOpacity = 1
  while (main.getPhase() === "playing" && main.getStep() === step) {
    minOpacity = Math.min(minOpacity, main.getGhostOpacity())
    await nextFrame()
  }
  const sec = getTime() - t0
  const moved = main.getGhostJointWorld("rightHand").distance(knee0)
  return {sec, minOpacity, moved}
}

@component
export class GhostRollC4ReplayScenario extends Scenario {
  async run(): Promise<void> {
    const main = getMain()
    await waitAnchored(main)
    const ui = makeInteractor()

    // Baseline: step 1 at 1x, restarted so the whole playing phase is observed.
    main.goToStep(1)
    await nextFrame()
    expect(main.getSpeed(), "1x before Replay").toBe(1)
    const base = await measurePlaying(main, 1)
    log(`C4 baseline step 1 @1x: playing ${base.sec.toFixed(2)}s (setting ghostPlaySec=${main.ghostPlaySec}) minOpacity=${base.minOpacity.toFixed(2)}`)
    await waitForPhase(main, "drilling", 5000, 1)

    // Replay from drilling.
    const step = main.getStep()
    const handBefore = main.getGhostJointWorld("rightHand")
    await tap(ui, "ReplayButton")
    const handAfter = main.getGhostJointWorld("rightHand")
    log(
      `C4 after Replay: step=${main.getStep()} speed=${main.getSpeed()} phase=${main.getPhase()} ` +
        `playDuration=${main.getPlayDurationSec().toFixed(2)} rightHand end-of-step=${fmt(handBefore)} -> ${fmt(handAfter)}`,
    )
    expect(main.getStep(), "Replay keeps the current step").toBe(step)
    expect(main.getSpeed(), "Replay speed").toBeCloseTo(0.5, 3)
    expect(main.getPhase() === "intro" || main.getPhase() === "playing", `Replay restarts the step (phase ${main.getPhase()})`).toBe(true)
    expect(handAfter.distance(handBefore), "ghost restarts from the step's start pose (right hand moved back, cm)").toBeGreaterThan(10)
    expect(main.getCardTitle().indexOf(`Step ${step}/${STEP_COUNT}`) === 0, "card still shows the same step").toBe(true)

    const rep = await measurePlaying(main, step)
    const ratio = rep.sec / base.sec
    log(`C4 replay @0.5x: playing ${rep.sec.toFixed(2)}s ratio-to-1x=${ratio.toFixed(2)} minOpacity=${rep.minOpacity.toFixed(2)} rightHand moved ${rep.moved.toFixed(1)}cm`)
    expect(rep.sec, "replay playing phase lasts 6.0 s +-15%").toBeWithinRange(5.1, 6.9)
    expect(ratio, "replay takes about twice as long as 1x").toBeWithinRange(1.7, 2.3)
    expect(rep.minOpacity, "ghost visible during the replay").toBeGreaterThan(0.3)
    expect(rep.moved, "ghost plays the move again (right hand travel, cm)").toBeGreaterThan(10)
    await waitForPhase(main, "drilling", 5000, step)
    expect(main.getSpeed(), "speed stays 0.5 until the next input").toBeCloseTo(0.5, 3)

    // Next resets to 1x.
    await tap(ui, "NextButton")
    log(`C4 after Next: step=${main.getStep()} speed=${main.getSpeed()} playDuration=${main.getPlayDurationSec().toFixed(2)}`)
    expect(main.getStep(), "Next after Replay advances").toBe(step === STEP_COUNT ? 1 : step + 1)
    expect(main.getSpeed(), "Next resets speed to 1x").toBeCloseTo(1, 3)
    await waitUntil(() => main.getPhase() === "playing", 5000)
    expect(main.getPlayDurationSec(), "1x play duration after Next (s)").toBeCloseTo(main.ghostPlaySec, 2)
  }
}
