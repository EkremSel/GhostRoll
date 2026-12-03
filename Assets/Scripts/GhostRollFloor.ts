/**
 * GhostRollFloor.ts - plain TS one-shot floor probe (no @component, no scene writes, no logging).
 *
 * Owns: the WorldQuery floor search GhostRollMain runs once before it anchors the content root.
 * It casts a fixed fan of camera-relative rays through the lower part of the current view from the
 * camera's current pose each frame: pitch rows from PITCH_TOP_DEG down to PITCH_BOTTOM_DEG, clamped to
 * just inside the camera's vertical half-FOV (hit tests return null outside the camera FOV, and Specs'
 * vertical FOV is narrow: ~18 deg half-angle in the preview), weighted toward the bottom edge where the
 * floor shows; yaw columns YAWS_DEG clamped inside the horizontal half-FOV; RAY_LENGTH_CM long. Each fan
 * direction has its own filtered HitTestSession, so the session's smoothing filter only ever sees one ray.
 *
 * Accepts hits whose normal . up >= NORMAL_UP_MIN and that lie >= MIN_DROP_CM below the eye.
 * floorY = the LOWEST accepted height confirmed by >= MIN_CLUSTER hits from >= 2 fan directions
 * within CLUSTER_CM, so table and sofa tops lose to the floor.
 * Finishes at TIMEOUT_SEC, or after MIN_SEC once every direction has answered at least once and the
 * lowest cluster holds >= EARLY_CLUSTER hits.
 *
 * Must not: touch the scene, hold @inputs, log (GhostRollMain logs the result), or leave sessions
 * running after finish().
 */

const DEG2RAD = Math.PI / 180;

export const FLOOR_PROBE = {
  TIMEOUT_SEC: 2.0,
  MIN_SEC: 1.0,
  RAY_LENGTH_CM: 600,
  MIN_DROP_CM: 30,
  NORMAL_UP_MIN: 0.9,
  CLUSTER_CM: 3,
  MIN_CLUSTER: 2,
  EARLY_CLUSTER: 4,
  RAYS_PER_FRAME: 5,
  PITCH_TOP_DEG: -8,
  PITCH_BOTTOM_DEG: -35,
  /** Row positions between top (0) and bottom (1): denser near the bottom edge of the view. */
  ROW_FRACTIONS: [0, 0.4, 0.65, 0.85, 1],
  /** Keep rays this far inside the view edge. */
  FOV_EDGE_MARGIN_DEG: 0.5,
  YAWS_DEG: [-12, 0, 12],
  MAX_SAMPLES: 600,
};

function fmt(v: vec3): string {
  return `${v.x.toFixed(1)},${v.y.toFixed(1)},${v.z.toFixed(1)}`;
}

export type FloorProbeSource = "worldquery" | "fallback";

export interface FloorProbeResult {
  source: FloorProbeSource;
  /** World Y of the floor (cm). The caller's fallbackY when source is "fallback". */
  y: number;
  /** Hits in the chosen cluster; for the fallback, the number of accepted (but unconfirmed) hits. */
  hits: number;
  /** Fan directions represented in the chosen cluster. */
  dirs: number;
  accepted: number;
  /** Lowest / highest accepted (horizontal, below-eye) hit height; NaN when none. */
  acceptedMinY: number;
  acceptedMaxY: number;
  returned: number;
  cast: number;
  rejectedNormal: number;
  rejectedHeight: number;
  elapsedSec: number;
  /** First rejected hit per pitch row ("pitch=<deg> p=(x,y,z) n=(x,y,z)") for the one-time diagnostic log line. */
  rejectedSamples: string[];
  /** Empty on success; why the probe fell back otherwise. */
  note: string;
}

/**
 * Fan angles for a camera with vertical FOV `fovRad` and `aspect` (width / height). Pitch rows run from
 * PITCH_TOP_DEG to the lower of PITCH_BOTTOM_DEG and just inside the bottom view edge; yaws are clamped
 * inside the horizontal half-FOV. Invalid FOV values keep the unclamped defaults.
 */
export function fanAngles(fovRad: number, aspect: number): { pitches: number[]; yaws: number[] } {
  const top = FLOOR_PROBE.PITCH_TOP_DEG;
  let bottom = FLOOR_PROBE.PITCH_BOTTOM_DEG;
  let yawMax = Infinity;
  if (Number.isFinite(fovRad) && fovRad > 0) {
    const vHalf = (fovRad / 2) / DEG2RAD;
    bottom = Math.max(bottom, -(vHalf - FLOOR_PROBE.FOV_EDGE_MARGIN_DEG));
    const a = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
    const hHalf = Math.atan(Math.tan(fovRad / 2) * a) / DEG2RAD;
    yawMax = Math.max(0, hHalf - 1);
  }
  if (bottom > top - 1) bottom = top - 1; // very narrow view: keep a 1 deg spread
  const pitches = FLOOR_PROBE.ROW_FRACTIONS.map((f) => top + (bottom - top) * f);
  const yaws = FLOOR_PROBE.YAWS_DEG.map((y) => Math.max(-yawMax, Math.min(yawMax, y)));
  return { pitches, yaws };
}

interface FanDir {
  index: number;
  local: vec3;
  session: HitTestSession | null;
  returned: number;
}

interface Sample {
  y: number;
  dir: number;
}

interface Cluster {
  count: number;
  dirs: number;
  mean: number;
}

export class FloorProbe {
  private dirs: FanDir[] = [];
  private samples: Sample[] = [];
  private started = false;
  private finished = false;
  private startTime = 0;
  private elapsed = 0;
  private cursor = 0;
  private cast = 0;
  private returned = 0;
  private rejectedNormal = 0;
  private rejectedHeight = 0;
  private pitches: number[] = [];
  private rejectedSamples: string[] = [];
  private sampledRows: { [row: number]: boolean } = {};
  private failure = "";

  /**
   * Creates and starts one filtered session per fan direction, sized to the camera's FOV (radians,
   * vertical) and aspect. False when WorldQuery is unavailable.
   */
  start(nowSec: number, fovRad: number, aspect: number): boolean {
    if (this.started) return this.failure === "";
    this.started = true;
    this.startTime = nowSec;

    let wq: WorldQueryModule | null = null;
    try {
      wq = require("LensStudio:WorldQueryModule") as WorldQueryModule;
    } catch (e) {
      this.failure = `WorldQueryModule unavailable (${e})`;
      return false;
    }
    if (!wq) {
      this.failure = "WorldQueryModule unavailable";
      return false;
    }

    const fan = fanAngles(fovRad, aspect);
    this.pitches = fan.pitches;
    try {
      for (const pitchDeg of fan.pitches) {
        for (const yawDeg of fan.yaws) {
          const p = pitchDeg * DEG2RAD;
          const y = yawDeg * DEG2RAD;
          // Camera-local: forward is -Z, +X right, +Y up; negative pitch points below forward.
          const local = new vec3(Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p));
          const options = HitTestSessionOptions.create();
          options.filter = true;
          const session = wq.createHitTestSessionWithOptions(options);
          session.start();
          this.dirs.push({ index: this.dirs.length, local, session, returned: 0 });
        }
      }
    } catch (e) {
      this.failure = `HitTestSession setup failed (${e})`;
      this.stopSessions();
      return false;
    }
    return true;
  }

  /** Casts the next RAYS_PER_FRAME fan rays from the camera's current pose. */
  update(nowSec: number, cameraTransform: Transform): void {
    if (!this.started || this.finished || this.failure !== "" || this.dirs.length === 0) return;
    this.elapsed = nowSec - this.startTime;
    const origin = cameraTransform.getWorldPosition();
    const rot = cameraTransform.getWorldRotation();
    const eyeY = origin.y;
    for (let i = 0; i < FLOOR_PROBE.RAYS_PER_FRAME; i++) {
      const d = this.dirs[this.cursor];
      this.cursor = (this.cursor + 1) % this.dirs.length;
      if (!d.session) continue;
      const end = origin.add(rot.multiplyVec3(d.local).uniformScale(FLOOR_PROBE.RAY_LENGTH_CM));
      this.cast++;
      try {
        d.session.hitTest(origin, end, (hit?: WorldQueryHitTestResult | null) => this.onHit(d, eyeY, hit));
      } catch (e) {
        this.failure = `hitTest failed (${e})`;
        return;
      }
    }
  }

  isDone(nowSec: number): boolean {
    if (this.finished || this.failure !== "") return true;
    if (!this.started) return false;
    this.elapsed = nowSec - this.startTime;
    if (this.elapsed >= FLOOR_PROBE.TIMEOUT_SEC) return true;
    if (this.elapsed < FLOOR_PROBE.MIN_SEC) return false;
    for (const d of this.dirs) {
      if (d.returned < 1) return false;
    }
    return this.lowestCluster().count >= FLOOR_PROBE.EARLY_CLUSTER;
  }

  /** Stops every session and resolves the floor (fallbackY when nothing qualified). Idempotent. */
  finish(nowSec: number, fallbackY: number): FloorProbeResult {
    if (!this.finished) {
      this.finished = true;
      if (this.started) this.elapsed = nowSec - this.startTime;
      this.stopSessions();
    }
    const c = this.lowestCluster();
    let minY = NaN;
    let maxY = NaN;
    for (const sm of this.samples) {
      if (Number.isNaN(minY) || sm.y < minY) minY = sm.y;
      if (Number.isNaN(maxY) || sm.y > maxY) maxY = sm.y;
    }
    const base = {
      accepted: this.samples.length,
      acceptedMinY: minY,
      acceptedMaxY: maxY,
      returned: this.returned,
      cast: this.cast,
      rejectedNormal: this.rejectedNormal,
      rejectedHeight: this.rejectedHeight,
      elapsedSec: this.elapsed,
      rejectedSamples: this.rejectedSamples.slice(),
    };
    if (c.count >= FLOOR_PROBE.MIN_CLUSTER) {
      return { source: "worldquery", y: c.mean, hits: c.count, dirs: c.dirs, note: "", ...base };
    }
    let note = this.failure;
    if (note === "") {
      note = this.returned === 0
        ? "no hit-test results returned"
        : this.samples.length === 0
          ? "no qualifying floor hits"
          : "floor hits not confirmed by 2 directions";
    }
    return { source: "fallback", y: fallbackY, hits: this.samples.length, dirs: 0, note, ...base };
  }

  // ---------------------------------------------------------------------------

  private onHit(d: FanDir, eyeY: number, hit?: WorldQueryHitTestResult | null): void {
    if (this.finished) return;
    d.returned++;
    this.returned++;
    if (!hit) return;
    const n = hit.normal;
    const p = hit.position;
    if (!n || !p) return;
    const len = Math.sqrt(n.x * n.x + n.y * n.y + n.z * n.z);
    if (!(len > 1e-6) || n.y / len < FLOOR_PROBE.NORMAL_UP_MIN) {
      this.rejectedNormal++;
      this.noteRejected(d, p, n);
      return;
    }
    if (!Number.isFinite(p.y) || p.y > eyeY - FLOOR_PROBE.MIN_DROP_CM) {
      this.rejectedHeight++;
      this.noteRejected(d, p, n);
      return;
    }
    if (this.samples.length < FLOOR_PROBE.MAX_SAMPLES) this.samples.push({ y: p.y, dir: d.index });
  }

  private noteRejected(d: FanDir, p: vec3, n: vec3): void {
    const row = Math.floor(d.index / FLOOR_PROBE.YAWS_DEG.length);
    if (this.sampledRows[row]) return;
    this.sampledRows[row] = true;
    const pitch = this.pitches[row];
    this.rejectedSamples.push(`pitch=${pitch !== undefined ? pitch.toFixed(1) : "?"} p=(${fmt(p)}) n=(${fmt(n)})`);
  }

  /** Lowest window [y, y + CLUSTER_CM] holding >= MIN_CLUSTER samples from >= 2 directions. */
  private lowestCluster(): Cluster {
    const s = this.samples.slice().sort((a, b) => a.y - b.y);
    for (let i = 0; i < s.length; i++) {
      let sum = 0;
      let count = 0;
      const seen: { [dir: number]: boolean } = {};
      let dirCount = 0;
      for (let j = i; j < s.length && s[j].y - s[i].y <= FLOOR_PROBE.CLUSTER_CM; j++) {
        sum += s[j].y;
        count++;
        if (!seen[s[j].dir]) {
          seen[s[j].dir] = true;
          dirCount++;
        }
      }
      if (count >= FLOOR_PROBE.MIN_CLUSTER && dirCount >= 2) return { count, dirs: dirCount, mean: sum / count };
    }
    return { count: 0, dirs: 0, mean: NaN };
  }

  private stopSessions(): void {
    for (const d of this.dirs) {
      if (!d.session) continue;
      try {
        d.session.stop();
      } catch (e) {
        // Stopping is best-effort; a session that failed to start has nothing to stop.
      }
      d.session = null;
    }
  }
}
