// AI racers: physics car + livery visual + pure-pursuit lane-switching driver with traffic avoidance,
// nitro bursts and rubber-banding for close racing.
import * as THREE from 'three';
import { clamp, damp, wrapAngle, createRng } from './utils.js';
import { CarPhysics, CAR_CONST } from './physics.js';
import { CarVisual } from './models.js';

export const RIVAL_DEFS = [
  { id: 'raka', name: 'RAKA', number: '21', primary: '#1a6fd3', secondary: '#edf2f7', accent: '#ffd23f', decal: 'SENGIT RACING', sponsor: 'MOTOR JAYA', skill: 0.92, aggression: 0.85, lanePref: 'fast' },
  { id: 'dimas', name: 'DIMAS', number: '88', primary: '#d7aa3a', secondary: '#171d26', accent: '#ff5a1f', decal: 'SENGIT RACING', sponsor: 'KOPI SENOPATI', skill: 0.86, aggression: 0.7, lanePref: 'mid' },
  { id: 'sari', name: 'SARI', number: '13', primary: '#7a3aa0', secondary: '#f0e7d6', accent: '#37f1e1', decal: 'SENGIT RACING', sponsor: 'NUSANTARA ENERGI', skill: 0.8, aggression: 0.45, lanePref: 'fast' },
  { id: 'bima', name: 'BIMA', number: '54', primary: '#2f9a6e', secondary: '#f4eedf', accent: '#ffcf5a', decal: 'SENGIT RACING', sponsor: 'SENGIT EXPRESS', skill: 0.74, aggression: 0.6, lanePref: 'fast' },
  { id: 'nadia', name: 'NADIA', number: '36', primary: '#c93d3d', secondary: '#f5e8d8', accent: '#fff2d8', decal: 'SENGIT RACING', sponsor: 'MOTOR JAYA', skill: 0.68, aggression: 0.5, lanePref: 'fast' },
];

export const RACE_LANES = [-1.9, -5.5, -9.1];

export class Racer {
  constructor(opts) {
    this.id = opts.id;
    this.name = opts.name || 'PEMBALAP';
    this.number = opts.number || '00';
    this.isPlayer = !!opts.isPlayer;
    this.skill = opts.skill ?? 1;
    this.aggression = opts.aggression ?? 0.5;
    this.lanePref = opts.lanePref || 'mid';
    this.livery = opts.livery;
    this.physics = new CarPhysics({
      id: this.id,
      kind: this.isPlayer ? 'player' : 'rival',
      powerMul: this.isPlayer ? 1.0 : 0.93 + this.skill * 0.14,
      gripMul: this.isPlayer ? 1.0 : 0.96 + this.skill * 0.07,
      steerMul: this.isPlayer ? 1.0 : 0.94 + this.skill * 0.09,
    });
    this.physics.isRacer = true;
    this.visual = new CarVisual(this.livery, { lite: !this.isPlayer });
    this.progress = 0;
    this.prevS = 0;
    this.startProgress = 0;
    this.startOffset = -5.5;
    this.loc = { s: 0, lat: 0, i: 0, dist: 0 };
    this.finished = false;
    this.finishTime = null;
    this.lapTimes = [];
    this.lapStartTime = 0;
    this.rank = 1;
    this.prevRank = 1;
    this.nitroVis = 0;
    this.damageSmokeTimer = 0;
    this.ai = {
      lane: -5.5,
      homeLane: -5.5,
      targetOffset: -5.5,
      noiseLane: 0,
      noiseSteer: 0,
      phase: Math.random() * 10,
      nitroTimer: 0,
      nitroCooldown: 1.5,
      stuck: 0,
      evadeFlip: 0,
      hazardDodge: null,
    };
    if (!this.isPlayer) {
      const rng = createRng(this.number.charCodeAt(0) * 9173 + this.number.charCodeAt(1) * 31 + 7);
      this.ai.homeLane = this.lanePref === 'fast' ? -9.1 : this.lanePref === 'inner' ? -1.9 : -5.5;
      this.ai.noiseLane = rng.range(-0.12, 0.14);
      this.ai.noiseSteer = rng.range(0.008, 0.025);
      this.ai.phase = rng.range(0, Math.PI * 2);
      this.ai.nitroCooldown = rng.range(2, 9);
    }
    this._tgt = {};
  }

  resetToGrid(startProgress, offset, track) {
    this.startProgress = startProgress;
    this.startOffset = offset;
    this.progress = startProgress;
    const p = track.pointAt(track.wrapS(startProgress), offset, 0, {});
    this.physics.reset(p.x, p.z, p.yaw);
    this.prevS = track.wrapS(startProgress);
    this.loc = track.locate(p.x, p.z, this.loc);
    this.finished = false;
    this.finishTime = null;
    this.lapTimes = [];
    this.lapStartTime = 0;
    this.rank = 1;
    this.prevRank = 1;
    this.nitroVis = 0;
    this.damageSmokeTimer = 0;
    this.physics.nitroTanks = [100, 100];
    this.ai.lane = offset;
    this.ai.targetOffset = offset;
    this.ai.nitroTimer = 0;
    this.ai.stuck = 0;
    this.ai.laneTimer = 0;
    this.visual.group.position.set(p.x, 0, p.z);
    this.visual.group.rotation.y = p.yaw;
    this.visual.chassis.rotation.set(0, 0, 0);
  }

  refreshLoc(track) {
    if (!this.loc) this.loc = { s: 0, lat: 0, i: 0, dist: 0 };
    track.locate(this.physics.pos.x, this.physics.pos.y, this.loc);
    this.s = this.loc.s;
  }

  updateProgress(track) {
    const loc = track.locate(this.physics.pos.x, this.physics.pos.y, this.loc);
    let ds = track.relS(this.prevS, loc.s);
    // Clamp absurd deltas from respawn-like teleports
    if (Math.abs(ds) > 60) ds = 0;
    this.progress += ds;
    this.prevS = loc.s;
    this.s = loc.s;
  }

  syncVisual(dt, time) {
    const p = this.physics;
    const v = this.visual;
    v.group.position.set(p.pos.x, 0, p.pos.y);
    v.group.rotation.y = p.yaw;
    this.nitroVis = damp(this.nitroVis, p.nitroOn ? 1 : 0, 16, dt);
    v.updateVisual(dt, {
      speed: p.longSpeed,
      steer: p.steerAngle / CAR_CONST.steerMax,
      yawRate: p.yawRate,
      accelVisual: p.throttle * 9.5 - (p.brake > 0 ? 15 : 0) + (p.nitroOn ? 4 : 0),
      nitro01: this.nitroVis,
      braking: p.braking || (p.brake > 0.1),
      durability: p.durability,
      time,
    });
  }

  // ── AI driver ──
  computeInput(dt, ctx) {
    const p = this.physics;
    const track = ctx.track;
    const { racers, traffic, hazards, player, time } = ctx;
    if (p.locked) return { throttle: 0, brake: 1, steer: 0, handbrake: false, nitro: false };
    const loc = this.loc;
    const myS = loc.s;
    const myLat = loc.lat;
    const speed = p.speed();
    const myHalfL = p.halfL;
    const launchGrace = ctx.raceTime !== undefined && ctx.raceTime < 2.0;

    // ── blockers around us (look far ahead, plus a short rear window for merge safety) ──
    const blockers = [];
    const collect = (sPos, lat, speed, halfL, kind, ref) => {
      const dS = track.relS(myS, sPos);
      if (dS > -14 && dS < 150) blockers.push({ gap: dS, lat, speed, halfL, kind, ref });
    };
    for (const v of traffic.vehicles) {
      if (v.dir !== 1) continue;
      collect(v.s, v.offset, v.speed, v.halfL, 'traffic', v);
    }
    for (const h of hazards) collect(h.s, h.lat, 0, h.halfL, 'hazard', h);
    for (const r of racers) {
      if (r === this) continue;
      collect(r.loc.s, r.loc.lat, r.physics.speed(), r.physics.halfL, 'racer', r);
    }

    // ── lane scoring: time-to-collision based ──
    const laneCost = (cand) => {
      let score = Math.abs(cand - this.ai.homeLane) * 0.35;
      if (Math.abs(cand + 9.1) < 0.2 && Math.abs(track.curvatureAhead(myS + 4, 30)) > 0.017) score += 0.3;
      for (const b of blockers) {
        if (b.kind === 'hazard') continue; // hazards are dodged laterally, not treated as a lane blocker
        if (Math.abs(b.lat - cand) > 2.35) continue;
        const gap = b.gap - b.halfL - myHalfL; // bumper gap; negative = blocker behind
        const candIsCurrent = Math.abs(cand - this.ai.lane) < 0.2;
        if (b.kind === 'racer' && !candIsCurrent && Math.abs(gap) < 20) {
          // racing traffic: avoid merging into a lane already occupied by another racer close by
          score += 15 * (1 - Math.abs(gap) / 20) + 2;
        }
        if (b.kind === 'traffic' && gap > -0.2 && gap < 38) {
          // rush-hour traffic ahead is always worth overtaking, even when we are crawling behind it
          score += 5.0 * (1 - gap / 38);
        }
        if (gap < -0.2) {
          // merging in front of a close, faster vehicle is risky
          if (gap > -16 && b.speed > speed + 0.5) score += 6 * (1 + gap / 16);
          continue;
        }
        const closing = speed - b.speed;
        if (closing > 0.35) {
          const ttc = gap / closing;
          let pen;
          if (ttc < 0.8) pen = 90;
          else if (ttc < 1.6) pen = 36;
          else if (ttc < 2.6) pen = 17;
          else if (ttc < 3.8) pen = 8;
          else if (ttc < 5.5) pen = 2.6;
          else pen = 0.35;
          if (gap < 2.0) pen += 28;
          if (b.kind === 'hazard') pen *= 1.1;
          score += pen * (Math.abs(cand - this.ai.lane) < 0.2 ? 1.0 : 0.92);
        } else if (gap < 3.0) {
          score += 8;
        }
      }
      return score;
    };
    const hazardBlocks = (lane) => blockers.some((b) =>
      b.kind === 'hazard' && Math.abs(b.lat - lane) < 2.25 &&
      (b.gap - b.halfL - myHalfL) > -1 && (b.gap - b.halfL - myHalfL) < Math.max(75, speed * 3.0));
    let curCost = laneCost(this.ai.lane);
    let bestLane = this.ai.lane, bestScore = curCost;
    for (const cand of RACE_LANES) {
      const sc = laneCost(cand);
      if (sc < bestScore - 0.01) { bestScore = sc; bestLane = cand; }
    }
    let forcedSwitch = false;
    // how close is the nearest real threat in our current corridor?
    let urgent = false, nearestTtc = Infinity;
    for (const b of blockers) {
      const gap = b.gap - b.halfL - myHalfL;
      if (gap < -1.5 || gap > 30) continue;
      if (Math.abs(b.lat - myLat) > 2.2) continue;
      const closing = speed - b.speed;
      if (closing > 0.35) {
        const ttc = gap / closing;
        if (ttc < nearestTtc) nearestTtc = ttc;
        if (ttc < 1.3 || gap < 10) urgent = true;
      } else if (gap < 3.0) urgent = true;
    }
    const safeAlternative = bestScore < 16;
    if (!launchGrace && bestLane !== this.ai.lane && safeAlternative && ((urgent && bestScore < curCost - 0.08) || bestScore < curCost - 0.95)) {
      this.ai.lane = bestLane;
    }
    const laneRate = forcedSwitch ? 4.3 : urgent ? 4.8 : 1.7;

    // ── lateral dodge around roadside hazards in the fast lane ──
    let hazardDodge = null;
    let hazardGap = Infinity;
    if (this.ai.lane < -8.0) {
      const dodgeLook = Math.max(95, speed * 4.4 + 28);
      for (const h of hazards) {
        if (h.lat > -8.5) continue; // only roadside hazards intruding into the outer lane
        const dS = track.relS(myS, h.s);
        if (dS < -2) continue;
        const gap = dS - h.halfL - myHalfL;
        if (gap > -6 && gap < dodgeLook && gap < hazardGap) {
          hazardGap = gap;
          hazardDodge = clamp(h.lat + 2.85, -10.0, -0.9); // aim well inside to leave room for tracking lag
        }
      }
    }
    this.ai.hazardDodge = hazardDodge;
    if (hazardDodge !== null) {
      this.ai.targetOffset = damp(this.ai.targetOffset, hazardDodge, 3.8, dt);
    } else {
      this.ai.targetOffset = damp(this.ai.targetOffset, this.ai.lane + this.ai.noiseLane, laneRate, dt);
    }

    // emergency lateral nudge away from a vehicle right in front (only while closing in)
    let emergency = 0;
    for (const b of blockers) {
      if (b.kind === 'racer' && b.ref === this) continue;
      const gap = b.gap - b.halfL - myHalfL;
      const latDiff = b.lat - myLat;
      const closing = speed - b.speed;
      if (!launchGrace && gap > -1.5 && gap < 11 && Math.abs(latDiff) < 2.25 && (closing > 0.45 || gap < 3.0)) {
        const away = latDiff >= 0 ? -1 : 1;
        // while dodging a roadside hazard we must not be nudged back toward the kerb
        if (hazardDodge !== null && away < 0) continue;
        emergency = Math.max(emergency, (1 - Math.max(0, gap) / 11) * (1 - Math.abs(latDiff) / 2.25));
        this.ai.targetOffset += away * 3.1 * dt * (0.6 + emergency * 2.4);
        if (gap < 5.5) this.ai.targetOffset += away * 0.75 * dt * 8;
      }
    }
    const minOffset = hazardDodge !== null ? hazardDodge - 0.25 : -10.05;
    this.ai.targetOffset = clamp(this.ai.targetOffset, minOffset, -0.85);
    this.ai.evadeFlip = emergency;

    // ── pure-pursuit steering ──
    const look = 7.5 + speed * 0.45;
    const tgt = track.pointAt(myS + look, this.ai.targetOffset, 0, this._tgt);
    const desiredYaw = Math.atan2(tgt.x - p.pos.x, tgt.z - p.pos.y);
    const headingErr = wrapAngle(desiredYaw - p.yaw);
    // Inverse pure-pursuit: compute the yaw rate needed to arc onto the look-ahead point,
    // then divide by the car's current yaw-rate-per-steer response so cornering is accurate at any speed.
    const noise = Math.sin(time * 1.63 + this.ai.phase) * this.ai.noiseSteer;
    const aimErr = clamp(headingErr + noise * 0.12, -1.25, 1.25);
    let wantedYawRate = (2 * speed * Math.sin(aimErr)) / Math.max(4, look);
    wantedYawRate = clamp(wantedYawRate, -2.15, 2.15);
    const absLong = Math.abs(p.longSpeed);
    const yawSpeedFactor = CAR_CONST.yawGain / (1 + absLong * CAR_CONST.yawSpeedAtten);
    const yawPerInput = CAR_CONST.steerMax * p.steerMul * yawSpeedFactor * clamp(absLong / 5.5, 0.25, 1) * (p.longSpeed >= 0 ? 1 : -1);
    let steer = clamp(wantedYawRate / Math.max(0.06, Math.abs(yawPerInput)) * (yawPerInput >= 0 ? 1 : -1) - p.yawRate * 0.10, -1, 1);
    if (Math.abs(headingErr) > 0.75) steer = Math.sign(headingErr);

    // ── desired speed ──
    let topSpeed = (46.5 + this.skill * 9.0) * clamp(p.durabilityFactor(), 0.8, 1.04);
    const kappa = Math.max(0.00018, track.curvatureAhead(myS + 2, 60));
    const maxLatAccel = 14.0 + this.skill * 3.2;
    let vCorner = Math.sqrt(maxLatAccel / kappa);
    vCorner *= clamp(1 - (Math.abs(headingErr) - 0.28) * 1.25, 0.32, 1);
    let desired = Math.min(topSpeed, vCorner);

    // rubber band keeps the pack competitive with the player
    if (player) {
      const lead = this.progress - player.progress;
      if (lead < 0) desired *= 1 + clamp(-lead / 280, 0, 0.095);
      else desired *= 1 - clamp(lead / 480, 0, 0.06);
      // slight extra push when the player is far ahead, so rivals stay in the fight
      if (lead < -160) desired *= 1.06;
    }
    if (p.durability < 35) desired *= 0.82;

    // traffic/hazard/racer speed limits in our intended corridor
    let gapBrake = false;
    let nearestGap = Infinity;
    for (const b of blockers) {
      const latDiff = Math.abs(b.lat - this.ai.targetOffset);
      const lateralClear = b.kind === 'hazard' ? 1.8 : 2.25;
      if (latDiff > lateralClear) continue;
      const alongGap = b.gap - b.halfL - myHalfL;
      if (alongGap < 0) continue;
      if (alongGap < nearestGap) nearestGap = alongGap;
      const closing = speed - b.speed;
      if (alongGap < 26 && (closing > 0.3 || alongGap < 3.0)) {
        const limit = Math.max(0.5, b.speed + Math.max(0, alongGap - 3.8) * 0.52);
        if (limit < desired) desired = limit;
        if (alongGap < 5.2 && closing > 0.3) gapBrake = true;
      }
    }
    desired = Math.max(desired, 2.2);

    // nitro bursts on straighter sections when chasing or feeling aggressive
    let nitro = false;
    if (this.ai.nitroTimer > 0 && (p.nitroTanks[0] + p.nitroTanks[1]) > 0.5) {
      this.ai.nitroTimer -= dt;
      nitro = true;
    } else if (this.ai.nitroCooldown <= 0 && (p.nitroTanks[0] + p.nitroTanks[1]) > 26 && speed > 18) {
      const straight = track.curvatureAhead(myS + 6, 74) < 0.0065 && Math.abs(headingErr) < 0.16 && nearestGap > 24;
      const behindPlayer = player ? this.progress < player.progress - 1.5 : false;
      const randomAggro = this.aggression > 0.62 && Math.random() < dt * 0.22;
      if (straight && (behindPlayer || randomAggro)) {
        this.ai.nitroTimer = 1.1 + this.skill * 1.0;
        this.ai.nitroCooldown = 6.5 + Math.random() * 6.0;
        nitro = true;
      }
    }
    if (this.ai.nitroCooldown > 0) this.ai.nitroCooldown -= dt;

    // ── throttle / brake ──
    let throttle = 0, brake = 0;
    if (gapBrake) {
      throttle = 0; brake = clamp(0.72 + (5.2 - nearestGap) * 0.08, 0, 1);
    } else if (speed < desired - 0.6) {
      throttle = 1; brake = 0;
    } else if (speed > desired + 0.8) {
      throttle = 0; brake = clamp((speed - desired) * 0.17, 0.12, 1);
    } else {
      throttle = 0.32; brake = 0;
    }

    // stuck recovery (e.g. wedged against traffic after a collision)
    if (speed < 1.8) this.ai.stuck += dt; else this.ai.stuck = 0;
    if (this.ai.stuck > 2.9) {
      this.ai.stuck = 0;
      this.ai.targetOffset = damp(this.ai.targetOffset, this.ai.homeLane, 2.5, dt);
      throttle = 0.8; brake = 0; gapBrake = false;
    }

    // Rivals avoid handbrake drifting to stay reliable; natural slip still shows at hard corners.
    return { throttle, brake, steer, handbrake: false, nitro };
  }
}

export function buildRaceGrid() {
  // 6-car grid behind the finish line: rivals ahead, player on the back row.
  return [
    { progress: -4.0, offset: -9.1, rival: 0 },
    { progress: -4.0, offset: -5.5, rival: 1 },
    { progress: -11.0, offset: -9.1, rival: 2 },
    { progress: -11.0, offset: -5.5, rival: 3 },
    { progress: -18.0, offset: -9.1, rival: 4 },
    { progress: -18.5, offset: -5.5, rival: 'player' },
  ];
}
