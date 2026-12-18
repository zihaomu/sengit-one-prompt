// Arcade street-racing physics: PS2-era feel — strong acceleration, planted grip, easy powerslides,
// collision impulses and durability-driven damage.
import * as THREE from 'three';
import { ROAD } from './track.js';
import { clamp, lerp, damp, moveToward, wrapAngle } from './utils.js';

export const CAR_CONST = {
  mass: 1.0,
  halfW: 0.93,
  halfL: 2.16,
  baseMaxSpeed: 58,         // m/s ≈ 209 km/h
  nitroMaxSpeed: 74,        // m/s ≈ 266 km/h
  engineAccel: 16.5,
  nitroAccel: 9.5,
  brakePower: 29.0,
  reverseAccel: 8.0,
  reverseMax: 10.0,
  dragLin: 0.075,
  dragQuad: 0.00115,
  steerMax: 0.65,
  steerRate: 4.4,
  steerReturn: 5.2,
  grip: 8.8,
  gripHandbrake: 1.85,
  gripDriftAssist: 4.4,
  gripNitro: 9.4,
  yawGain: 1.86,
  yawSpeedAtten: 0.022,
  handbrakeYawBoost: 1.55,
  handbrakeDecel: 7.0,
  driftAssistStart: 31.0,  // m/s
  driftAssistFull: 52.0,
  corridor: ROAD.corridor,
  offRoadDecel: 14.0,
};

const GEAR_LIMITS = [0, 42, 80, 116, 150, 190, 235, 300]; // km/h upper limits per gear

export class CarPhysics {
  constructor(opts = {}) {
    this.opts = opts;
    this.mass = opts.mass ?? CAR_CONST.mass;
    this.halfW = opts.halfW ?? CAR_CONST.halfW;
    this.halfL = opts.halfL ?? CAR_CONST.halfL;
    this.isRacer = true;
    this.kind = opts.kind || 'player';
    this.id = opts.id || 'car';
    this.pos = new THREE.Vector2(0, 0);
    this.vel = new THREE.Vector2(0, 0);
    this.yaw = 0;
    this.yawRate = 0;
    this.steerAngle = 0;
    this.steerInput = 0;
    this.throttle = 0;
    this.brake = 0;
    this.handbrake = false;
    this.nitroOn = false;
    this.nitroTanks = [100, 100];
    this.durability = 100;
    this.totalDamage = 0;
    this.collisions = 0;
    this.drifting = false;
    this.slipAngle = 0;
    this.lateralSlip = 0;
    this.longSpeed = 0;
    this.braking = false;
    this.offRoad = false;
    this.locked = false;
    this.lastLoc = { s: 0, lat: 0, i: 0, dist: 0 };
    this.damageScars = 0;
    // tuning multipliers (rivals use slightly different grip/power)
    this.powerMul = opts.powerMul ?? 1;
    this.gripMul = opts.gripMul ?? 1;
    this.steerMul = opts.steerMul ?? 1;
  }

  reset(x, z, yaw) {
    this.pos.set(x, z);
    this.vel.set(0, 0);
    this.yaw = yaw;
    this.yawRate = 0;
    this.steerAngle = 0;
    this.steerInput = 0;
    this.throttle = 0; this.brake = 0; this.handbrake = false; this.nitroOn = false;
    this.drifting = false; this.slipAngle = 0; this.lateralSlip = 0; this.longSpeed = 0;
    this.durability = 100; this.totalDamage = 0; this.collisions = 0; this.damageScars = 0;
    this.offRoad = false;
    this.locked = false;
    this.nitroTanks = [100, 100];
  }

  speed() { return this.vel.length(); }
  speedKmh() { return this.speed() * 3.6; }

  durabilityFactor() {
    // Damaged cars lose top-end power and a bit of grip.
    const d = clamp(this.durability / 100, 0, 1);
    return 0.64 + 0.36 * d;
  }

  gearInfo() {
    const kmh = this.speedKmh();
    let gear = 1;
    for (let g = 1; g < GEAR_LIMITS.length; g++) {
      if (kmh > GEAR_LIMITS[g]) gear = g + 1;
      else break;
    }
    gear = clamp(gear, 1, 6);
    const lo = GEAR_LIMITS[gear - 1], hi = GEAR_LIMITS[gear];
    const rpm = clamp((kmh - lo) / (hi - lo), 0.05, 1);
    return { gear, rpm, kmh };
  }

  /**
   * Fixed-step physics update.
   * input: {throttle, brake, steer (+left), handbrake, nitro, locked}
   */
  step(dt, input) {
    dt = clamp(dt, 0.0001, 0.05);
    const locked = !!input.locked || this.locked;
    const throttle = locked ? 0 : clamp(input.throttle || 0, 0, 1);
    const brake = locked ? 1 : clamp(input.brake || 0, 0, 1);
    const steerIn = locked ? 0 : clamp(input.steer || 0, -1, 1);
    const handbrake = !locked && !!input.handbrake;
    const nitroReq = !locked && !!input.nitro;
    this.throttle = throttle; this.brake = brake; this.handbrake = handbrake;

    const durability = this.durabilityFactor();
    const nitroReady = nitroReq && (this.nitroTanks[0] + this.nitroTanks[1] > 1.0) && !locked;
    this.nitroOn = nitroReady;

    // wheel steering with smoothing
    const targetSteer = steerIn * CAR_CONST.steerMax * this.steerMul;
    if (steerIn !== 0) this.steerAngle = moveToward(this.steerAngle, targetSteer, CAR_CONST.steerRate * dt);
    else this.steerAngle = moveToward(this.steerAngle, 0, CAR_CONST.steerReturn * dt);
    this.steerInput = steerIn;

    const sinY = Math.sin(this.yaw), cosY = Math.cos(this.yaw);
    const fx = sinY, fz = cosY;
    const rx = -cosY, rz = sinY;
    let vLong = this.vel.x * fx + this.vel.y * fz;
    let vLat = this.vel.x * rx + this.vel.y * rz;

    const maxSpd = (nitroReady ? CAR_CONST.nitroMaxSpeed : CAR_CONST.baseMaxSpeed) * (0.74 + 0.26 * durability);
    const engineFactor = durability;

    let accel = 0;
    if (throttle > 0) {
      const x = clamp(Math.abs(vLong) / maxSpd, 0, 1);
      const power = CAR_CONST.engineAccel * engineFactor * (1 - 0.55 * x * x) * this.powerMul;
      accel += power * throttle;
      if (vLong < 0) accel += 20 * throttle; // reverse braking then forward
    }
    if (nitroReady) {
      const nx = clamp(vLong / CAR_CONST.nitroMaxSpeed, 0, 1);
      accel += CAR_CONST.nitroAccel * (1 - nx) * (1.08 - 0.22 * (1 - durability)) * this.powerMul;
    }
    this.braking = false;
    if (brake > 0 && !locked) {
      if (vLong > 0.6) {
        accel -= CAR_CONST.brakePower * brake * (0.82 + 0.18 * durability);
        this.braking = true;
      } else {
        // reverse gear
        accel -= CAR_CONST.reverseAccel * brake * clamp(1 + vLong / Math.abs(CAR_CONST.reverseMax), 0, 1);
      }
    } else if (locked) {
      // handbrake hold on the grid
      accel -= CAR_CONST.brakePower * 0.7 * clamp(vLong / 3, -1, 1);
    }
    if (handbrake) {
      accel -= CAR_CONST.handbrakeDecel * clamp(vLong / 2.5, -1, 1);
    }
    // drag
    accel -= CAR_CONST.dragLin * vLong + CAR_CONST.dragQuad * vLong * Math.abs(vLong);
    if (this.offRoad) accel -= CAR_CONST.offRoadDecel * clamp(vLong / 3, -1, 1);

    // integrate longitudinal speed
    vLong += accel * dt;
    // speed caps
    if (vLong > maxSpd) vLong = lerp(vLong, maxSpd, Math.min(1, dt * 5));
    if (vLong < -CAR_CONST.reverseMax) vLong = -CAR_CONST.reverseMax;

    // yaw rate target
    const absLong = Math.abs(vLong);
    const speedInfluence = clamp(absLong / 5.5, 0, 1);
    const direction = vLong >= 0 ? 1 : -1;
    let gain = CAR_CONST.yawGain / (1 + absLong * CAR_CONST.yawSpeedAtten);
    if (handbrake && absLong > 5) gain *= CAR_CONST.handbrakeYawBoost;
    // handbrake at very high speed: keep more yaw authority to swing the tail
    let targetYawRate = this.steerAngle * gain * speedInfluence * direction;
    // limit extreme yaw rates
    targetYawRate = clamp(targetYawRate, -2.45, 2.45);
    const yawResponse = handbrake ? 11.0 : 8.5;
    this.yawRate = damp(this.yawRate, targetYawRate, yawResponse, dt);

    // integrate yaw
    this.yaw = wrapAngle(this.yaw + this.yawRate * dt);

    // rebuild velocity in the new heading frame, then apply tire grip to lateral slip
    const newF = [Math.sin(this.yaw), Math.cos(this.yaw)];
    const newR = [-Math.cos(this.yaw), Math.sin(this.yaw)];
    // world velocity from old-frame longitudinal/lateral speed
    let wx = fx * vLong + rx * vLat;
    let wz = fz * vLong + rz * vLat;
    let longNew = wx * newF[0] + wz * newF[1];
    let latNew = wx * newR[0] + wz * newR[1];

    // tire grip: normal, drift-assist when flicking hard at speed, handbrake slide, nitro grip
    let gripRate = CAR_CONST.grip * this.gripMul;
    if (nitroReady) gripRate = CAR_CONST.gripNitro * this.gripMul;
    if (Math.abs(this.steerAngle) > CAR_CONST.steerMax * 0.82 && absLong > CAR_CONST.driftAssistStart) {
      const t = clamp((absLong - CAR_CONST.driftAssistStart) / (CAR_CONST.driftAssistFull - CAR_CONST.driftAssistStart), 0, 1);
      gripRate = lerp(gripRate, CAR_CONST.gripDriftAssist * this.gripMul, t * 0.5);
    }
    if (handbrake && absLong > 6) gripRate = CAR_CONST.gripHandbrake * this.gripMul;
    // low speed: very planted
    if (absLong < 4) gripRate = Math.max(gripRate, 12);
    const gripFactor = Math.exp(-gripRate * dt);
    latNew *= gripFactor;

    // extra scrub of lateral energy turns into a little longitudinal loss
    this.vel.set(newF[0] * longNew + newR[0] * latNew, newF[1] * longNew + newR[1] * latNew);
    this.longSpeed = longNew;
    this.lateralSlip = latNew;
    this.slipAngle = Math.atan2(latNew, Math.max(Math.abs(longNew), 0.6));
    this.drifting = absLong > 9 && Math.abs(latNew) > 3.2 && Math.abs(this.slipAngle) > 0.17;

    // integrate position
    this.pos.x += this.vel.x * dt;
    this.pos.y += this.vel.y * dt;
  }

  applyDamage(amount, scars = 1) {
    const a = Math.max(0, amount);
    this.totalDamage += a;
    this.durability = Math.max(0, this.durability - a);
    this.damageScars = Math.min(8, this.damageScars + scars);
  }

  repair(amount) {
    this.durability = Math.min(100, this.durability + amount);
  }

  // Keeps the car within the asphalt corridor and resolves curb scrapes.
  // Returns null or {hit, impact, side}.
  enforceCorridor(track, barrier = CAR_CONST.corridor) {
    const loc = track.locate(this.pos.x, this.pos.y, this.lastLoc);
    const abs = Math.abs(loc.lat);
    if (abs > barrier) {
      const sign = loc.lat >= 0 ? 1 : -1;
      const over = abs - barrier;
      const rx = track.rx[loc.i], rz = track.rz[loc.i];
      // push position back inside
      this.pos.x -= rx * sign * over;
      this.pos.y -= rz * sign * over;
      // kill outward velocity
      let vOut = (this.vel.x * rx + this.vel.y * rz) * sign;
      let hit = false, impact = 0;
      if (vOut > 0) {
        if (vOut > 1.1) { hit = true; impact = vOut; }
        this.vel.x -= rx * sign * vOut * 1.12;
        this.vel.y -= rz * sign * vOut * 1.12;
        // scrub some speed along the barrier
        this.vel.multiplyScalar(hit ? 0.93 : 0.985);
      }
      this.offRoad = abs > barrier + 0.0 ? false : this.offRoad;
      return { hit, impact, side: sign, lat: loc.lat };
    }
    return null;
  }
}

// ───────────────────────── OBB collision helpers ─────────────────────────
export function getOBB(body) {
  const c = bodyCenter(body, { x: 0, z: 0 });
  const s = Math.sin(body.yaw), co = Math.cos(body.yaw);
  return {
    cx: c.x, cz: c.z,
    fx: s, fz: co, rx: -co, rz: s,
    hw: body.halfW, hl: body.halfL,
  };
}

// All bodies store pos as {x, z} or THREE.Vector2 (x, y=z). Normalize:
function bodyCenter(body, out) {
  if (body.pos.isVector2) { out.x = body.pos.x; out.z = body.pos.y; }
  else { out.x = body.pos.x; out.z = body.pos.z ?? body.pos.y; }
  return out;
}

function bodyVel(body, out) {
  if (body.vel.isVector2) { out.x = body.vel.x; out.z = body.vel.y; }
  else { out.x = body.vel.x; out.z = body.vel.z ?? body.vel.y ?? 0; }
  return out;
}

/**
 * OBB SAT overlap test. Returns collision normal pointing from B towards A and penetration depth.
 */
export function obbOverlap(a, b) {
  const ca = bodyCenter(a, { x: 0, z: 0 });
  const cb = bodyCenter(b, { x: 0, z: 0 });
  const sa = Math.sin(a.yaw), caY = Math.cos(a.yaw);
  const sb = Math.sin(b.yaw), cbY = Math.cos(b.yaw);
  const axes = [
    { x: sa, z: caY }, { x: -caY, z: sa },
    { x: sb, z: cbY }, { x: -cbY, z: sb },
  ];
  const dx = ca.x - cb.x, dz = ca.z - cb.z;
  let best = Infinity, nx = 0, nz = 0;
  for (const ax of axes) {
    const l = Math.hypot(ax.x, ax.z);
    if (l < 1e-6) continue;
    const ux = ax.x / l, uz = ax.z / l;
    const ra = a.halfL * Math.abs(ux * sa + uz * caY) + a.halfW * Math.abs(ux * -caY + uz * sa);
    const rb = b.halfL * Math.abs(ux * sb + uz * cbY) + b.halfW * Math.abs(ux * -cbY + uz * sb);
    const dist = Math.abs(dx * ux + dz * uz);
    const overlap = ra + rb - dist;
    if (overlap <= 0) return null;
    if (overlap < best) {
      best = overlap;
      const sign = (dx * ux + dz * uz) >= 0 ? 1 : -1;
      nx = ux * sign; nz = uz * sign;
    }
  }
  return { nx, nz, depth: best };
}

/**
 * Resolve a collision between two vehicle bodies.
 * bodies may be racers (pos/vel Vector2), traffic ({pos:{x,z}, vel:{x,z}, disp, dispVel}) or static.
 * Returns event data or null.
 */
export function resolveCollision(a, b, opts = {}) {
  const hit = obbOverlap(a, b);
  if (!hit) return null;
  const { nx, nz, depth } = hit;
  const invA = a.invMass !== undefined ? a.invMass : (a.isStatic ? 0 : 1 / (a.mass || 1));
  const invB = b.invMass !== undefined ? b.invMass : (b.isStatic ? 0 : 1 / (b.mass || 1));
  const invSum = invA + invB || 1;
  const va = bodyVel(a, { x: 0, z: 0 });
  const vb = bodyVel(b, { x: 0, z: 0 });
  const relx = va.x - vb.x, relz = va.z - vb.z;
  const relN = relx * nx + relz * nz;
  const closing = -relN;
  const restitution = opts.restitution ?? 0.22;

  // positional correction
  const corr = depth * 0.82;
  applyPos(a, nx * corr * (invA / invSum), nz * corr * (invA / invSum));
  applyPos(b, -nx * corr * (invB / invSum), -nz * corr * (invB / invSum));

  let jn = 0;
  if (closing > 0) {
    jn = ((1 + restitution) * closing) / invSum;
    applyImpulse(a, nx * jn * invA, nz * jn * invA);
    applyImpulse(b, -nx * jn * invB, -nz * jn * invB);
  }
  return {
    nx, nz, depth, closing, jn,
    px: (bodyCenter(a, { x: 0, z: 0 }).x + bodyCenter(b, { x: 0, z: 0 }).x) * 0.5,
    pz: (bodyCenter(a, { x: 0, z: 0 }).z + bodyCenter(b, { x: 0, z: 0 }).z) * 0.5,
  };
}

function applyPos(body, dx, dz) {
  if (body.isTraffic) {
    // traffic is kinematic: displace its spring-damped visual/collision offset
    body.disp.x += dx; body.disp.y += dz;
  } else if (!body.isStatic) {
    if (body.pos.isVector2) { body.pos.x += dx; body.pos.y += dz; }
    else { body.pos.x += dx; body.pos.z += dz; }
  }
}

function applyImpulse(body, ix, iz) {
  if (body.isStatic) return;
  if (body.isTraffic) {
    body.dispVel.x += ix * 0.9;
    body.dispVel.y += iz * 0.9;
  } else if (body.vel.isVector2) {
    body.vel.x += ix; body.vel.y += iz;
  } else {
    body.vel.x += ix; if (body.vel.z !== undefined) body.vel.z += iz; else body.vel.y = (body.vel.y || 0) + iz;
  }
}

export { GEAR_LIMITS };
