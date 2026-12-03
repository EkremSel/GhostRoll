/**
 * GhostRollPartnerDummy — owns the static light-grey capsule training partner
 * (175 cm, lying face-up) on SceneObject "PartnerDummy" (child of PartnerFrame at
 * local origin, identity rotation, scale 1), and answers anchor / joint lookups in
 * PartnerFrame-local and world space.
 *
 * @inputs  material (GhostRollDummy.mat, cloned at runtime), dummyColor (vec3).
 * Must NOT: add colliders or Interactables, call into other ScriptComponents from
 * onAwake, or use dark colours (additive display renders dark as transparent).
 */
import { BodyMesh } from "./GhostRollBody";
import { ANCHORS, DUMMY_POSE, RIG_BONES, RIG_SPHERES, RIG_JOINTS, JointName, v3 } from "./GhostRollTechnique";
import { LOG_PREFIX } from "./GhostRollSceneContracts";

@component
export class GhostRollPartnerDummy extends BaseScriptComponent {
  @input
  @hint("GhostRollDummy.mat: PBR light grey, roughness ~0.8 (cloned at runtime)")
  material!: Material;

  @input
  @widget(new ColorWidget())
  dummyColor: vec3 = new vec3(0.8, 0.82, 0.85);

  private body: BodyMesh | null = null;
  private rmv: RenderMeshVisual | null = null;
  private built = false;

  onAwake(): void {
    const so = this.getSceneObject();
    try {
      this.rmv = so.createComponent("Component.RenderMeshVisual") as RenderMeshVisual;
      this.body = new BodyMesh(RIG_BONES, RIG_SPHERES);
      this.rmv.mesh = this.body.getMesh();
      this.body.setPose(DUMMY_POSE);
      this.built = true;
    } catch (e) {
      print(`${LOG_PREFIX} PartnerDummy: mesh build failed: ${e}`);
      return;
    }

    if (this.material && !isNull(this.material)) {
      const clone = this.material.clone();
      const c = this.dummyColor ?? new vec3(0.8, 0.82, 0.85);
      try {
        clone.mainPass.baseColor = new vec4(c.x, c.y, c.z, 1);
      } catch (e) {
        print(`${LOG_PREFIX} PartnerDummy: baseColor not settable on material: ${e}`);
      }
      this.rmv.mainMaterial = clone;
    } else {
      print(`${LOG_PREFIX} PartnerDummy: material not wired`);
    }
  }

  isBuilt(): boolean {
    return this.built;
  }

  hasAnchor(id: string): boolean {
    return Object.prototype.hasOwnProperty.call(ANCHORS, id);
  }

  /** Anchor position in PartnerFrame-local cm (== this object's local space). */
  getAnchorLocal(id: string): vec3 | null {
    if (!this.hasAnchor(id)) {
      return null;
    }
    return v3(ANCHORS[id].pos);
  }

  /** Normalized outward surface normal in PartnerFrame-local space. */
  getAnchorNormalLocal(id: string): vec3 | null {
    if (!this.hasAnchor(id)) {
      return null;
    }
    const n = v3(ANCHORS[id].normal);
    return n.length > 1e-6 ? n.normalize() : new vec3(0, 1, 0);
  }

  getAnchorWorld(id: string): vec3 | null {
    const local = this.getAnchorLocal(id);
    return local ? this.localToWorld(local) : null;
  }

  /** DUMMY_POSE joint position in world space; null for unknown joint names. */
  getJointWorld(joint: string): vec3 | null {
    if (RIG_JOINTS.indexOf(joint as JointName) < 0) {
      return null;
    }
    const p = DUMMY_POSE[joint as JointName];
    return p ? this.localToWorld(v3(p)) : null;
  }

  private localToWorld(local: vec3): vec3 {
    return this.getSceneObject().getTransform().getWorldTransform().multiplyPoint(local);
  }
}
