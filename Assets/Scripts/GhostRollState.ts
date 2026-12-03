// GhostRollState.ts
// Owns: the single source of truth for step (1..STEP_COUNT), phase, playback speed and phase timers.
// Must NOT: touch the scene, hold @input handles, log, or know about visuals/audio/UI. Plain TS, no @component.

import { PHASE, Phase, STEP_COUNT } from "./GhostRollSceneContracts";

export interface StateTimings { introHoldSec: number; ghostPlaySec: number; ghostFadeSec: number; replaySpeed: number; }
export interface StateChange { step: number; phase: Phase; prevPhase: Phase; speed: number; }

const MIN_DURATION = 0.01;
const MAX_DT = 1.0;

function safeDuration(v: number): number {
  return (typeof v === "number" && isFinite(v) && v > 0) ? v : MIN_DURATION;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : (v > 1 ? 1 : v);
}

export class GhostRollState {
  private timings: StateTimings;
  private step: number = 1;
  private phase: Phase = PHASE.ANCHORING as Phase;
  private speed: number = 1.0;
  private elapsed: number = 0;

  constructor(timings: StateTimings) {
    this.timings = GhostRollState.sanitize(timings);
  }

  setTimings(timings: StateTimings): void {
    this.timings = GhostRollState.sanitize(timings);
  }

  getStep(): number { return this.step; }
  getPhase(): Phase { return this.phase; }
  getSpeed(): number { return this.speed; }
  getPhaseElapsed(): number { return this.elapsed; }
  isAnchoring(): boolean { return this.phase === PHASE.ANCHORING; }

  getPlayDurationSec(): number {
    return safeDuration(this.timings.ghostPlaySec / this.speed);
  }

  getPlayProgress(): number {
    if (this.phase === PHASE.PLAYING) return clamp01(this.elapsed / this.getPlayDurationSec());
    if (this.phase === PHASE.FADING || this.phase === PHASE.DRILLING) return 1;
    return 0;
  }

  getFadeProgress(): number {
    if (this.phase === PHASE.FADING) return clamp01(this.elapsed / this.timings.ghostFadeSec);
    if (this.phase === PHASE.DRILLING) return 1;
    return 0;
  }

  goToStep(step: number, speed: number): StateChange {
    const prevPhase = this.phase;
    let s = Math.round(step);
    if (!isFinite(s)) s = 1;
    this.step = Math.max(1, Math.min(STEP_COUNT, s));
    this.speed = (typeof speed === "number" && isFinite(speed) && speed > 0) ? speed : 1.0;
    this.phase = PHASE.INTRO as Phase;
    this.elapsed = 0;
    return { step: this.step, phase: this.phase, prevPhase: prevPhase, speed: this.speed };
  }

  next(): StateChange {
    return this.goToStep(this.step === STEP_COUNT ? 1 : this.step + 1, 1.0);
  }

  back(): StateChange | null {
    return this.step > 1 ? this.goToStep(this.step - 1, 1.0) : null;
  }

  replay(): StateChange {
    return this.goToStep(this.step, this.timings.replaySpeed);
  }

  tick(dt: number): StateChange[] {
    const changes: StateChange[] = [];
    if (this.phase === PHASE.ANCHORING) return changes;
    let d = (typeof dt === "number" && isFinite(dt) && dt > 0) ? dt : 0;
    if (d > MAX_DT) d = MAX_DT;
    this.elapsed += d;
    // Cascade: carry leftover time into the next phase. Durations are >= MIN_DURATION so this terminates.
    while (this.phase !== PHASE.DRILLING) {
      const duration = this.currentPhaseDuration();
      if (this.elapsed < duration) break;
      const prevPhase = this.phase;
      this.elapsed -= duration;
      this.phase = GhostRollState.nextPhase(prevPhase);
      changes.push({ step: this.step, phase: this.phase, prevPhase: prevPhase, speed: this.speed });
    }
    return changes;
  }

  private currentPhaseDuration(): number {
    if (this.phase === PHASE.INTRO) return this.timings.introHoldSec;
    if (this.phase === PHASE.PLAYING) return this.getPlayDurationSec();
    if (this.phase === PHASE.FADING) return this.timings.ghostFadeSec;
    return Number.POSITIVE_INFINITY;
  }

  private static nextPhase(p: Phase): Phase {
    if (p === PHASE.INTRO) return PHASE.PLAYING as Phase;
    if (p === PHASE.PLAYING) return PHASE.FADING as Phase;
    return PHASE.DRILLING as Phase;
  }

  private static sanitize(t: StateTimings): StateTimings {
    const src = t || ({} as StateTimings);
    const rs = src.replaySpeed;
    return {
      introHoldSec: safeDuration(src.introHoldSec),
      ghostPlaySec: safeDuration(src.ghostPlaySec),
      ghostFadeSec: safeDuration(src.ghostFadeSec),
      replaySpeed: (typeof rs === "number" && isFinite(rs) && rs > 0) ? rs : 0.5,
    };
  }
}
