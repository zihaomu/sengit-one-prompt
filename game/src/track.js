import * as THREE from 'three';
import { wrapAngle } from './utils.js';

// SENGIT circuit: fictional Senopati–Kemang–Sudirman loop, Jakarta Selatan.
// Hand-authored clockwise loop (x east, z south), ~1.98 km, all metres.
export const TRACK_POINTS = [
  [-40, -280], [100, -280], [230, -280], [330, -230], [380, -140], [360, -30],
  [300, 50], [280, 110], [200, 170], [100, 210], [0, 230], [-90, 190],
  [-160, 100], [-260, 80], [-340, 20], [-340, -80], [-280, -170], [-190, -250], [-100, -275],
];

export const ROAD = {
  halfWidth: 11.5,
  asphaltOuter: 11.55,
  curbOuter: 12.15,
  sidewalkOuter: 15.9,
  corridor: 11.0,
  raceLanes: [-1.9, -5.5, -9.1], // keep-left: racing lane group is on the left of travel direction (negative right-offset)
  oncomingLanes: [1.9, 5.5, 9.1],
  directionNames: ['SENOPATI', 'KEMANG RAYA', 'SUDIRMAN', 'SURYO', 'GLOBAL', 'TRUNOJOYO', 'WIJAYA', 'BRIGJEN'],
};

const CURVE_TENSION = 0.5;
const SAMPLE_STEP = 1.25;

export class Track {
  constructor(points = TRACK_POINTS) {
    const v3 = points.map(([x, z]) => new THREE.Vector3(x, 0, z));
    this.curve = new THREE.CatmullRomCurve3(v3, true, 'catmullrom', CURVE_TENSION);
    this.curve.arcLengthDivisions = 4000;
    this.length = this.curve.getLength();

    const raw = this.curve.getSpacedPoints(Math.max(80, Math.floor(this.length / SAMPLE_STEP)));
    // Closed curve returns a duplicate endpoint: drop it.
    if (raw.length > 1 && raw[0].distanceToSquared(raw[raw.length - 1]) < 1e-6) raw.pop();
    this.count = raw.length;
    this.L = this.curve.getLength();
    this.spacing = this.L / this.count;

    this.px = new Float64Array(this.count);
    this.pz = new Float64Array(this.count);
    this.tx = new Float64Array(this.count);
    this.tz = new Float64Array(this.count);
    this.rx = new Float64Array(this.count);
    this.rz = new Float64Array(this.count);
    this.yaw = new Float64Array(this.count);
    this.s = new Float64Array(this.count);
    this.kappa = new Float64Array(this.count);

    for (let i = 0; i < this.count; i++) {
      this.px[i] = raw[i].x;
      this.pz[i] = raw[i].z;
      this.s[i] = (i / this.count) * this.L;
    }
    for (let i = 0; i < this.count; i++) {
      const a = (i - 1 + this.count) % this.count;
      const b = (i + 1) % this.count;
      let dx = this.px[b] - this.px[a];
      let dz = this.pz[b] - this.pz[a];
      const len = Math.hypot(dx, dz) || 1;
      dx /= len; dz /= len;
      this.tx[i] = dx; this.tz[i] = dz;
      // right-hand vector of travel: R = (-T.z, T.x)
      this.rx[i] = -dz; this.rz[i] = dx;
      this.yaw[i] = Math.atan2(dx, dz);
    }
    // Signed curvature from tangent yaw change over ±2 samples, lightly smoothed.
    for (let i = 0; i < this.count; i++) {
      const a = (i - 2 + this.count) % this.count;
      const b = (i + 2) % this.count;
      this.kappa[i] = wrapAngle(this.yaw[b] - this.yaw[a]) / (4 * this.spacing);
    }
    const smoothed = new Float64Array(this.count);
    const span = 4;
    for (let i = 0; i < this.count; i++) {
      let sum = 0;
      for (let k = -span; k <= span; k++) sum += this.kappa[(i + k + this.count) % this.count];
      smoothed[i] = sum / (span * 2 + 1);
    }
    this.kappa = smoothed;
  }

  wrapS(s) {
    const L = this.L;
    return ((s % L) + L) % L;
  }

  // signed shortest difference from a to b on the loop
  relS(a, b) {
    let d = this.wrapS(b) - this.wrapS(a);
    if (d > this.L / 2) d -= this.L;
    if (d < -this.L / 2) d += this.L;
    return d;
  }

  idxAt(s) {
    const w = this.wrapS(s);
    return Math.floor((w / this.L) * this.count) % this.count;
  }

  // Interpolated frame at arc position s. Reuses `out` when provided.
  sample(s, out = {}) {
    const L = this.L, N = this.count;
    const w = this.wrapS(s);
    const f = (w / L) * N;
    const i0 = Math.floor(f) % N;
    const i1 = (i0 + 1) % N;
    const t = f - Math.floor(f);
    const x = this.px[i0] + (this.px[i1] - this.px[i0]) * t;
    const z = this.pz[i0] + (this.pz[i1] - this.pz[i0]) * t;
    let tx = this.tx[i0] + (this.tx[i1] - this.tx[i0]) * t;
    let tz = this.tz[i0] + (this.tz[i1] - this.tz[i0]) * t;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len; tz /= len;
    out.x = x; out.z = z; out.s = w;
    out.tx = tx; out.tz = tz;
    out.rx = -tz; out.rz = tx;
    out.yaw = Math.atan2(tx, tz);
    out.i0 = i0; out.i1 = i1; out.t = t;
    out.kappa = this.kappa[i0] + (this.kappa[i1] - this.kappa[i0]) * t;
    return out;
  }

  // Point at s with lateral offset along the right-hand vector (negative = left/race side).
  pointAt(s, lat = 0, y = 0, out = {}) {
    const sm = this.sample(s, out);
    out.x = sm.x + sm.rx * lat;
    out.z = sm.z + sm.rz * lat;
    out.y = y;
    return out;
  }

  // Robust nearest sample search: coarse global scan then local refinement.
  nearestIndex(x, z) {
    const N = this.count;
    let best = 0, bestD = Infinity;
    const stride = Math.max(4, Math.floor(N / 220));
    for (let i = 0; i < N; i += stride) {
      const dx = x - this.px[i], dz = z - this.pz[i];
      const d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = i; }
    }
    const win = Math.max(6, Math.ceil(stride * 1.5) + 4);
    let center = best;
    for (let k = -win; k <= win; k++) {
      const i = (center + k + N) % N;
      const dx = x - this.px[i], dz = z - this.pz[i];
      const d = dx * dx + dz * dz;
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  }

  // Returns nearest arc position s, signed lateral offset (right positive), distance to centreline.
  locate(x, z, out = {}) {
    const i = this.nearestIndex(x, z);
    const dx = x - this.px[i], dz = z - this.pz[i];
    const along = dx * this.tx[i] + dz * this.tz[i];
    const lat = dx * this.rx[i] + dz * this.rz[i];
    let s = this.s[i] + along;
    s = this.wrapS(s);
    out.i = i; out.s = s; out.lat = lat; out.dist = Math.hypot(dx, dz);
    return out;
  }

  // Curvature magnitude ahead: max |kappa| sampled over [s, s+dist].
  curvatureAhead(s, dist = 40) {
    let maxK = 0;
    const steps = 8;
    for (let k = 1; k <= steps; k++) {
      const i = this.idxAt(s + (dist * k) / steps);
      const ak = Math.abs(this.kappa[i]);
      if (ak > maxK) maxK = ak;
    }
    return maxK;
  }

  // Yaw change over a distance (used for AI steering prediction).
  yawDelta(s, dist) {
    const a = this.yaw[this.idxAt(s)];
    const b = this.yaw[this.idxAt(s + dist)];
    return wrapAngle(b - a);
  }
}
