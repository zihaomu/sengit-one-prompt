// Third-person chase camera with dynamic FOV, lag, drift sway, roll and impact shake.
import * as THREE from 'three';
import { clamp, damp, lerp } from './utils.js';

export class ChaseCamera {
  constructor(camera, track) {
    this.camera = camera;
    this.track = track;
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.fov = 58;
    this.roll = 0;
    this.shakeEnergy = 0;
    this.menuT = 0;
    this.orbitAngle = 0;
    this.mode = 'menu';
    this._loc = { s: 0, lat: 0, i: 0, dist: 0 };
    this._tmp = {};
    this._lookTmp = {};
    camera.fov = 58;
    camera.near = 0.12;
    camera.far = 2300;
    camera.updateProjectionMatrix();
    // initialize to the menu establishing shot
    this.setupMenuCamera(0, true);
  }

  setupMenuCamera(time, snap = false) {
    const track = this.track;
    const sCam = track.L - 36 + Math.sin(time * 0.12) * 6.5;
    const p = track.pointAt(sCam, 6.4, 0, this._tmp);
    const target = track.pointAt(sCam + 54, -1.5, 0, this._lookTmp);
    const targetPos = new THREE.Vector3(p.x, 6.1 + Math.sin(time * 0.2) * 0.25, p.z);
    const targetLook = new THREE.Vector3(target.x, 2.2, target.z);
    if (snap) {
      this.pos.copy(targetPos);
      this.look.copy(targetLook);
      this.fov = 55;
      this.camera.fov = this.fov;
      this.camera.position.copy(this.pos);
      this.camera.lookAt(this.look);
      this.camera.updateProjectionMatrix();
    } else {
      this.pos.lerp(targetPos, 0.04);
      this.look.lerp(targetLook, 0.06);
    }
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
    this.camera.fov = damp(this.camera.fov, 55, 2, 0.016);
    this.camera.updateProjectionMatrix();
  }

  snapBehind(car) {
    const p = car.physics;
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    this.pos.set(p.pos.x - fx * 7.0, 3.0, p.pos.y - fz * 7.0);
    this.look.set(p.pos.x + fx * 4.0, 1.1, p.pos.y + fz * 4.0);
    this.fov = 58;
    this.roll = 0;
    this.shakeEnergy = 0;
    this.apply();
  }

  addShake(amount) {
    this.shakeEnergy = Math.min(1.8, this.shakeEnergy + amount);
  }

  // state: 'menu' | 'countdown' | 'race' | 'results' | 'pause'
  update(dt, car, opts = {}) {
    const { state = 'race', time = 0, nitro01 = 0, drift01 = 0, steer = 0, rumble = 0 } = opts;
    this.menuT = time;
    if (state === 'menu') {
      this.setupMenuCamera(time);
      return;
    }
    if (state === 'pause') return;

    this.camera.fov = this.fov;

    if (state === 'results') {
      // slow hero orbit around the stopped car while results show
      const p = car.physics;
      this.orbitAngle += dt * 0.32;
      const radius = 7.6;
      const tx = p.pos.x + Math.cos(this.orbitAngle) * radius;
      const tz = p.pos.y + Math.sin(this.orbitAngle) * radius;
      const ty = 3.3 + Math.sin(this.orbitAngle * 0.6) * 0.5;
      this.pos.lerp(new THREE.Vector3(tx, ty, tz), 1 - Math.exp(-3.0 * dt));
      this.look.lerp(new THREE.Vector3(p.pos.x, 1.0, p.pos.y), 1 - Math.exp(-5.0 * dt));
      this.fov = damp(this.fov, 60, 2, dt);
      this.apply();
      return;
    }

    const p = car.physics;
    const speed = p.speed();
    const speed01 = clamp(speed / 76, 0, 1);
    const racing = state === 'race';

    // dynamic FOV: widens with speed, nitro and drift
    const targetFov = 56 + speed01 * 15 + nitro01 * 11 + drift01 * 4.5 + (state === 'race' ? 0 : -4);
    this.fov = damp(this.fov, targetFov, 3.4, dt);
    this.camera.fov = this.fov;

    const yaw = p.yaw;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const rx = -Math.cos(yaw), rz = Math.sin(yaw);

    // chase distance grows with speed, shrinks slightly during nitro for extra thrust feel
    const dist = 6.9 + speed01 * 1.15 - nitro01 * 0.35;
    const height = 2.8 + speed01 * 0.35 + nitro01 * 0.1;
    const lateral = clamp(p.lateralSlip * 0.075, -1.25, 1.25) + clamp(p.yawRate * 0.18, -0.45, 0.45);

    const desiredX = p.pos.x - fx * dist + rx * lateral;
    const desiredZ = p.pos.y - fz * dist + rz * lateral;
    const desiredY = height;
    // keep the camera out of shopfronts: clamp to the road corridor
    const camLoc = this.track.locate(desiredX, desiredZ, this._loc);
    const maxCamLat = 12.35;
    let cx = desiredX, cz = desiredZ;
    if (Math.abs(camLoc.lat) > maxCamLat) {
      const over = Math.abs(camLoc.lat) - maxCamLat;
      const sign = Math.sign(camLoc.lat);
      cx -= this.track.rx[camLoc.i] * sign * over;
      cz -= this.track.rz[camLoc.i] * sign * over;
    }

    // positional lag gives a weighty PS2-era chase feel
    const posLambda = state === 'countdown' ? 5.5 : 7.2 + speed01 * 2.2;
    this.pos.x = damp(this.pos.x, cx, posLambda, dt);
    this.pos.y = damp(this.pos.y, desiredY, 5.0, dt);
    this.pos.z = damp(this.pos.z, cz, posLambda, dt);

    // look-ahead target
    const ahead = 4.2 + speed01 * 4.5;
    const lookX = p.pos.x + fx * ahead;
    const lookZ = p.pos.y + fz * ahead;
    const lookY = 1.12 + speed01 * 0.2;
    this.look.x = damp(this.look.x, lookX, 10.0, dt);
    this.look.y = damp(this.look.y, lookY, 8.0, dt);
    this.look.z = damp(this.look.z, lookZ, 10.0, dt);

    // roll from steering and drift
    const targetRoll = clamp(-steer * 0.07 * (0.35 + speed01) - p.yawRate * 0.025, -0.09, 0.09);
    this.roll = damp(this.roll, targetRoll, 4.5, dt);

    // shake energy decays; nitro causes constant buzz
    this.shakeEnergy *= Math.exp(-2.8 * dt);
    const nitroBuzz = nitro01 * 0.04;
    const speedBuzz = speed01 * 0.008;
    const amp = 0.006 + speedBuzz + nitroBuzz + rumble * 0.05 + this.shakeEnergy * 0.16;

    this.apply(amp, time);
  }

  apply(amp = 0, time = 0) {
    const cam = this.camera;
    cam.position.copy(this.pos);
    if (amp > 0) {
      const ax = Math.sin(time * 37.3) * 0.6 + Math.sin(time * 59.1 + 1.3) * 0.4;
      const ay = Math.sin(time * 43.7 + 0.7) * 0.6 + Math.sin(time * 71.9) * 0.35;
      const az = Math.sin(time * 31.9 + 2.1) * 0.5;
      cam.position.x += ax * amp;
      cam.position.y += ay * amp;
      cam.position.z += az * amp;
    }
    cam.lookAt(this.look);
    cam.rotateZ(this.roll + (amp > 0 ? Math.sin(time * 29.0) * amp * 0.06 : 0));
    cam.fov = this.fov;
    cam.updateProjectionMatrix();
  }
}
