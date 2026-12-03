// GhostRollBody.ts
// Owns: plain-TS MeshBuilder geometry helpers for Ghost Roll.
//   - BodyMesh: one mesh made of tapered capsules (bones) plus UV spheres, re-posed in place by setPose().
//   - buildRingMesh: a static torus in the local XZ plane (axis +Y), used for markers.
// Must NOT: declare a @component, create SceneObjects, touch materials, or allocate per vertex in the
// per-frame path (setPose overwrites one preallocated buffer and pushes it in bulk).

import { BoneDef, SphereDef, Pose, V3, JointName } from "./GhostRollTechnique";

const FLOATS_PER_VERT = 8; // position(3) + normal(3) + texture0(2)
const TWO_PI = Math.PI * 2;
const ZERO: V3 = [0, 0, 0];

function makeBuilder(): MeshBuilder {
  const builder = new MeshBuilder([
    { name: "position", components: 3 },
    { name: "normal", components: 3, normalized: true },
    { name: "texture0", components: 2 },
  ]);
  builder.topology = MeshTopology.Triangles;
  builder.indexType = MeshIndexType.UInt16;
  return builder;
}

/**
 * Appends triangle indices for a row-major grid of `rows` x `cols` vertices starting at `base`.
 * Convention: a column step moves CCW about the surface's "up" axis D (U -> W, with U x W = D) and a
 * row step moves along +D. Winding check at theta=0 (outward = U): column step ~ +W, row step ~ +D.
 *   (v00, v01, v11): W x (W + D) = W x D = U  -> outward, CCW from outside.
 *   (v00, v11, v10): (W + D) x D = W x D = U  -> outward, CCW from outside.
 * Pole check (poles=true): bottom pole row (-D): (v00, v11, v10) gives -D + tilt toward U -> outward;
 * top pole row (+D): (v00, v01, v11) gives +D + tilt toward U -> outward. The other triangle of each pole
 * quad has two coincident vertices (zero area) and is skipped.
 */
function pushGrid(idx: number[], base: number, rows: number, cols: number, poles: boolean): void {
  for (let k = 0; k < rows - 1; k++) {
    const bottomPole = poles && k === 0;
    const topPole = poles && k === rows - 2;
    for (let j = 0; j < cols - 1; j++) {
      const v00 = base + k * cols + j;
      const v01 = v00 + 1;
      const v10 = v00 + cols;
      const v11 = v10 + 1;
      if (!bottomPole) idx.push(v00, v01, v11);
      if (!topPole) idx.push(v00, v11, v10);
    }
  }
}

/** Shared lathe frame: U (0..2), W (3..5), D (6..8), right-handed with U x W = D. Reused, never reallocated. */
const frame: number[] = [0, 0, 0, 0, 0, 0, 0, 0, 0];

/** Fills `frame` for axis (dx,dy,dz). Degenerate axis (length < 1e-4) falls back to +Y. */
function setFrame(dx: number, dy: number, dz: number): void {
  let len = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (len < 1e-4) {
    dx = 0; dy = 1; dz = 0; len = 1;
  }
  dx /= len; dy /= len; dz /= len;
  // helper = |D.y| < 0.99 ? +Y : +X
  let hx = 0, hy = 1;
  const hz = 0;
  if (Math.abs(dy) >= 0.99) { hx = 1; hy = 0; }
  // U = normalize(helper x D)
  let ux = hy * dz - hz * dy;
  let uy = hz * dx - hx * dz;
  let uz = hx * dy - hy * dx;
  const ul = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
  ux /= ul; uy /= ul; uz /= ul;
  // W = D x U  (so U x W = D)
  frame[0] = ux; frame[1] = uy; frame[2] = uz;
  frame[3] = dy * uz - dz * uy;
  frame[4] = dz * ux - dx * uz;
  frame[5] = dx * uy - dy * ux;
  frame[6] = dx; frame[7] = dy; frame[8] = dz;
}

function jointPos(pose: Pose, name: JointName): V3 {
  const p = (pose as Partial<Pose>)[name];
  return p ? p : ZERO;
}

export class BodyMesh {
  private builder: MeshBuilder;
  private bones: BoneDef[];
  private spheres: SphereDef[];
  private cols: number;
  private capRows: number;
  private sphereRows: number;
  private cosT: number[] = [];
  private sinT: number[] = [];
  private uT: number[] = [];
  private aCos: number[] = []; // A hemisphere: phi from -PI/2 (pole) to 0 (equator)
  private aSin: number[] = [];
  private bCos: number[] = []; // B hemisphere: phi from 0 (equator) to +PI/2 (pole)
  private bSin: number[] = [];
  private sCos: number[] = []; // sphere: phi from -PI/2 to +PI/2
  private sSin: number[] = [];
  private vertexCount: number;
  private buf: number[];
  private idx: number[] = [];
  private uploaded = false;

  constructor(bones: BoneDef[], spheres: SphereDef[], radialSegments: number = 12, capRings: number = 4, sphereRings: number = 8) {
    this.builder = makeBuilder();
    this.bones = bones.slice();
    this.spheres = spheres.slice();
    const seg = Math.max(3, Math.floor(radialSegments));
    const cap = Math.max(1, Math.floor(capRings));
    const sr = Math.max(2, Math.floor(sphereRings));
    this.cols = seg + 1;
    this.capRows = cap + 1;
    this.sphereRows = sr + 1;

    for (let j = 0; j <= seg; j++) {
      const t = (j / seg) * TWO_PI;
      this.cosT.push(Math.cos(t));
      this.sinT.push(Math.sin(t));
      this.uT.push(j / seg);
    }
    for (let i = 0; i <= cap; i++) {
      const f = (i / cap) * (Math.PI / 2);
      this.aCos.push(Math.cos(f - Math.PI / 2));
      this.aSin.push(Math.sin(f - Math.PI / 2));
      this.bCos.push(Math.cos(f));
      this.bSin.push(Math.sin(f));
    }
    for (let i = 0; i <= sr; i++) {
      const f = -Math.PI / 2 + (i / sr) * Math.PI;
      this.sCos.push(Math.cos(f));
      this.sSin.push(Math.sin(f));
    }

    // Topology is fixed by the bone/sphere lists: build the index list once.
    const capsuleRows = this.capRows * 2;
    let base = 0;
    for (let b = 0; b < this.bones.length; b++) {
      pushGrid(this.idx, base, capsuleRows, this.cols, true);
      base += capsuleRows * this.cols;
    }
    for (let s = 0; s < this.spheres.length; s++) {
      pushGrid(this.idx, base, this.sphereRows, this.cols, true);
      base += this.sphereRows * this.cols;
    }
    this.vertexCount = base;
    if (this.vertexCount >= 65535) {
      print("[GhostRollBody] WARNING: " + this.vertexCount + " vertices exceeds UInt16 index range; lower the segment counts.");
    }
    this.buf = new Array<number>(this.vertexCount * FLOATS_PER_VERT).fill(0);
  }

  getMesh(): RenderMesh {
    return this.builder.getMesh();
  }

  getVertexCount(): number {
    return this.vertexCount;
  }

  /** Recomputes every vertex for `pose` into the reusable buffer, pushes it in bulk, then updateMesh(). */
  setPose(pose: Pose): void {
    let o = 0;
    const capsuleRows = this.capRows * 2;
    const vDen = capsuleRows - 1;
    for (let b = 0; b < this.bones.length; b++) {
      const bone = this.bones[b];
      const pa = jointPos(pose, bone.a);
      const pb = jointPos(pose, bone.b);
      setFrame(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]);
      for (let i = 0; i < this.capRows; i++) {
        o = this.writeRow(o, pa[0], pa[1], pa[2], bone.ra, this.aCos[i], this.aSin[i], i / vDen);
      }
      for (let i = 0; i < this.capRows; i++) {
        o = this.writeRow(o, pb[0], pb[1], pb[2], bone.rb, this.bCos[i], this.bSin[i], (this.capRows + i) / vDen);
      }
    }
    const sDen = this.sphereRows - 1;
    for (let s = 0; s < this.spheres.length; s++) {
      const sph = this.spheres[s];
      const c = jointPos(pose, sph.joint);
      setFrame(0, 1, 0);
      for (let i = 0; i < this.sphereRows; i++) {
        o = this.writeRow(o, c[0], c[1], c[2], sph.r, this.sCos[i], this.sSin[i], i / sDen);
      }
    }

    if (!this.uploaded) {
      this.builder.appendVerticesInterleaved(this.buf);
      this.builder.appendIndices(this.idx);
      this.uploaded = true;
    } else {
      this.builder.eraseVertices(0, this.builder.getVerticesCount());
      this.builder.appendVerticesInterleaved(this.buf);
    }
    this.builder.updateMesh();
  }

  /**
   * Writes one lathe row (cols verts) around centre (cx,cy,cz) using the current `frame`.
   * Normal n = cos(phi)*dir(theta) + sin(phi)*D (unit, since dir is a unit vector perpendicular to D);
   * position = centre + r*n. Returns the next buffer offset.
   */
  private writeRow(o: number, cx: number, cy: number, cz: number, r: number, cphi: number, sphi: number, v: number): number {
    const buf = this.buf;
    const ux = frame[0], uy = frame[1], uz = frame[2];
    const wx = frame[3], wy = frame[4], wz = frame[5];
    const dx = frame[6] * sphi, dy = frame[7] * sphi, dz = frame[8] * sphi;
    for (let j = 0; j < this.cols; j++) {
      const ct = this.cosT[j] * cphi;
      const st = this.sinT[j] * cphi;
      const nx = ct * ux + st * wx + dx;
      const ny = ct * uy + st * wy + dy;
      const nz = ct * uz + st * wz + dz;
      buf[o] = cx + r * nx;
      buf[o + 1] = cy + r * ny;
      buf[o + 2] = cz + r * nz;
      buf[o + 3] = nx;
      buf[o + 4] = ny;
      buf[o + 5] = nz;
      buf[o + 6] = this.uT[j];
      buf[o + 7] = v;
      o += FLOATS_PER_VERT;
    }
    return o;
  }
}

/**
 * Static torus centred at the origin in the local XZ plane (axis +Y). Outer diameter = diameterCm.
 * Layout: rows = tube angle beta (around the tube), cols = ring angle alpha (around +Y).
 * Ring direction e(alpha) = (sin a, 0, cos a); normal n = cos(b)*e + sin(b)*Y; P = R*e + rt*n.
 * Winding check (pushGrid pattern, no poles) at alpha=0:
 *   outer (b=0, n=+Z): col step +X, row step +Y -> X x (X+Y) = +Z, (X+Y) x Y = +Z  -> outward.
 *   inner (b=PI, n=-Z): col step +X, row step -Y -> X x (X-Y) = -Z                  -> outward.
 *   top (b=PI/2, n=+Y): col step +X, row step -Z -> X x (X-Z) = +Y                  -> outward.
 */
export function buildRingMesh(diameterCm: number, tubeDiameterCm: number, segments: number = 32, tubeSegments: number = 8): RenderMesh {
  const builder = makeBuilder();
  const seg = Math.max(3, Math.floor(segments));
  const tseg = Math.max(3, Math.floor(tubeSegments));
  const rt = Math.max(1e-3, tubeDiameterCm * 0.5);
  const R = Math.max(1e-3, diameterCm * 0.5 - rt);
  const verts: number[] = [];
  for (let j = 0; j <= tseg; j++) {
    const b = (j / tseg) * TWO_PI;
    const cb = Math.cos(b);
    const sb = Math.sin(b);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * TWO_PI;
      const ex = Math.sin(a);
      const ez = Math.cos(a);
      const nx = cb * ex;
      const ny = sb;
      const nz = cb * ez;
      verts.push(R * ex + rt * nx, rt * ny, R * ez + rt * nz, nx, ny, nz, i / seg, j / tseg);
    }
  }
  const idx: number[] = [];
  pushGrid(idx, 0, tseg + 1, seg + 1, false);
  builder.appendVerticesInterleaved(verts);
  builder.appendIndices(idx);
  builder.updateMesh();
  return builder.getMesh();
}
