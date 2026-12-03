/**
 * GhostRollMarkers.ts — the six fixed contact-point rings under "StepMarkers".
 *
 * Owns: one shared ring mesh + one shared material clone, the Marker_<id> children
 * (reused if the bootstrap authored them, else created), their PartnerFrame-local
 * placement (anchor raised 0.5 cm along its surface normal, ring axis = normal),
 * showing only the current step's set, and a colour-intensity pulse.
 * Must not: animate ring scale/position, add colliders, or call into another
 * ScriptComponent from onAwake.
 */
import { buildRingMesh } from "./GhostRollBody";
import { ANCHORS, v3 } from "./GhostRollTechnique";
import { MARKER_IDS, markerObjectName, LOG_PREFIX } from "./GhostRollSceneContracts";

@component
export class GhostRollMarkers extends BaseScriptComponent {
  @input @hint("GhostRollMarker.mat: Unlit bright cyan-white (cloned at runtime)") material!: Material;
  @input @widget(new ColorWidget()) markerColor: vec3 = new vec3(0.75, 1.0, 1.0);
  @input @widget(new SliderWidget(6, 16, 0.5)) markerDiameterCm: number = 10;
  @input pulse: boolean = true;

  private markers: { [id: string]: SceneObject } = {};
  private clone: Material | null = null;
  private built = false;
  private lastK = 1;

  onAwake(): void {
    this.build();
    this.createEvent("UpdateEvent").bind(() => this.onUpdate());
  }

  /** Enable exactly the Marker_<id> objects in ids; disable the rest. Unknown ids are ignored (one print). */
  showOnly(ids: string[]): void {
    this.build();
    const want: { [id: string]: boolean } = {};
    const unknown: string[] = [];
    for (const id of ids || []) {
      if (this.markers[id]) want[id] = true;
      else unknown.push(id);
    }
    if (unknown.length > 0) {
      print(`${LOG_PREFIX} StepMarkers: ignoring unknown marker ids: ${unknown.join(", ")}`);
    }
    for (const id of MARKER_IDS) {
      const so = this.markers[id];
      if (so && !isNull(so)) so.enabled = want[id] === true;
    }
  }

  /** Enabled marker ids, in MARKER_IDS order. */
  getVisibleIds(): string[] {
    const out: string[] = [];
    for (const id of MARKER_IDS) {
      const so = this.markers[id];
      if (so && !isNull(so) && so.enabled) out.push(id);
    }
    return out;
  }

  getMarkerObject(id: string): SceneObject | null {
    const so = this.markers[id];
    return so && !isNull(so) ? so : null;
  }

  /** World position of the Marker_<id> object, or null if unknown. */
  getMarkerWorld(id: string): vec3 | null {
    const so = this.getMarkerObject(id);
    return so ? so.getTransform().getWorldPosition() : null;
  }

  getMarkerCount(): number {
    let n = 0;
    for (const id of MARKER_IDS) if (this.getMarkerObject(id)) n++;
    return n;
  }

  // ---------------------------------------------------------------------------

  private build(): void {
    if (this.built) return;
    this.built = true;
    const mesh = buildRingMesh(this.markerDiameterCm, 1.0);
    if (this.material && !isNull(this.material)) {
      this.clone = this.material.clone();
      this.applyIntensity(1);
    } else {
      print(`${LOG_PREFIX} StepMarkers: material not wired`);
    }
    const root = this.getSceneObject();
    for (const id of MARKER_IDS) {
      const anchor = ANCHORS[id];
      if (!anchor) {
        print(`${LOG_PREFIX} StepMarkers: no anchor for marker '${id}'`);
        continue;
      }
      const name = markerObjectName(id);
      let child = this.findChild(root, name);
      if (!child) {
        child = global.scene.createSceneObject(name);
        child.setParent(root);
      }
      let normal = v3(anchor.normal);
      normal = normal.length > 1e-6 ? normal.normalize() : vec3.up();
      const t = child.getTransform();
      t.setLocalPosition(v3(anchor.pos).add(normal.uniformScale(0.5)));
      t.setLocalRotation(quat.rotationFromTo(vec3.up(), normal));
      t.setLocalScale(vec3.one());
      let rmv = child.getComponent("Component.RenderMeshVisual");
      if (!rmv) rmv = child.createComponent("Component.RenderMeshVisual");
      rmv.mesh = mesh;
      if (this.clone) rmv.mainMaterial = this.clone;
      child.enabled = false;
      this.markers[id] = child;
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

  private onUpdate(): void {
    if (!this.clone) return;
    let k = 1;
    if (this.pulse && this.anyVisible()) {
      k = 0.8 + 0.2 * Math.sin(2 * Math.PI * 0.8 * getTime());
    }
    if (k !== this.lastK) this.applyIntensity(k);
  }

  private anyVisible(): boolean {
    for (const id of MARKER_IDS) {
      const so = this.markers[id];
      if (so && !isNull(so) && so.enabled) return true;
    }
    return false;
  }

  /** Colour-intensity only — never touches transforms. k stays in [0.6, 1] so the ring never goes dark. */
  private applyIntensity(k: number): void {
    if (!this.clone) return;
    const c = this.markerColor;
    this.clone.mainPass.baseColor = new vec4(c.x * k, c.y * k, c.z * k, 1);
    this.lastK = k;
  }
}
