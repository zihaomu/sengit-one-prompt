import { CarPhysics } from '../src/physics.js';
import { Track } from '../src/track.js';
import { wrapAngle } from '../src/utils.js';

const track = new Track();
const car = new CarPhysics();
const start = track.pointAt(80, -5.5);
car.reset(start.x, start.z, start.yaw);
const dt = 1/60;

function autoInput(mode='normal') {
  const loc = track.locate(car.pos.x, car.pos.y);
  const v = car.speed();
  const look = 7 + v * 0.42;
  const target = track.pointAt(loc.s + look, -5.5);
  const desiredYaw = Math.atan2(target.x - car.pos.x, target.z - car.pos.y);
  const err = wrapAngle(desiredYaw - car.yaw);
  // curvature-based speed target
  const kappa = track.curvatureAhead(loc.s, 50);
  const maxLat = 15.5;
  const vCorner = Math.sqrt(maxLat / Math.max(kappa, 1e-4));
  let steer = Math.max(-1, Math.min(1, err * 2.6 - car.yawRate * 0.18));
  let throttle = 1, brake = 0, handbrake = false;
  if (mode === 'nitro') throttle = 1;
  if (v > vCorner + 1.5) brake = Math.min(1, (v - vCorner) * 0.12 + 0.3);
  else if (v > vCorner) { throttle = 0; brake = 0.25; }
  return { throttle, brake, steer, handbrake, nitro: mode==='nitro' };
}
for (const mode of ['normal','nitro']) {
  car.reset(start.x, start.z, start.yaw);
  let t=0, maxKmh=0, t100=null, lapTimes=[], prevS=track.L;
  for (let i=0;i<60*120;i++){
    car.step(dt, autoInput(mode));
    const bx = car.enforceCorridor(track);
    const loc = track.locate(car.pos.x, car.pos.y);
    maxKmh = Math.max(maxKmh, car.speedKmh());
    if (t100===null && car.speedKmh()>=100) t100 = t;
    if (loc.s < prevS - track.L/2) lapTimes.push(t);
    prevS = loc.s;
    t += dt;
    if (lapTimes.length >= 2) break;
  }
  console.log(mode, 'max', maxKmh.toFixed(1),'km/h  t100', t100?.toFixed(2),'laps', lapTimes.map(x=>x.toFixed(2)).join(', '));
}

// cornering steady with steer=1 on open space: disable bounds and use large open area? just short samples
car.reset(start.x, start.z, start.yaw); car.vel.set(Math.sin(start.yaw)*30, Math.cos(start.yaw)*30);
for (let i=0;i<60*1.2;i++){ car.step(1/60,{ throttle: 0.6, steer: 1 }); }
console.log('corner 1.2s: speed', car.speedKmh().toFixed(0), 'yawRate', car.yawRate.toFixed(2), 'slip', (car.slipAngle*180/Math.PI).toFixed(1), 'deg radius', (car.speed()/Math.abs(car.yawRate)).toFixed(1));
// drift on a wide virtual area: place at s=120 offset 0 and handbrake left
const ds = track.pointAt(120, 0);
car.reset(ds.x, ds.z, ds.yaw); car.vel.set(Math.sin(ds.yaw)*42, Math.cos(ds.yaw)*42);
let maxSlip=0;
for (let i=0;i<60*1.1;i++){ car.step(1/60,{ throttle: 0.85, steer: 1, handbrake: true }); maxSlip=Math.max(maxSlip, Math.abs(car.slipAngle)); }
console.log('drift: speed', car.speedKmh().toFixed(0), 'maxSlip', (maxSlip*180/Math.PI).toFixed(1), 'deg yawRate', car.yawRate.toFixed(2), 'drifting', car.drifting);
for (let i=0;i<60*1.0;i++){ car.step(1/60,{ throttle: 0.85 }); }
console.log('recover: speed', car.speedKmh().toFixed(0), 'slip', (car.slipAngle*180/Math.PI).toFixed(1), 'yawRate', car.yawRate.toFixed(2));
