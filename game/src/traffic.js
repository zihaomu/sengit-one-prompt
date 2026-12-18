// Jakarta rush-hour traffic: Kenney Car Kit vehicles (CC0), procedural buses/angkots/motorcycles,
// car-following queues, spring-damped collision displacement and static hazards.
import * as THREE from 'three';
import { createRng, clamp } from './utils.js';
import {
  instantiateTemplate, buildIndonesianBusTemplates, buildAngkotTemplates, buildMotoTemplates,
} from './models.js';

const GLB_TYPES = ['sedan', 'suv', 'taxi', 'van', 'suv-luxury', 'truck', 'delivery', 'ambulance', 'garbage-truck', 'police'];
const GLB_WEIGHTS = [20, 18, 15, 12, 9, 9, 7, 4, 3, 3];

export const VEHICLE_MASS = {
  sedan: 2.6, suv: 2.8, 'suv-luxury': 2.8, taxi: 2.7, van: 3.2, truck: 6.0,
  delivery: 7.0, 'garbage-truck': 9.5, ambulance: 5.2, police: 2.9,
  bus: 11.0, angkot: 4.2, moto: 1.2,
};

export class TrafficSystem {
  constructor(scene, track, kenneyTemplates, opts = {}) {
    this.scene = scene;
    this.track = track;
    this.templates = kenneyTemplates;
    this.busTemplates = buildIndonesianBusTemplates();
    this.angkotTemplates = buildAngkotTemplates();
    this.motoTemplates = buildMotoTemplates();
    this.density = clamp(opts.density ?? 1.0, 0.5, 1.5);
    this.rng = createRng(7771);
    this.vehicles = [];
    this.hazards = [];
    this.lanes = new Map();
    this._tmp = {};
    this.time = 0.0;
    this._nextId = 1;
    this.castShadows = true;
    this.buildHazards(opts.hazardDefs || []);
    this.generate();
  }

  buildHazards(defs) {
    for (const h of defs || []) {
      const p = this.track.pointAt(h.s, h.lat, 0, {});
      this.hazards.push({
        id: `haz-${this.hazards.length}`,
        kind: 'covered-car',
        isStatic: true,
        isHazard: true,
        pos: new THREE.Vector2(p.x, p.z),
        vel: new THREE.Vector2(0, 0),
        yaw: p.yaw,
        halfW: h.halfW ?? 0.95,
        halfL: h.halfL ?? 2.3,
        mass: 100,
        s: h.s, lat: h.lat, offset: h.lat,
        speed: 0, dir: 1, halfW: h.halfW ?? 0.95, halfL: h.halfL ?? 2.3,
      });
    }
  }

  addLaneVehicle(template, dir, laneOffset, jitter, s, cruise, extra = {}) {
    const mesh = instantiateTemplate(template);
    if (!this.castShadows) mesh.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    this.scene.add(mesh);
    const mass = extra.mass ?? VEHICLE_MASS[template.type] ?? 3.0;
    const v = {
      id: this._nextId++, kind: template.type, template, mesh, dir,
      laneOffset, offset: laneOffset + jitter, baseLane: laneOffset,
      s: this.track.wrapS(s),
      cruise, speed: cruise * 0.85, targetSpeed: cruise,
      halfW: template.halfW, halfL: template.halfL, mass,
      isTraffic: true, isStatic: false,
      pos: new THREE.Vector2(0, 0), vel: new THREE.Vector2(0, 0),
      yaw: 0,
      disp: new THREE.Vector2(0, 0), dispVel: new THREE.Vector2(0, 0),
      phase: this.rng.range(0, Math.PI * 2),
      noiseAmp: this.rng.range(0.05, 0.15),
      follow: extra.follow !== false,
      hornCooldown: 0,
    };
    this.vehicles.push(v);
    const key = `${dir}|${laneOffset}`;
    if (!this.lanes.has(key)) this.lanes.set(key, []);
    this.lanes.get(key).push(v);
    return v;
  }

  pickGlb() {
    const total = GLB_WEIGHTS.reduce((a, b) => a + b, 0);
    let r = this.rng.next() * total;
    for (let i = 0; i < GLB_TYPES.length; i++) {
      r -= GLB_WEIGHTS[i];
      if (r <= 0) return this.templates[GLB_TYPES[i]];
    }
    return this.templates.sedan;
  }

  generate() {
    const L = this.track.L;
    const rng = this.rng;
    const d = this.density;
    // ── ordinary traffic per lane ──
    const laneDefs = [
      { dir: 1, off: -1.9, n: Math.round(15 * d), cruise: [3.1, 5.7] },
      { dir: 1, off: -5.5, n: Math.round(4 * d), cruise: [3.7, 6.6] },
      { dir: -1, off: 1.9, n: Math.round(12 * d), cruise: [7.2, 8.9] },
      { dir: -1, off: 5.5, n: Math.round(14 * d), cruise: [7.8, 9.5] },
      { dir: -1, off: 9.1, n: Math.round(11 * d), cruise: [8.3, 10.4] },
    ];
    for (const lane of laneDefs) {
      for (let i = 0; i < lane.n; i++) {
        const template = this.pickGlb();
        const s = (i + rng.range(0.06, 0.94)) * (L / lane.n) + rng.range(-2, 2);
        const cruise = rng.range(lane.cruise[0], lane.cruise[1]);
        const jitter = rng.range(-0.24, 0.24);
        this.addLaneVehicle(template, lane.dir, lane.off, jitter, s, cruise);
      }
    }

    // ── specials: city buses, angkots, motorcycles ──
    const busF1 = this.addLaneVehicle(this.busTemplates[0], 1, -1.9, -0.1, 0.115 * L, 4.4, { mass: VEHICLE_MASS.bus });
    const busF2 = this.addLaneVehicle(this.busTemplates[2], 1, -1.9, 0.12, 0.585 * L, 4.9, { mass: VEHICLE_MASS.bus });
    const busO = this.addLaneVehicle(this.busTemplates[1], -1, 5.5, 0.05, 0.37 * L, 7.4, { mass: VEHICLE_MASS.bus });
    const angF1 = this.addLaneVehicle(this.angkotTemplates[0], 1, -1.9, -0.2, 0.315 * L, 4.2, { mass: VEHICLE_MASS.angkot });
    const angF2 = this.addLaneVehicle(this.angkotTemplates[1], 1, -5.5, 0.25, 0.705 * L, 5.0, { mass: VEHICLE_MASS.angkot });
    const angO = this.addLaneVehicle(this.angkotTemplates[2], -1, 1.9, 0.1, 0.82 * L, 7.1, { mass: VEHICLE_MASS.angkot });

    const motoSpotsF = [
      [0.165, -1.9, -0.35], [0.235, -1.9, 0.32], [0.47, -1.9, 0.3], [0.635, -5.5, -0.3], [0.905, -5.5, -0.2],
    ];
    motoSpotsF.forEach(([frac, lane, jitter], i) => {
      this.addLaneVehicle(this.motoTemplates[i % this.motoTemplates.length], 1, lane, jitter, frac * L, rng.range(5.2, 7.0), { mass: VEHICLE_MASS.moto, follow: true });
    });
    const motoSpotsO = [
      [0.12, 1.9, 0.3], [0.31, 5.5, -0.35], [0.56, 9.1, 0.35], [0.77, 5.5, 0.25], [0.94, 1.9, -0.3],
    ];
    motoSpotsO.forEach(([frac, lane, jitter], i) => {
      this.addLaneVehicle(this.motoTemplates[(i + 2) % this.motoTemplates.length], -1, lane, jitter, frac * L, rng.range(9.0, 11.2), { mass: VEHICLE_MASS.moto, follow: true });
    });

    // Fix initial overlaps within each lane (push followers forward along travel direction).
    for (const group of this.lanes.values()) this.resolveLaneOverlaps(group);

    // initial placement pass
    this.update(0.0001);
  }

  resolveLaneOverlaps(group) {
    if (group.length < 2) return;
    const L = this.track.L;
    for (let pass = 0; pass < 6; pass++) {
      const arr = group.slice().sort((a, b) => {
        const ca = a.dir === 1 ? a.s : ((L - a.s) % L);
        const cb = b.dir === 1 ? b.s : ((L - b.s) % L);
        return ca - cb;
      });
      for (let i = 0; i < arr.length; i++) {
        const a = arr[i];
        const b = arr[(i + 1) % arr.length];
        const ca = a.dir === 1 ? a.s : ((L - a.s) % L);
        const cb = b.dir === 1 ? b.s : ((L - b.s) % L);
        let gap = cb - ca;
        if (gap <= 0) gap += L;
        const minGap = a.halfL + b.halfL + 2.2;
        if (gap < minGap) {
          const push = minGap - gap;
          let nb = (b.dir === 1 ? b.s + push : b.s - push);
          b.s = this.track.wrapS(nb);
        }
      }
    }
  }

  // Move traffic out of the starting grid area when a race begins.
  clearStartZone(playerProgress = -18.5) {
    const startS = this.track.wrapS(playerProgress);
    for (const v of this.vehicles) {
      if (v.dir !== 1) continue;
      const rel = this.track.relS(startS, v.s);
      if (rel > -18 && rel < 215) {
        v.s = this.track.wrapS(v.s + 260);
      }
    }
    for (const group of this.lanes.values()) this.resolveLaneOverlaps(group);
    this.update(0.0001);
  }

  update(dt) {
    this.time += dt;
    const track = this.track;
    const out = this._tmp;
    for (const [key, group] of this.lanes) {
      const n = group.length;
      for (let i = 0; i < n; i++) {
        const v = group[i];
        // desired cruise speed: stop-and-go rush-hour waver + small throttle jitter
        let desired = v.cruise * (0.88 + 0.12 * Math.sin(this.time * 0.27 + v.phase)) + Math.sin(this.time * 1.1 + v.phase * 2.1) * 0.35;
        if (desired < 0.7) desired = 0.7;

        // car-following: nearest leader ahead in the same lane
        if (v.follow) {
          let leader = null, minGap = Infinity;
          for (let j = 0; j < n; j++) {
            if (j === i) continue;
            const o = group[j];
            let gap = v.dir * track.relS(v.s, o.s);
            if (gap > 0 && gap < minGap) { minGap = gap; leader = o; }
          }
          if (leader) {
            const bumperGap = minGap - (v.halfL + leader.halfL);
            if (bumperGap < 6.5) {
              desired = Math.min(desired, leader.speed * 0.86 + Math.max(0, bumperGap) * 0.42);
            }
            if (bumperGap < 1.5) desired = Math.min(desired, Math.max(0, leader.speed - 1.2));
            if (bumperGap < 0.3) desired = 0;
          }
        }
        if (desired < 0) desired = 0;
        v.targetSpeed = desired;
        if (v.speed < desired) v.speed = Math.min(desired, v.speed + 2.2 * dt);
        else v.speed = Math.max(desired, v.speed - 7.0 * dt);

        v.s = track.wrapS(v.s + v.dir * v.speed * dt);

        // spring-damped displacement from collisions (semi-implicit Euler)
        const k = 3.4, c = 2.8;
        v.dispVel.x += (-k * v.disp.x - c * v.dispVel.x) * dt;
        v.dispVel.y += (-k * v.disp.y - c * v.dispVel.y) * dt;
        v.disp.x += v.dispVel.x * dt;
        v.disp.y += v.dispVel.y * dt;
        const dl = Math.hypot(v.disp.x, v.disp.y);
        if (dl > 3.2) { v.disp.x *= 3.2 / dl; v.disp.y *= 3.2 / dl; v.dispVel.multiplyScalar(0.5); }

        const smp = track.pointAt(v.s, v.offset, 0, out);
        v.pos.set(smp.x + v.disp.x, smp.z + v.disp.y);
        v.yaw = smp.yaw + (v.dir < 0 ? Math.PI : 0);
        const tx = smp.tx * v.dir, tz = smp.tz * v.dir;
        v.vel.set(tx * v.speed + v.dispVel.x, tz * v.speed + v.dispVel.y);

        v.mesh.position.set(v.pos.x, 0, v.pos.y);
        v.mesh.rotation.y = v.yaw;
      }
    }
  }

  // for debug / tests
  stats() {
    let fwd = 0, onc = 0;
    for (const v of this.vehicles) { if (v.dir === 1) fwd++; else onc++; }
    return { total: this.vehicles.length, forward: fwd, oncoming: onc, hazards: this.hazards.length };
  }
}
