/**
 * GhostRollMain.ts — entry orchestrator. @component on "GhostRollRoot".
 *
 * Owns: lifecycle, the one-time yaw-only anchoring of GhostRollRoot on the real
 * floor (never re-anchored, never camera-parented), ticking GhostRollState and
 * pushing its state into the dummy / ghost / markers / UI / audio, control-bar
 * subscriptions (bound in OnStartEvent), the off-screen arrow driver, the public
 * test API and the [GhostRoll] log lines.
 * Owns no domain state beyond the anchor pose (step/phase/speed live in GhostRollState).
 *
 * Anchoring: from the first valid camera pose (camStart) a GhostRollFloor probe
 * casts WorldQuery rays for up to 2 s; floorY = the lowest confirmed horizontal
 * surface, else camStart.y - eyeHeightCm. While it runs the root is parked far
 * below the start pose (out of view) and phase stays "anchoring". Then the root
 * is placed ONCE at (camStart.x, floorY, camStart.z), yaw-only. The layout under
 * the root is unchanged: it is defined from the kneeling eye eyeHeightCm above the
 * mat at the start position (getKneelingEyeWorld()).
 *
 * @inputs: settings (eyeHeightCm, introHoldSec, ghostPlaySec, ghostFadeSec,
 * replaySpeed, offscreenMarginDeg), debug (logState; DEBUG_COLLIDERS is an in-code
 * const) and the scene references (camera, partnerFrame, matFocus, dummy, ghost,
 * markers, audio, stepCard, controlBar, arrow) wired by the bootstrap.
 *
 * Must not: create UI or text (all UI lives in the *UI.ts modules), call into any
 * sibling ScriptComponent from onAwake, or parent content to the camera.
 *
 * Size reason: > 400 lines because it carries the 20-method public test API that
 * LEAF scenarios are written against (plan.main_public_api) plus the input guards;
 * the domain logic itself lives in State/Technique/Spatial/Ghost/Markers.
 */

import { GhostRollStepCardUI } from "./GhostRollStepCardUI";
import { GhostRollControlBarUI } from "./GhostRollControlBarUI";
import { GhostRollArrowUI } from "./GhostRollArrowUI";
import { GhostRollPartnerDummy } from "./GhostRollPartnerDummy";
import { GhostRollGhost } from "./GhostRollGhost";
import { GhostRollMarkers } from "./GhostRollMarkers";
import { GhostRollAudioController } from "./GhostRollAudioController";
import { GhostRollState, StateChange, StateTimings } from "./GhostRollState";
import { computeAnchorPose, isFiniteVec3, lookDirection, offscreen } from "./GhostRollSpatial";
import { ANCHORS, getStepDef, v3 } from "./GhostRollTechnique";
import { FloorProbe, FloorProbeResult } from "./GhostRollFloor";
import { FLOOR_SOURCE, GHOST_FADE_IN_SEC, LOG_PREFIX, NEXT_LABEL, PHASE, STEP_COUNT } from "./GhostRollSceneContracts";

type InputKind = "next" | "back" | "replay";

/** Wireframe every collider/body under the root (Hard Rule 6.7). In-code toggle; flip and restart the preview. */
const DEBUG_COLLIDERS = false;

/** While the floor probe runs, the root waits this far below the start pose so nothing shows mid-air. */
const PARK_DROP_CM = 50000;

function fmtV(v: vec3): string {
  return `${v.x.toFixed(1)},${v.y.toFixed(1)},${v.z.toFixed(1)}`;
}

function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

@component
export class GhostRollMain extends BaseScriptComponent {
  // ---- Settings ----------------------------------------------------------
  @input
  @hint("Kneeling eye height above the mat (cm): the layout is designed from this eye; also the floor fallback drop below the start camera")
  @widget(new SliderWidget(40, 180, 1))
  eyeHeightCm: number = 75;

  @input
  @hint("Seconds the card shows (and the ghost holds its start pose) before the ghost moves")
  @widget(new SliderWidget(0.5, 4, 0.1))
  introHoldSec: number = 1.5;

  @input
  @hint("Seconds the ghost takes to play one step at 1x")
  @widget(new SliderWidget(1, 8, 0.1))
  ghostPlaySec: number = 3.0;

  @input
  @hint("Seconds the ghost takes to fade out at the end of a step")
  @widget(new SliderWidget(0.2, 2, 0.05))
  ghostFadeSec: number = 0.6;

  @input
  @hint("Playback speed used by Replay")
  @widget(new SliderWidget(0.25, 1, 0.05))
  replaySpeed: number = 0.5;

  @input
  @hint("Degrees beyond the view edge before the off-screen arrow appears")
  @widget(new SliderWidget(0, 15, 0.5))
  offscreenMarginDeg: number = 5;

  // ---- Debug -------------------------------------------------------------
  @input
  @hint("Print [GhostRoll] state lines (floor, anchor, phase changes, inputs, arrow)")
  logState: boolean = true;

  // ---- References (wired by the bootstrap) ---------------------------------
  @input
  @allowUndefined
  @hint("Camera component on 'Camera Object'")
  camera!: Camera;

  @input
  @allowUndefined
  @hint("PartnerFrame: mat point under the partner's hips (frame of all technique data)")
  partnerFrame!: SceneObject;

  @input
  @allowUndefined
  @hint("MatFocus: centre of the start view and the off-screen arrow's target")
  matFocus!: SceneObject;

  @input
  @allowUndefined
  dummy!: GhostRollPartnerDummy;

  @input
  @allowUndefined
  ghost!: GhostRollGhost;

  @input
  @allowUndefined
  markers!: GhostRollMarkers;

  @input
  @allowUndefined
  audio!: GhostRollAudioController;

  @input
  @allowUndefined
  stepCard!: GhostRollStepCardUI;

  @input
  @allowUndefined
  controlBar!: GhostRollControlBarUI;

  @input
  @allowUndefined
  arrow!: GhostRollArrowUI;

  // ---- Runtime -------------------------------------------------------------
  private state!: GhostRollState;
  private started = false;
  private openingPainted = false;
  private barBound = false;
  private anchored = false;
  private frameCount = 0;
  private startCamPose: { position: vec3; yawDeg: number } | null = null;
  private probe: FloorProbe | null = null;
  private camStart: vec3 | null = null;
  private camStartLook: vec3 | null = null;
  private floorY = NaN;
  private floorSource: string = FLOOR_SOURCE.PENDING;
  private kneelingEye: vec3 | null = null;
  private arrowOff = false;
  private arrowAngle = 0;

  onAwake(): void {
    // Own fields + event binds only: sibling ScriptComponents have not awoken yet.
    this.state = new GhostRollState(this.timings());
    const missing = this.missingInputs();
    if (missing.length > 0) {
      print(`${LOG_PREFIX} ERROR missing @input wiring on GhostRollMain: ${missing.join(", ")} (check the bootstrap wiring)`);
    }
    this.createEvent("OnStartEvent").bind(() => this.onStart());
    this.createEvent("UpdateEvent").bind(() => this.onUpdate());
    if (DEBUG_COLLIDERS) {
      this.setColliderDebugAll(this.getSceneObject(), true);
    }
  }

  // ---------------------------------------------------------------------------
  // Lifecycle
  // ---------------------------------------------------------------------------

  private onStart(): void {
    this.bindControlBar();
    this.started = true;
  }

  private onUpdate(): void {
    if (!this.started) return;
    this.frameCount++;
    if (!this.barBound) this.bindControlBar();
    if (!this.openingPainted) {
      // First frame: every OnStartEvent (incl. the UI modules') has run.
      this.paintOpening();
      this.openingPainted = true;
    }
    if (!this.anchored) {
      this.tryAnchor();
      return;
    }
    const changes = this.state.tick(getDeltaTime());
    for (let i = 0; i < changes.length; i++) {
      this.enterPhase(changes[i]);
    }
    this.driveGhost();
    this.updateArrow();
  }

  private bindControlBar(): void {
    if (this.barBound || !this.has(this.controlBar)) return;
    const bar = this.controlBar;
    if (!bar.onNext || !bar.onBack || !bar.onReplay) return; // retried next frame
    bar.onNext.add(() => this.handleInput("next"));
    bar.onBack.add(() => this.handleInput("back"));
    bar.onReplay.add(() => this.handleInput("replay"));
    this.barBound = true;
  }

  /** Opening presentation before anchoring: step 1 card, no markers, ghost hidden, arrow hidden. */
  private paintOpening(): void {
    this.paintStepUI(1);
    if (this.has(this.markers)) this.markers.showOnly([]);
    if (this.has(this.ghost)) {
      this.ghost.setPose(1, 0);
      this.ghost.setOpacity(0);
    }
    if (this.has(this.arrow)) this.arrow.setArrow(false, 0);
  }

  // ---------------------------------------------------------------------------
  // Anchoring (floor probe, then once, yaw-only, world-fixed)
  // ---------------------------------------------------------------------------

  private tryAnchor(): void {
    if (this.frameCount < 2) return;
    if (!this.has(this.camera)) {
      // No camera: keep the authored pose (it equals the preview-start anchor) so the flow still runs.
      print(`${LOG_PREFIX} ERROR camera not wired; keeping the authored root pose`);
      const rootPos = this.getSceneObject().getTransform().getWorldPosition();
      this.floorY = rootPos.y;
      this.floorSource = FLOOR_SOURCE.FALLBACK;
      this.kneelingEye = new vec3(rootPos.x, rootPos.y + this.eyeHeightCm, rootPos.z);
      this.log(`floor source=${this.floorSource} y=${this.floorY.toFixed(1)} hits=0`);
      this.finishAnchoring();
      return;
    }
    const camT = this.camera.getSceneObject().getTransform();
    const now = getTime();
    if (!this.probe) {
      // First valid pose = the start pose; the anchor is placed from it whatever the probe finds.
      const camPos = camT.getWorldPosition();
      if (!isFiniteVec3(camPos)) return;
      const look = lookDirection(camT);
      if (!computeAnchorPose(camPos, look, this.eyeHeightCm)) return; // looking straight up/down: retry next frame
      this.camStart = camPos;
      this.camStartLook = look;
      this.probe = new FloorProbe();
      if (this.probe.start(now, this.camera.fov, this.camera.aspect)) {
        this.parkRoot();
      }
    }
    this.probe.update(now, camT);
    if (!this.probe.isDone(now)) return;
    this.placeRoot(this.probe.finish(now, this.camStart!.y - this.eyeHeightCm));
  }

  /** Out of view while the probe runs (not an anchor: the root is placed exactly once, in placeRoot). */
  private parkRoot(): void {
    const rootT = this.getSceneObject().getTransform();
    const p = rootT.getWorldPosition();
    rootT.setWorldPosition(new vec3(p.x, p.y - PARK_DROP_CM, p.z));
  }

  private placeRoot(r: FloorProbeResult): void {
    const camPos = this.camStart!;
    // eye drop = camPos.y - floorY puts the root (mat plane) exactly at floorY; yaw from the start look.
    const pose = computeAnchorPose(camPos, this.camStartLook!, camPos.y - r.y);
    if (!pose) {
      print(`${LOG_PREFIX} ERROR anchor pose invalid; keeping the authored root pose`);
      this.finishAnchoring();
      return;
    }
    const rootT = this.getSceneObject().getTransform();
    rootT.setWorldPosition(pose.position);
    rootT.setWorldRotation(pose.rotation);
    rootT.setWorldScale(new vec3(1, 1, 1));
    this.floorY = r.y;
    this.floorSource = r.source;
    this.kneelingEye = new vec3(camPos.x, r.y + this.eyeHeightCm, camPos.z);
    this.startCamPose = { position: camPos, yawDeg: pose.yawDeg };
    this.log(`floor source=${r.source} y=${r.y.toFixed(1)} hits=${r.hits}`);
    this.log(
      `floor probe t=${r.elapsedSec.toFixed(2)}s rays=${r.cast} returned=${r.returned} accepted=${r.accepted}` +
        ` dirs=${r.dirs} accepted_y=[${r.acceptedMinY.toFixed(1)}..${r.acceptedMaxY.toFixed(1)}]` +
        ` rejected_normal=${r.rejectedNormal} rejected_height=${r.rejectedHeight}` +
        ` drop=${(camPos.y - r.y).toFixed(1)} kneelingEye=(${fmtV(this.kneelingEye)})` +
        (r.note !== "" ? ` note=${r.note}` : ""),
    );
    if (r.source === FLOOR_SOURCE.FALLBACK && r.rejectedSamples.length > 0) {
      this.log(`floor probe rejected samples: ${r.rejectedSamples.join(" | ")}`);
    }
    this.log(`anchor cam=(${fmtV(camPos)}) yaw=${pose.yawDeg.toFixed(1)} root=(${fmtV(pose.position)})`);
    this.finishAnchoring();
  }

  private finishAnchoring(): void {
    this.anchored = true;
    this.enterPhase(this.state.goToStep(1, 1.0));
  }

  // ---------------------------------------------------------------------------
  // State -> scene
  // ---------------------------------------------------------------------------

  private timings(): StateTimings {
    return {
      introHoldSec: this.introHoldSec,
      ghostPlaySec: this.ghostPlaySec,
      ghostFadeSec: this.ghostFadeSec,
      replaySpeed: this.replaySpeed,
    };
  }

  private paintStepUI(step: number): void {
    const def = getStepDef(step);
    if (this.has(this.stepCard)) {
      this.stepCard.setStep(step, STEP_COUNT, def.title, def.cue);
      this.stepCard.setExpanded(true);
    }
    if (this.has(this.controlBar)) {
      this.controlBar.setBackEnabled(step > 1);
      this.controlBar.setNextIsRestart(step === STEP_COUNT);
    }
  }

  /** Phase-entry effects; logs one state line per phase change. */
  private enterPhase(c: StateChange): void {
    const step = c.step;
    switch (c.phase) {
      case PHASE.INTRO:
        this.paintStepUI(step);
        if (this.has(this.markers)) this.markers.showOnly(getStepDef(step).markerIds);
        if (this.has(this.ghost)) {
          this.ghost.setPose(step, 0);
          this.ghost.setOpacity(0);
        }
        break;
      case PHASE.PLAYING:
        if (this.has(this.stepCard)) this.stepCard.setExpanded(false);
        break;
      case PHASE.FADING:
        if (this.has(this.ghost)) this.ghost.setPose(step, 1);
        if (this.has(this.audio)) this.audio.playChime();
        if (this.has(this.stepCard)) this.stepCard.setExpanded(true);
        break;
      case PHASE.DRILLING:
        if (this.has(this.ghost)) this.ghost.setOpacity(0);
        break;
    }
    this.printState();
  }

  /** Continuous per-frame ghost pose + opacity for the current phase. */
  private driveGhost(): void {
    if (!this.has(this.ghost)) return;
    const step = this.state.getStep();
    const target = this.ghost.getTargetOpacity();
    switch (this.state.getPhase()) {
      case PHASE.INTRO:
        this.ghost.setPose(step, 0);
        this.ghost.setOpacity(target * clamp01(this.state.getPhaseElapsed() / GHOST_FADE_IN_SEC));
        break;
      case PHASE.PLAYING:
        this.ghost.setPose(step, this.state.getPlayProgress());
        this.ghost.setOpacity(target);
        break;
      case PHASE.FADING:
        this.ghost.setPose(step, 1);
        this.ghost.setOpacity(target * (1 - this.state.getFadeProgress()));
        break;
      case PHASE.DRILLING:
        this.ghost.setOpacity(0);
        break;
    }
  }

  private handleInput(kind: InputKind): void {
    if (!this.started) return;
    if (!this.anchored) {
      this.log(`input=${kind} ignored (not anchored yet)`);
      return;
    }
    let change: StateChange | null;
    if (kind === "next") change = this.state.next();
    else if (kind === "back") change = this.state.back();
    else change = this.state.replay();
    if (change && this.has(this.audio)) this.audio.playTap();
    this.log(`input=${kind} step=${this.state.getStep()}`);
    if (change) this.enterPhase(change);
  }

  // ---------------------------------------------------------------------------
  // Off-screen arrow (head-locked UI; this module only decides visibility + angle)
  // ---------------------------------------------------------------------------

  private arrowTargetWorld(): vec3 | null {
    if (this.has(this.matFocus)) return this.matFocus.getTransform().getWorldPosition();
    return this.anchorWorldOrNull("matFocus");
  }

  private updateArrow(): void {
    if (!this.has(this.camera) || !this.has(this.arrow)) return;
    const target = this.arrowTargetWorld();
    if (!target) return;
    const r = offscreen(this.camera, target, this.offscreenMarginDeg, this.arrowOff);
    if (r.offscreen !== this.arrowOff) {
      this.arrowOff = r.offscreen;
      this.arrow.setArrow(r.offscreen, r.screenAngleDeg);
      this.log(`arrow=${r.offscreen ? "on" : "off"} angle=${r.screenAngleDeg.toFixed(0)}`);
    } else if (r.offscreen && Math.abs(r.screenAngleDeg - this.arrowAngle) > 0.5) {
      this.arrow.setArrow(true, r.screenAngleDeg);
    }
    this.arrowAngle = r.screenAngleDeg;
  }

  // ---------------------------------------------------------------------------
  // Public test API (plan.main_public_api — LEAF scenarios are written against it)
  // ---------------------------------------------------------------------------

  public getStep(): number {
    return this.state ? this.state.getStep() : 1;
  }

  public getPhase(): string {
    return this.state ? this.state.getPhase() : PHASE.ANCHORING;
  }

  public getSpeed(): number {
    return this.state ? this.state.getSpeed() : 1;
  }

  public next(): void {
    this.handleInput("next");
  }

  public back(): void {
    this.handleInput("back");
  }

  public replay(): void {
    this.handleInput("replay");
  }

  public goToStep(step: number): void {
    if (!this.started || !this.anchored) {
      this.log(`goToStep(${step}) ignored (not anchored yet)`);
      return;
    }
    this.enterPhase(this.state.goToStep(step, 1.0));
  }

  public getVisibleMarkerIds(): string[] {
    return this.has(this.markers) ? this.markers.getVisibleIds().slice() : [];
  }

  public getGhostOpacity(): number {
    return this.has(this.ghost) ? this.ghost.getOpacity() : 0;
  }

  public isCardExpanded(): boolean {
    return this.has(this.stepCard) ? this.stepCard.isExpanded() : false;
  }

  public getCardTitle(): string {
    return this.has(this.stepCard) ? this.stepCard.getTitleText() : "";
  }

  public isBackEnabled(): boolean {
    return this.has(this.controlBar) ? this.controlBar.isBackEnabled() : false;
  }

  public getNextLabel(): string {
    return this.has(this.controlBar) ? this.controlBar.getNextLabel() : NEXT_LABEL;
  }

  public isArrowVisible(): boolean {
    return this.has(this.arrow) ? this.arrow.isArrowVisible() : false;
  }

  public isAnchored(): boolean {
    return this.anchored;
  }

  public getStartCameraPose(): { position: vec3; yawDeg: number } | null {
    return this.startCamPose;
  }

  /** World Y (cm) of the floor the root sits on; NaN until anchored. */
  public getFloorY(): number {
    return this.floorY;
  }

  /** "worldquery" | "fallback" once anchored; "pending" before. */
  public getFloorSource(): string {
    return this.floorSource;
  }

  /** The design eye: eyeHeightCm above the mat, directly above the start position (fallback estimate before anchoring). */
  public getKneelingEyeWorld(): vec3 {
    if (this.kneelingEye) return this.kneelingEye;
    if (this.camStart) return this.camStart; // = fallback floor (camStart.y - eyeHeightCm) + eyeHeightCm
    const p = this.getSceneObject().getTransform().getWorldPosition();
    return new vec3(p.x, p.y + this.eyeHeightCm, p.z);
  }

  /** Current alpha of the ghost's contact highlights (0 when hidden, ~0.9 at full ghost opacity). */
  public getGhostHighlightOpacity(): number {
    return this.has(this.ghost) ? this.ghost.getHighlightOpacity() : 0;
  }

  public getAnchorWorld(id: string): vec3 {
    const p = this.anchorWorldOrNull(id);
    if (!p) {
      this.log(`getAnchorWorld: unknown anchor '${id}'`);
      return new vec3(0, 0, 0);
    }
    return p;
  }

  public getGhostJointWorld(joint: string): vec3 {
    const p = this.has(this.ghost) ? this.ghost.getJointWorld(joint) : null;
    if (!p) {
      this.log(`getGhostJointWorld: unknown joint '${joint}'`);
      return new vec3(0, 0, 0);
    }
    return p;
  }

  public getPlayDurationSec(): number {
    return this.state ? this.state.getPlayDurationSec() : this.ghostPlaySec;
  }

  public getChimeCount(): number {
    return this.has(this.audio) ? this.audio.getChimeCount() : 0;
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  private anchorWorldOrNull(id: string): vec3 | null {
    if (this.has(this.dummy)) {
      const p = this.dummy.getAnchorWorld(id);
      if (p) return p;
    }
    const def = ANCHORS[id];
    if (!def || !this.has(this.partnerFrame)) return null;
    return this.partnerFrame.getTransform().getWorldTransform().multiplyPoint(v3(def.pos));
  }

  private printState(): void {
    if (!this.logState) return;
    const ids = this.getVisibleMarkerIds();
    const line =
      `step=${this.getStep()} phase=${this.getPhase()} speed=${this.getSpeed().toFixed(1)}` +
      ` markers=${ids.length > 0 ? ids.join(",") : "none"} ghost=${this.getGhostOpacity().toFixed(2)}` +
      ` card=${this.isCardExpanded() ? "card" : "dot"} back=${this.isBackEnabled() ? "on" : "off"}` +
      ` next=${this.getNextLabel()}`;
    print(`${LOG_PREFIX} ${line}`);
  }

  private log(msg: string): void {
    if (this.logState) print(`${LOG_PREFIX} ${msg}`);
  }

  private has(o: any): boolean {
    return o !== undefined && o !== null && !isNull(o);
  }

  private missingInputs(): string[] {
    const refs: [string, any][] = [
      ["camera", this.camera],
      ["partnerFrame", this.partnerFrame],
      ["matFocus", this.matFocus],
      ["dummy", this.dummy],
      ["ghost", this.ghost],
      ["markers", this.markers],
      ["audio", this.audio],
      ["stepCard", this.stepCard],
      ["controlBar", this.controlBar],
      ["arrow", this.arrow],
    ];
    const out: string[] = [];
    for (let i = 0; i < refs.length; i++) {
      if (!this.has(refs[i][1])) out.push(refs[i][0]);
    }
    return out;
  }

  // Walks the tree from `obj` and toggles debugDrawEnabled on every collider/body
  // (drives DEBUG_COLLIDERS). BodyComponent is checked separately because
  // getComponent('Physics.ColliderComponent') does not return BodyComponents.
  private setColliderDebugAll(obj: SceneObject, enable: boolean): void {
    const c = obj.getComponent("Physics.ColliderComponent") as ColliderComponent | null;
    if (c) c.debugDrawEnabled = enable;
    const b = obj.getComponent("Physics.BodyComponent") as ColliderComponent | null;
    if (b) b.debugDrawEnabled = enable;
    for (let i = 0; i < obj.getChildrenCount(); i++) {
      this.setColliderDebugAll(obj.getChild(i), enable);
    }
  }
}
