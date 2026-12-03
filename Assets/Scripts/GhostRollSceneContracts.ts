/**
 * GhostRollSceneContracts.ts — plain TS constants (no scene access).
 *
 * Owns: the fixed SceneObject names (LEAF finds objects by these), marker ids,
 * phase names, asset paths and the log prefix. Every other GhostRoll module
 * imports from here instead of repeating string literals.
 * Must not: touch the scene, import a component, or hold state.
 */

export const LOG_PREFIX = "[GhostRoll]";

export const STEP_COUNT = 5;

/** Fixed SceneObject names (scene contract; bootstrap + LEAF rely on them). */
export const OBJ = {
  ROOT: "GhostRollRoot",
  PARTNER_FRAME: "PartnerFrame",
  PARTNER_DUMMY: "PartnerDummy",
  GHOST_FIGURE: "GhostFigure",
  STEP_MARKERS: "StepMarkers",
  MAT_FOCUS: "MatFocus",
  CARD_STATION: "CardStation",
  CARD_STAND: "CardStand",
  STEP_CARD_ROOT: "StepCardRoot",
  CONTROL_BAR_ROOT: "ControlBarRoot",
  BACK_BUTTON: "BackButton",
  NEXT_BUTTON: "NextButton",
  REPLAY_BUTTON: "ReplayButton",
  STEP_CARD_TITLE: "StepCardTitle",
  STEP_CARD_CUE: "StepCardCue",
  STEP_CARD_DOT: "StepCardDot",
  ARROW_ROOT: "GhostRollArrowRoot",
  OFFSCREEN_ARROW: "OffscreenArrow",
  AUDIO: "GhostRollAudio",
} as const;

/** The six contact-point markers, in display order. */
export const MARKER_IDS: string[] = [
  "collar",
  "rightKneeGrip",
  "kneeLine",
  "matLanding",
  "farArmUnderhook",
  "sideControl",
];

export const MARKER_OBJECT_PREFIX = "Marker_";

/** "collar" -> "Marker_collar" */
export function markerObjectName(id: string): string {
  return MARKER_OBJECT_PREFIX + id;
}

/** State-machine phases (GhostRollState owns transitions). */
export const PHASE = {
  ANCHORING: "anchoring",
  INTRO: "intro",
  PLAYING: "playing",
  FADING: "fading",
  DRILLING: "drilling",
} as const;

export type Phase = "anchoring" | "intro" | "playing" | "fading" | "drilling";

/** Labels the control bar's Next button shows (owned by the UI module; mirrored here for logs/tests). */
export const NEXT_LABEL = "Next";
export const RESTART_LABEL = "Restart";

/** Ghost contact-highlight children of GhostFigure: "GhostHighlight_<joint>" (rightHand, leftHand, rightKnee, pelvis). */
export const GHOST_HIGHLIGHT_PREFIX = "GhostHighlight_";

/** Floor sources reported by GhostRollMain.getFloorSource() ("pending" until anchored). */
export const FLOOR_SOURCE = {
  WORLDQUERY: "worldquery",
  FALLBACK: "fallback",
  PENDING: "pending",
} as const;

/** Ghost fade-in time at the start of each step's intro (plan: 0.3 s). */
export const GHOST_FADE_IN_SEC = 0.3;

/** Asset paths the scene contract depends on (wired by bootstrap, not requireAsset'd by these scripts). */
export const ASSET_PATHS = {
  CARD_STAND_GLB: "Assets/GeneratedMeshes/CardStand.glb",
  STEP_CHIME_WAV: "Assets/GeneratedSFX/StepChime.wav",
  BUTTON_TAP_WAV: "Assets/GeneratedSFX/ButtonTap.wav",
  DUMMY_MAT: "Assets/Materials/GhostRollDummy.mat",
  GHOST_MAT: "Assets/Materials/GhostRollGhost.mat",
  MARKER_MAT: "Assets/Materials/GhostRollMarker.mat",
} as const;
