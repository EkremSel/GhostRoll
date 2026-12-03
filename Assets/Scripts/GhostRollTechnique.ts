/**
 * GhostRollTechnique.ts — plain TS data for the right-knee slice pass (no scene access).
 *
 * Owns: STEPS (title, cue, marker ids), ANCHORS (partner-local position + normal),
 * the shared body rig (joint names, capsule bones, spheres), DUMMY_POSE (the
 * partner lying in open guard), GHOST_KEYFRAMES (ready + the end pose of each
 * step), GHOST_SPOT, and the ghost-only rig tweaks (GHOST_RADIUS_SCALE,
 * GHOST_HIGHLIGHTS).
 *
 * Frame: every coordinate here is PartnerFrame-local, in cm. Origin on the mat
 * under the partner's hip centre; +X = partner's right, +Y = up, +Z = toward
 * the partner's head (feet toward -Z). The ghost faces +Z at its spot, so the
 * ghost's right is -X (brief's sides convention).
 *
 * Must not: touch the scene or hold runtime state. Data is plain number tuples
 * so the module loads without any engine objects; use v3() to convert.
 */

export type V3 = [number, number, number];

export function v3(t: V3): vec3 {
  return new vec3(t[0], t[1], t[2]);
}

// ---------------------------------------------------------------------------
// Steps
// ---------------------------------------------------------------------------

export interface TechniqueStep {
  n: number;
  title: string;
  cue: string;
  markerIds: string[];
}

export const STEPS: TechniqueStep[] = [
  { n: 1, title: "Grips", cue: "Right hand on collar, left hand pins their right knee", markerIds: ["collar", "rightKneeGrip"] },
  { n: 2, title: "Step in", cue: "Right knee steps in onto their right thigh at the knee line", markerIds: ["kneeLine"] },
  { n: 3, title: "Slice", cue: "Slice the knee across to the mat, hips low, left leg back", markerIds: ["matLanding"] },
  { n: 4, title: "Underhook", cue: "Right arm underhooks their far (left) arm, no crossface", markerIds: ["farArmUnderhook"] },
  { n: 5, title: "Finish", cue: "Free the knee and settle into side control on their right", markerIds: ["sideControl"] },
];

/** 1-based step lookup, clamped to 1..STEPS.length. */
export function getStepDef(step: number): TechniqueStep {
  const i = Math.max(1, Math.min(STEPS.length, Math.round(step))) - 1;
  return STEPS[i];
}

// ---------------------------------------------------------------------------
// Anchors (partner-local cm). Marker anchors sit on the dummy/mat surface;
// the normal is the outward surface normal (markers raise 0.5 cm along it).
// ---------------------------------------------------------------------------

export interface AnchorDef {
  pos: V3;
  normal: V3;
}

export const ANCHORS: { [id: string]: AnchorDef } = {
  // marker anchors
  collar: { pos: [-5, 23, 52], normal: [0, 1, 0] },
  rightKneeGrip: { pos: [16, 48.5, -35.5], normal: [0, 0.7071, -0.7071] },
  kneeLine: { pos: [12.8, 40.3, -18.6], normal: [-0.19, 0.63, 0.75] },
  matLanding: { pos: [30, 0, -8], normal: [0, 1, 0] },
  farArmUnderhook: { pos: [-23, 15.5, 37.5], normal: [0, 1, 0] },
  sideControl: { pos: [32, 0, 16], normal: [0, 1, 0] },
  // reference anchors
  hipsCenter: { pos: [0, 11, 0], normal: [0, 1, 0] },
  leftKnee: { pos: [-18, 20, -44], normal: [0, 1, 0] },
  rightKnee: { pos: [16, 44, -31], normal: [0, 1, 0] },
  ghostSpot: { pos: [2, 0, -90], normal: [0, 1, 0] },
  matFocus: { pos: [6.4, 25.6, -9.3], normal: [0, 1, 0] },
};

export const GHOST_SPOT: V3 = [2, 0, -90];

// ---------------------------------------------------------------------------
// Body rig (shared by the dummy and the ghost)
// ---------------------------------------------------------------------------

export type JointName =
  | "pelvis"
  | "chest"
  | "neck"
  | "head"
  | "rightShoulder"
  | "rightElbow"
  | "rightHand"
  | "leftShoulder"
  | "leftElbow"
  | "leftHand"
  | "rightHip"
  | "rightKnee"
  | "rightAnkle"
  | "rightToe"
  | "leftHip"
  | "leftKnee"
  | "leftAnkle"
  | "leftToe";

export const RIG_JOINTS: JointName[] = [
  "pelvis", "chest", "neck", "head",
  "rightShoulder", "rightElbow", "rightHand",
  "leftShoulder", "leftElbow", "leftHand",
  "rightHip", "rightKnee", "rightAnkle", "rightToe",
  "leftHip", "leftKnee", "leftAnkle", "leftToe",
];

export type Pose = Record<JointName, V3>;

/** A closed tapered capsule from joint a (radius ra) to joint b (radius rb), with hemispherical end caps. */
export interface BoneDef {
  a: JointName;
  b: JointName;
  ra: number;
  rb: number;
}

/** A UV sphere centred on a joint. */
export interface SphereDef {
  joint: JointName;
  r: number;
}

// Radii (cm): torso 12-13, upper arm 5, forearm 4.5, thigh 8, shin 6, foot 4.5.
export const RIG_BONES: BoneDef[] = [
  { a: "pelvis", b: "chest", ra: 12, rb: 13 },
  { a: "chest", b: "neck", ra: 13, rb: 10 },
  { a: "neck", b: "head", ra: 5.5, rb: 5.5 },
  { a: "chest", b: "rightShoulder", ra: 9, rb: 6 },
  { a: "chest", b: "leftShoulder", ra: 9, rb: 6 },
  { a: "rightShoulder", b: "rightElbow", ra: 5, rb: 4.5 },
  { a: "rightElbow", b: "rightHand", ra: 4.5, rb: 3.5 },
  { a: "leftShoulder", b: "leftElbow", ra: 5, rb: 4.5 },
  { a: "leftElbow", b: "leftHand", ra: 4.5, rb: 3.5 },
  { a: "pelvis", b: "rightHip", ra: 9, rb: 8 },
  { a: "pelvis", b: "leftHip", ra: 9, rb: 8 },
  { a: "rightHip", b: "rightKnee", ra: 8, rb: 7 },
  { a: "rightKnee", b: "rightAnkle", ra: 6, rb: 4.5 },
  { a: "rightAnkle", b: "rightToe", ra: 4.5, rb: 3.5 },
  { a: "leftHip", b: "leftKnee", ra: 8, rb: 7 },
  { a: "leftKnee", b: "leftAnkle", ra: 6, rb: 4.5 },
  { a: "leftAnkle", b: "leftToe", ra: 4.5, rb: 3.5 },
];

export const RIG_SPHERES: SphereDef[] = [
  { joint: "head", r: 10 },
  { joint: "rightHand", r: 4.5 },
  { joint: "leftHand", r: 4.5 },
];

/**
 * The ghost uses the shared rig slimmed by this factor (limbs and joint spheres) so the dummy and the
 * markers stay readable through it. The dummy keeps the full radii.
 */
export const GHOST_RADIUS_SCALE = 0.8;

export function scaledBones(bones: BoneDef[], k: number): BoneDef[] {
  const out: BoneDef[] = [];
  for (const b of bones) out.push({ a: b.a, b: b.b, ra: b.ra * k, rb: b.rb * k });
  return out;
}

export function scaledSpheres(spheres: SphereDef[], k: number): SphereDef[] {
  const out: SphereDef[] = [];
  for (const s of spheres) out.push({ joint: s.joint, r: s.r * k });
  return out;
}

/**
 * Contact highlights: small bright, near-opaque spheres on the ghost's contact points. Radii (cm) sit just
 * outside the slimmed limb at that joint (hand sphere 3.6, knee 5.6) so they read directly; the pelvis core
 * sits inside the torso and reads through one translucent layer.
 */
export interface HighlightDef {
  joint: JointName;
  r: number;
}

export const GHOST_HIGHLIGHTS: HighlightDef[] = [
  { joint: "rightHand", r: 4.2 },
  { joint: "leftHand", r: 4.2 },
  { joint: "rightKnee", r: 6.2 },
  { joint: "pelvis", r: 6.0 },
];

/** Joints whose keyframe-to-keyframe path is lifted in an arc so they do not drag through the dummy. */
export const ARC_JOINTS: JointName[] = [
  "rightHand", "leftHand", "rightElbow", "leftElbow",
  "rightKnee", "leftKnee", "rightAnkle", "leftAnkle", "rightToe", "leftToe",
];

// ---------------------------------------------------------------------------
// Partner dummy: lying face-up in open guard. Right leg bent, knee up (top
// ~50 cm), foot flat; left leg low and slightly bent. Hands rest on the belly.
// Stature 175 cm.
// ---------------------------------------------------------------------------

export const DUMMY_POSE: Pose = {
  pelvis: [0, 11, 0],
  chest: [0, 12, 32],
  neck: [0, 11, 58],
  head: [0, 11, 70],
  rightShoulder: [19, 12, 47],
  rightElbow: [27, 8, 28],
  rightHand: [12, 20, 18],
  leftShoulder: [-19, 12, 47],
  leftElbow: [-27, 8, 28],
  leftHand: [-12, 20, 18],
  rightHip: [9, 10, -4],
  rightKnee: [16, 44, -31],
  rightAnkle: [18, 9, -55],
  rightToe: [19, 3, -76],
  leftHip: [-9, 10, -4],
  leftKnee: [-18, 20, -44],
  leftAnkle: [-24, 7, -82],
  leftToe: [-27, 14, -92],
};

// ---------------------------------------------------------------------------
// Ghost keyframes. Index 0 = ready (step 1 start); index n = end pose of step n.
// Step n plays from GHOST_KEYFRAMES[n-1] to GHOST_KEYFRAMES[n].
// Hands and the right knee land on their anchors; limbs may stretch (stylised).
// ---------------------------------------------------------------------------

/** Distance the ghost's right-knee joint sits off the kneeLine anchor, along its normal (step 2 end). */
export const GHOST_KNEE_ON_THIGH_OFFSET_CM = 6;

const KF_READY: Pose = {
  // kneeling at the ghost spot, sitting back on the heels, hands on the thighs, facing +Z
  pelvis: [2, 29, -123],
  chest: [2, 57, -110],
  neck: [2, 79, -97],
  head: [2, 89, -92],
  rightShoulder: [-16, 70, -102],
  rightElbow: [-19, 48, -108],
  rightHand: [-10, 26, -100],
  leftShoulder: [20, 70, -102],
  leftElbow: [23, 48, -108],
  leftHand: [14, 26, -100],
  rightHip: [-7, 27, -124],
  rightKnee: [-9, 7, -90],
  rightAnkle: [-9, 5, -129],
  rightToe: [-9, 3, -146],
  leftHip: [11, 27, -124],
  leftKnee: [13, 7, -90],
  leftAnkle: [13, 5, -129],
  leftToe: [13, 3, -146],
};

const KF_GRIPS: Pose = {
  // knees shuffle in close (z -57/-62, between the partner's feet), tall kneel, torso leans far forward
  // over the partner's hips and twists: right shoulder reaches toward the collar, left shoulder stays
  // above-inside the raised right knee. Torso runs x ~-3 to clear that knee.
  // Arm stretch vs the dummy's 42.7 cm arm: right 1.20x, left 1.00x (was 1.83x on the right).
  // R hand on the collar, L hand pins the partner's right knee (pants grip).
  pelvis: [-2, 47, -49],
  chest: [-3, 49, -16],
  neck: [-2, 51, 6],
  head: [-3, 51, 17],
  rightShoulder: [-14, 46, 10],
  rightElbow: [-17.5, 37.5, 31],
  rightHand: [-5, 23, 52], // = ANCHORS.collar
  leftShoulder: [10, 54, -14],
  leftElbow: [30, 57, -27],
  leftHand: [16, 48.5, -35.5], // = ANCHORS.rightKneeGrip
  rightHip: [-8, 46, -50],
  rightKnee: [-6, 7, -57],
  rightAnkle: [-6, 5, -96],
  rightToe: [-6, 3, -113],
  leftHip: [6, 46, -52],
  leftKnee: [6, 7, -62],
  leftAnkle: [6, 5, -101],
  leftToe: [6, 3, -118],
};

const KF_STEP_IN: Pose = {
  // R knee lands on the partner's right thigh at the knee line; L knee stays on the mat; hips rise;
  // grips held with the upper body kept forward (right arm 1.34x, was 1.54x)
  pelvis: [1.5, 52, -51],
  chest: [-1, 55, -15],
  neck: [-1, 56, 8],
  head: [-2, 57, 19],
  rightShoulder: [-13, 51, 6],
  rightElbow: [-17, 41, 29],
  rightHand: [-5, 23, 52],
  leftShoulder: [11, 58, -11],
  leftElbow: [30, 59, -25],
  leftHand: [16, 48.5, -35.5],
  rightHip: [-6, 54, -46],
  rightKnee: [11.66, 44.08, -14.1], // = kneeLine + 6 * normal
  rightAnkle: [2, 24, -45],
  rightToe: [-2, 12, -60],
  leftHip: [9, 49, -56],
  leftKnee: [6, 7, -66],
  leftAnkle: [7, 5, -105],
  leftToe: [8, 3, -122],
};

const KF_SLICE: Pose = {
  // R knee slices across the thigh to the mat beside the partner's right hip; hips low and heavy;
  // L leg trails back straight; grips held
  pelvis: [30, 29, -50],
  chest: [38, 40, -18],
  neck: [30, 44, 7],
  head: [26, 46, 18],
  rightShoulder: [16, 42, -2],
  rightElbow: [6, 36, 20],
  rightHand: [-5, 23, 52],
  leftShoulder: [50, 42, 8],
  leftElbow: [38, 50, -14],
  leftHand: [16, 48.5, -35.5],
  rightHip: [25, 28, -46],
  rightKnee: [30, 7, -8], // = matLanding + knee radius up
  rightAnkle: [44, 5, -42],
  rightToe: [52, 3, -56],
  leftHip: [36, 30, -54],
  leftKnee: [37, 16, -94],
  leftAnkle: [38, 9, -133],
  leftToe: [38, 2, -148],
};

const KF_UNDERHOOK: Pose = {
  // R arm underhooks the far (left) arm, forearm across the chest; chest lowers;
  // L hand on the partner's right hip (no crossface)
  pelvis: [36, 24, -36],
  chest: [24, 34, -6],
  neck: [12, 32, 17],
  head: [4, 36, 26],
  rightShoulder: [1, 33, 0],
  rightElbow: [-8, 22, 30],
  rightHand: [-28, 7.5, 41.5], // = farArmUnderhook + (-5, -8, 4)
  leftShoulder: [33, 33, 16],
  leftElbow: [36, 18, 2],
  leftHand: [19, 13, -8],
  rightHip: [28, 24, -40],
  rightKnee: [30, 7, -8],
  rightAnkle: [44, 5, -42],
  rightToe: [52, 3, -56],
  leftHip: [44, 24, -32],
  leftKnee: [44, 9, -74],
  leftAnkle: [44, 6, -113],
  leftToe: [44, 2, -130],
};

const KF_FINISH: Pose = {
  // knee free; both knees on the mat at the partner's right side, facing -X; chest across the chest;
  // R underhook kept; L hand posts on the mat by the partner's right shoulder
  pelvis: [57, 42, 18],
  chest: [20, 34, 28],
  neck: [-4, 36, 38],
  head: [-15, 36, 42],
  rightShoulder: [6, 35, 16],
  rightElbow: [-10, 22, 26],
  rightHand: [-28, 7.5, 41.5],
  leftShoulder: [6, 35, 52],
  leftElbow: [24, 22, 56],
  leftHand: [30, 5, 50],
  rightHip: [56, 40, 10],
  rightKnee: [34, 7, 8],
  rightAnkle: [73, 5, 6],
  rightToe: [90, 2, 5],
  leftHip: [58, 40, 26],
  leftKnee: [36, 7, 26],
  leftAnkle: [75, 5, 28],
  leftToe: [92, 2, 29],
};

/** [ready, end of step 1, end of step 2, end of step 3, end of step 4, end of step 5] */
export const GHOST_KEYFRAMES: Pose[] = [KF_READY, KF_GRIPS, KF_STEP_IN, KF_SLICE, KF_UNDERHOOK, KF_FINISH];
