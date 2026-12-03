/**
 * GhostRollGhost - owns the translucent glowing-cyan "ghost" figure on SceneObject "GhostFigure"
 * (child of PartnerFrame at local origin; local space == PartnerFrame-local, where keyframes live).
 * Builds the slimmed capsule rig mesh (GHOST_RADIUS_SCALE) via BodyMesh, poses it by ease-in-out blending
 * of GHOST_KEYFRAMES, and drives four contact highlights ("GhostHighlight_<joint>" children).
 *
 * Rendering - a clean single-layer silhouette instead of stacked alpha:
 *   - the body RenderMeshVisual carries two clones of `material`, drawn in order: a depth-only pre-pass
 *     (colour mask off, depth write on) and the colour pass (alpha-blended, depth write off, LessEqual
 *     from the asset), so only the front-most ghost surface blends;
 *   - render order: highlights HIGHLIGHT_RENDER_ORDER (1), body GHOST_RENDER_ORDER (2). Everything at the
 *     default order 0 (dummy, markers) is already in the frame, so it stays visible through the ghost.
 *   - highlights are bright, near-opaque (HIGHLIGHT_ALPHA x ghost fade) and write depth, so ghost limb
 *     surfaces behind them are skipped; they fade with the ghost and are disabled at opacity 0.
 *
 * @inputs material (Material, cloned at runtime), ghostColor (vec3), ghostOpacity (number, authored max alpha)
 * Must NOT: bind its own UpdateEvent (GhostRollMain drives setPose/setOpacity every frame), call into
 * any other ScriptComponent from onAwake, add a collider, or use dark colours (additive display).
 */
import { BodyMesh } from "./GhostRollBody";
import {
  GHOST_KEYFRAMES,
  GHOST_HIGHLIGHTS,
  GHOST_RADIUS_SCALE,
  RIG_BONES,
  RIG_SPHERES,
  RIG_JOINTS,
  ARC_JOINTS,
  JointName,
  Pose,
  V3,
  v3,
  scaledBones,
  scaledSpheres,
} from "./GhostRollTechnique";
import { GHOST_HIGHLIGHT_PREFIX, LOG_PREFIX, STEP_COUNT } from "./GhostRollSceneContracts";

const MAX_ARC_LIFT_CM = 20;
const ARC_LIFT_RATIO = 0.25;

const GHOST_RENDER_ORDER = 2;
const HIGHLIGHT_RENDER_ORDER = 1;
/** Highlight alpha at full ghost opacity (scaled by the ghost's fade). */
const HIGHLIGHT_ALPHA = 0.9;
/** Near-white cyan: brighter than the limbs so the contact points pop on the additive display. */
const HIGHLIGHT_RGB: V3 = [0.85, 1.0, 1.0];

function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

interface Highlight {
  joint: JointName;
  so: SceneObject;
}

@component
export class GhostRollGhost extends BaseScriptComponent {
  @input @hint("GhostRollGhost.mat: Unlit, alpha-blended (cloned at runtime into a depth pre-pass + colour pass + highlight material)") material!: Material;
  @input @widget(new ColorWidget()) ghostColor: vec3 = new vec3(0.35, 0.95, 1.0);
  @input @widget(new SliderWidget(0.2, 1, 0.05)) ghostOpacity: number = 0.55;

  private rmv: RenderMeshVisual | null = null;
  private body: BodyMesh | null = null;
  private matClone: Material | null = null; // colour pass
  private highlightMat: Material | null = null;
  private highlights: Highlight[] = [];
  private readonly pose: Pose = {} as Pose;
  private readonly arcSet: { [joint: string]: boolean } = {};
  private step = 1;
  private t = 0;
  private built = false;
  private alpha = 0;
  private highlightAlpha = 0;

  onAwake(): void {
    for (const j of RIG_JOINTS) this.pose[j] = [0, 0, 0];
    for (const j of ARC_JOINTS) this.arcSet[j] = true;

    this.rmv = this.getSceneObject().createComponent("Component.RenderMeshVisual") as RenderMeshVisual;
    this.body = new BodyMesh(scaledBones(RIG_BONES, GHOST_RADIUS_SCALE), scaledSpheres(RIG_SPHERES, GHOST_RADIUS_SCALE));
    this.rmv.mesh = this.body.getMesh();
    this.buildHighlights();
    this.applyPose(1, 0); // force the first build at the ready keyframe (also places the highlights)
    this.setupMaterials();

    this.alpha = 0;
    this.highlightAlpha = 0;
    this.rmv.enabled = false;
    this.setHighlightsEnabled(false);
  }

  /** Pose the ghost partway through step `step` (1..STEP_COUNT) at progress t (0..1). */
  setPose(step: number, t: number): void {
    const s = this.clampStep(step);
    const tt = clamp(isFinite(t) ? t : 0, 0, 1);
    if (this.built && s === this.step && tt === this.t) return;
    this.applyPose(s, tt);
  }

  getPoseStep(): number {
    return this.step;
  }

  getPoseT(): number {
    return this.t;
  }

  /**
   * Absolute alpha 0..1 of the limbs; hides the visual entirely when effectively transparent.
   * Highlights follow at HIGHLIGHT_ALPHA * (alpha / ghostOpacity) and are disabled at 0.
   */
  setOpacity(alpha: number): void {
    const a = clamp(isFinite(alpha) ? alpha : 0, 0, 1);
    this.alpha = a;
    const visible = a > 0.001;
    if (this.matClone) {
      try { this.matClone.mainPass.baseColor = this.colorWithAlpha(a); } catch (e) { print(`${LOG_PREFIX} GhostFigure: baseColor set failed: ${e}`); }
    }
    if (this.rmv) this.rmv.enabled = visible;

    const target = this.ghostOpacity > 0.001 ? this.ghostOpacity : 1;
    this.highlightAlpha = visible ? HIGHLIGHT_ALPHA * clamp(a / target, 0, 1) : 0;
    if (this.highlightMat) {
      try {
        this.highlightMat.mainPass.baseColor = new vec4(HIGHLIGHT_RGB[0], HIGHLIGHT_RGB[1], HIGHLIGHT_RGB[2], this.highlightAlpha);
      } catch (e) {
        print(`${LOG_PREFIX} GhostFigure: highlight baseColor set failed: ${e}`);
      }
    }
    this.setHighlightsEnabled(visible);
  }

  getOpacity(): number {
    return this.alpha;
  }

  getTargetOpacity(): number {
    return this.ghostOpacity;
  }

  /** Current alpha of the contact highlights (0 when hidden). */
  getHighlightOpacity(): number {
    return this.highlightAlpha;
  }

  /** Joint names that carry a contact highlight, in GHOST_HIGHLIGHTS order. */
  getHighlightJoints(): string[] {
    const out: string[] = [];
    for (const h of this.highlights) out.push(h.joint);
    return out;
  }

  /** Current posed joint in PartnerFrame-local space; null for unknown joint names. */
  getJointLocal(joint: string): vec3 | null {
    if (RIG_JOINTS.indexOf(joint as JointName) < 0) return null;
    const p: V3 | undefined = this.pose[joint as JointName];
    return p ? v3(p) : null;
  }

  /** Current posed joint in world space. */
  getJointWorld(joint: string): vec3 | null {
    const local = this.getJointLocal(joint);
    if (!local) return null;
    return this.getSceneObject().getTransform().getWorldTransform().multiplyPoint(local);
  }

  // ---------------------------------------------------------------------------

  private clampStep(step: number): number {
    const maxStep = Math.max(1, Math.min(STEP_COUNT, GHOST_KEYFRAMES.length - 1));
    const s = isFinite(step) ? Math.round(step) : 1;
    return clamp(s, 1, maxStep);
  }

  private colorWithAlpha(a: number): vec4 {
    const c = this.ghostColor || new vec3(0.35, 0.95, 1.0);
    return new vec4(c.x, c.y, c.z, a);
  }

  /** Clones the material three ways (depth pre-pass, colour pass, highlights) and assigns render orders. */
  private setupMaterials(): void {
    if (!this.rmv) return;
    if (!this.material || isNull(this.material)) {
      print(`${LOG_PREFIX} GhostFigure: material not wired`);
      return;
    }
    const depth = this.material.clone();
    const color = this.material.clone();
    const glow = this.material.clone();

    this.trySet("depth pre-pass", () => {
      const p = depth.mainPass;
      p.baseColor = this.colorWithAlpha(1);
      p.colorMask = new vec4b(false, false, false, false);
      p.depthTest = true;
      p.depthWrite = true;
      // Pushes the pre-pass depth a hair back so the colour pass passes even under a strict Less test.
      p.polygonOffset = new vec2(1, 1);
    });
    this.trySet("colour pass", () => {
      const p = color.mainPass;
      p.blendMode = BlendMode.Normal;
      p.depthTest = true;
      p.depthWrite = false;
      p.baseColor = this.colorWithAlpha(0);
    });
    this.trySet("highlight", () => {
      const p = glow.mainPass;
      p.blendMode = BlendMode.Normal;
      p.depthTest = true;
      p.depthWrite = true;
      p.baseColor = new vec4(HIGHLIGHT_RGB[0], HIGHLIGHT_RGB[1], HIGHLIGHT_RGB[2], 0);
    });

    this.rmv.clearMaterials();
    this.rmv.addMaterial(depth);
    this.rmv.addMaterial(color);
    this.rmv.setRenderOrder(GHOST_RENDER_ORDER);
    this.matClone = color;
    this.highlightMat = glow;

    for (const h of this.highlights) {
      const rmv = h.so.getComponent("Component.RenderMeshVisual") as RenderMeshVisual | null;
      if (!rmv) continue;
      rmv.mainMaterial = glow;
      rmv.setRenderOrder(HIGHLIGHT_RENDER_ORDER);
    }
    print(
      `${LOG_PREFIX} GhostFigure render: passes=${this.rmv.getMaterialsCount()} (depth pre-pass + colour) order=${this.rmv.getRenderOrder()}` +
        ` highlights=${this.highlights.length} order=${HIGHLIGHT_RENDER_ORDER} radiusScale=${GHOST_RADIUS_SCALE}`,
    );
  }

  private trySet(what: string, fn: () => void): void {
    try {
      fn();
    } catch (e) {
      print(`${LOG_PREFIX} GhostFigure: ${what} material setup failed: ${e}`);
    }
  }

  /** One unit-sphere mesh shared by every highlight; each child is scaled to its radius. */
  private buildHighlights(): void {
    const unitPose = {} as Pose;
    for (const j of RIG_JOINTS) unitPose[j] = [0, 0, 0];
    const unit = new BodyMesh([], [{ joint: "pelvis", r: 1 }], 16, 1, 10);
    unit.setPose(unitPose);
    const mesh = unit.getMesh();

    const root = this.getSceneObject();
    for (const def of GHOST_HIGHLIGHTS) {
      const name = GHOST_HIGHLIGHT_PREFIX + def.joint;
      let so = this.findChild(root, name);
      if (!so) {
        so = global.scene.createSceneObject(name);
        so.setParent(root);
      }
      const t = so.getTransform();
      t.setLocalRotation(quat.quatIdentity());
      t.setLocalScale(new vec3(def.r, def.r, def.r));
      let rmv = so.getComponent("Component.RenderMeshVisual") as RenderMeshVisual | null;
      if (!rmv) rmv = so.createComponent("Component.RenderMeshVisual") as RenderMeshVisual;
      rmv.mesh = mesh;
      so.enabled = false;
      this.highlights.push({ joint: def.joint, so });
    }
  }

  private setHighlightsEnabled(on: boolean): void {
    for (const h of this.highlights) {
      if (h.so.enabled !== on) h.so.enabled = on;
    }
  }

  private findChild(parent: SceneObject, name: string): SceneObject | null {
    const n = parent.getChildrenCount();
    for (let i = 0; i < n; i++) {
      const c = parent.getChild(i);
      if (c && c.name === name) return c;
    }
    return null;
  }

  private applyPose(step: number, t: number): void {
    this.step = step;
    this.t = t;
    const A = GHOST_KEYFRAMES[step - 1];
    const B = GHOST_KEYFRAMES[step];
    if (!A || !B) {
      print(`${LOG_PREFIX} GhostFigure: missing keyframes for step ${step}`);
      return;
    }
    const e = easeInOutCubic(t);
    const arcS = e <= 0 || e >= 1 ? 0 : Math.sin(Math.PI * e);
    for (const j of RIG_JOINTS) {
      const a = A[j];
      const b = B[j];
      const p: V3 = this.pose[j];
      if (!a || !b) continue;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const dz = b[2] - a[2];
      p[0] = a[0] + dx * e;
      p[1] = a[1] + dy * e;
      p[2] = a[2] + dz * e;
      if (arcS > 0 && this.arcSet[j]) {
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        p[1] += Math.min(MAX_ARC_LIFT_CM, ARC_LIFT_RATIO * dist) * arcS;
      }
    }
    if (this.body) {
      this.body.setPose(this.pose);
      this.built = true;
    }
    for (const h of this.highlights) {
      const p = this.pose[h.joint];
      if (p) h.so.getTransform().setLocalPosition(new vec3(p[0], p[1], p[2]));
    }
  }
}
