// Visual effects: drift smoke, nitro sparks, dust, warung steam, tire marks, speed-line overlay.
import * as THREE from 'three';
import { clamp, lerp } from './utils.js';

const PARTICLE_VERTEX = /* glsl */`
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  uniform float uScale;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aSize * uScale / max(0.6, -mv.z), 1.0, 220.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const PARTICLE_FRAGMENT = /* glsl */`
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    float soft = smoothstep(0.5, 0.04, d);
    if (soft <= 0.002) discard;
    gl_FragColor = vec4(vColor, vAlpha * soft);
  }
`;

class ParticlePool {
  constructor(scene, max, { additive = false, renderOrder = 6 } = {}) {
    this.max = max;
    this.items = [];
    this.positions = new Float32Array(max * 3);
    this.colors = new Float32Array(max * 3);
    this.sizes = new Float32Array(max);
    this.alphas = new Float32Array(max);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));
    geo.setDrawRange(0, 0);
    this.material = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 } },
      vertexShader: PARTICLE_VERTEX,
      fragmentShader: PARTICLE_FRAGMENT,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      toneMapped: false,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = renderOrder;
    scene.add(this.points);
    this.geometry = geo;
  }

  setScale(scale) {
    this.material.uniforms.uScale.value = scale;
  }

  /**
   * p: {x,y,z,vx,vy,vz,life,size0,size1,color:[r,g,b],alpha0,alpha1,drag,gravity,fadeIn,swirl}
   */
  spawn(p) {
    const item = {
      x: p.x, y: p.y, z: p.z,
      vx: p.vx || 0, vy: p.vy || 0, vz: p.vz || 0,
      life: 0, ttl: p.life ?? 1.0,
      size0: p.size0 ?? 0.5, size1: p.size1 ?? 1.2,
      color: p.color || [1, 1, 1],
      alpha0: p.alpha0 ?? 0.6, alpha1: p.alpha1 ?? 0,
      drag: p.drag ?? 1.3, gravity: p.gravity ?? 0,
      fadeIn: p.fadeIn ?? 0,
      swirl: p.swirl ?? 0,
    };
    if (this.items.length >= this.max) {
      // recycle the oldest particle (drop index 0)
      this.items.shift();
    }
    this.items.push(item);
  }

  update(dt) {
    const items = this.items;
    let w = 0;
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      p.life += dt;
      if (p.life >= p.ttl) continue;
      const t = p.life / p.ttl;
      const dragF = Math.exp(-p.drag * dt);
      p.vx *= dragF; p.vz *= dragF; p.vy = p.vy * dragF + p.gravity * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.swirl) {
        const a = p.swirl * dt;
        const nx = p.vx * Math.cos(a) - p.vz * Math.sin(a);
        const nz = p.vx * Math.sin(a) + p.vz * Math.cos(a);
        p.vx = nx; p.vz = nz;
      }
      if (p.y < 0.04) p.y = 0.04;
      let alpha = lerp(p.alpha0, p.alpha1, t);
      if (p.fadeIn > 0 && t < p.fadeIn) alpha *= t / p.fadeIn;
      const size = lerp(p.size0, p.size1, t);
      items[w] = p;
      this.positions[w * 3] = p.x; this.positions[w * 3 + 1] = p.y; this.positions[w * 3 + 2] = p.z;
      this.colors[w * 3] = p.color[0]; this.colors[w * 3 + 1] = p.color[1]; this.colors[w * 3 + 2] = p.color[2];
      this.sizes[w] = size;
      this.alphas[w] = alpha;
      w++;
    }
    items.length = w;
    this.geometry.setDrawRange(0, w);
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.aColor.needsUpdate = true;
    this.geometry.attributes.aSize.needsUpdate = true;
    this.geometry.attributes.aAlpha.needsUpdate = true;
  }

  clear() { this.items.length = 0; this.geometry.setDrawRange(0, 0); }
}

class SkidMarks {
  constructor(scene, max = 320) {
    this.max = max;
    this.cursor = 0;
    const geo = new THREE.PlaneGeometry(0.34, 0.86);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#07090c'), transparent: true, opacity: 0.58,
      depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < max; i++) this.mesh.setMatrixAt(i, zero);
    this.mesh.instanceMatrix.needsUpdate = true;
    scene.add(this.mesh);
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._s = new THREE.Vector3(1, 1, 1);
    this._axis = new THREE.Vector3(0, 1, 0);
  }

  add(x, z, yaw, width = 1, length = 1) {
    this._p.set(x, 0.028, z);
    this._q.setFromAxisAngle(this._axis, yaw);
    this._s.set(width, 1, length);
    this._m.compose(this._p, this._q, this._s);
    this.mesh.setMatrixAt(this.cursor, this._m);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.cursor = (this.cursor + 1) % this.max;
  }

  clear() {
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.max; i++) this.mesh.setMatrixAt(i, zero);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.cursor = 0;
  }
}

// 2D canvas speed streaks drawn over the WebGL scene (cheap and GPU-friendly).
export class SpeedLines {
  constructor(canvas, wrapEl) {
    this.canvas = canvas;
    this.wrap = wrapEl;
    this.ctx = canvas.getContext('2d');
    this.W = canvas.width; this.H = canvas.height;
    this.seeds = [];
    for (let i = 0; i < 86; i++) {
      this.seeds.push({
        angle: (i * 2.399963) % (Math.PI * 2) + Math.sin(i * 1.7) * 0.22,
        speed: 0.38 + ((i * 37) % 100) / 140,
        offset: ((i * 0.618033) % 1),
        len: 0.5 + ((i * 53) % 100) / 160,
        hue: i % 9 === 0 ? 1 : i % 13 === 0 ? 2 : 0,
      });
    }
  }

  draw(intensity, boost, drift, time) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.W, this.H);
    if (intensity <= 0.015) {
      this.wrap.style.opacity = '0';
      return;
    }
    this.wrap.style.opacity = String(clamp(0.35 + intensity * 0.65 + boost * 0.2, 0, 0.92));
    const cx = this.W * 0.5, cy = this.H * 0.48;
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const s of this.seeds) {
      const phase = (s.offset + time * (0.3 + intensity * 0.9) * s.speed) % 1;
      const speedR = phase * phase; // accelerate outward
      const r0 = 108 + speedR * 250;
      const r1 = r0 + (26 + 86 * phase) * (0.45 + intensity) * s.len + boost * 42;
      const aspectX = this.W / this.H;
      const x0 = cx + Math.cos(s.angle) * r0 * aspectX * 1.05;
      const y0 = cy + Math.sin(s.angle) * r0 * 0.92;
      const x1 = cx + Math.cos(s.angle) * r1 * aspectX * 1.05;
      const y1 = cy + Math.sin(s.angle) * r1 * 0.92;
      const edge = phase * (0.6 + intensity * 0.4);
      let alpha = (0.05 + intensity * 0.18) * edge * s.len;
      if (boost > 0.01) alpha += boost * 0.12 * edge * (0.5 + 0.5 * Math.sin(time * 30 + s.offset * 14));
      if (alpha < 0.008) continue;
      if (s.hue === 1 && boost > 0.05) ctx.strokeStyle = `rgba(90, 238, 255, ${alpha})`;
      else if (s.hue === 2 && boost > 0.05) ctx.strokeStyle = `rgba(255, 138, 46, ${alpha})`;
      else ctx.strokeStyle = drift > 0.2 ? `rgba(255, 220, 150, ${alpha})` : `rgba(238, 228, 210, ${alpha})`;
      ctx.lineWidth = 1.0 + phase * 1.6 + boost * 1.4;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
}

export class Effects {
  constructor(scene, camera, renderer) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    this.smoke = new ParticlePool(scene, 460, { additive: false, renderOrder: 6 });
    this.sparks = new ParticlePool(scene, 320, { additive: true, renderOrder: 7 });
    this.steam = new ParticlePool(scene, 200, { additive: false, renderOrder: 6 });
    this.skids = new SkidMarks(scene, 320);
    this.speedLines = new SpeedLines(document.getElementById('speedfx'), document.getElementById('speedfx-wrap'));
    this.steamPoints = [];
    this._steamTimers = [];
    this._t = 0;
    this._skidTimer = 0;
    this.setSteamPoints([]);
  }

  setSteamPoints(points) {
    this.steamPoints = points || [];
    this._steamTimers = this.steamPoints.map(() => Math.random());
  }

  updateScale() {
    const h = this.renderer.domElement.height;
    const p11 = this.camera.projectionMatrix.elements[5];
    const scale = h * 0.5 * p11;
    this.smoke.setScale(scale);
    this.sparks.setScale(scale);
    this.steam.setScale(scale);
  }

  update(dt) {
    this._t += dt;
    // ambient warung steam
    for (let i = 0; i < this.steamPoints.length; i++) {
      this._steamTimers[i] += dt * (this.steamPoints[i].rate || 4);
      while (this._steamTimers[i] >= 1) {
        this._steamTimers[i] -= 1;
        const p = this.steamPoints[i];
        this.steam.spawn({
          x: p.x + (Math.random() - 0.5) * 0.8, y: p.y, z: p.z + (Math.random() - 0.5) * 0.8,
          vx: (Math.random() - 0.5) * 0.22 + 0.08, vy: 0.55 + Math.random() * 0.5, vz: (Math.random() - 0.5) * 0.22,
          life: 2.3 + Math.random() * 1.2, size0: 0.35, size1: 1.8,
          color: [0.86, 0.82, 0.76], alpha0: 0.32, alpha1: 0, drag: 0.55, fadeIn: 0.18, swirl: 0.4,
        });
      }
    }
    this.updateScale();
    this.smoke.update(dt);
    this.sparks.update(dt);
    this.steam.update(dt);
  }

  // ── emitters ──
  driftSmoke(x, y, z, intensity, tint = [0.78, 0.74, 0.7]) {
    const life = 0.8 + Math.random() * 0.7;
    this.smoke.spawn({
      x, y, z,
      vx: (Math.random() - 0.5) * 1.4 - 0.2, vy: 0.4 + Math.random() * 0.7, vz: (Math.random() - 0.5) * 1.4,
      life, size0: 0.3, size1: 1.5 + intensity * 0.8,
      color: tint, alpha0: 0.42 * (0.6 + intensity * 0.5), alpha1: 0, drag: 1.1, fadeIn: 0.12, swirl: 0.6,
    });
  }

  exhaustPuff(x, y, z, headingX, headingZ, nitro, durability) {
    if (nitro) {
      const life = 0.25 + Math.random() * 0.3;
      this.sparks.spawn({
        x, y, z, vx: -headingX * (3 + Math.random() * 4) + (Math.random() - 0.5) * 2,
        vy: 0.1 + Math.random() * 0.6, vz: -headingZ * (3 + Math.random() * 4) + (Math.random() - 0.5) * 2,
        life, size0: 0.24, size1: 0.04,
        color: Math.random() < 0.65 ? [0.35, 0.9, 1.0] : [1.0, 0.55, 0.18],
        alpha0: 0.9, alpha1: 0, drag: 1.6, gravity: 0.4,
      });
    } else {
      const dark = durability < 45 ? 0.42 : 0.72;
      this.smoke.spawn({
        x, y, z, vx: -headingX * (0.8 + Math.random() * 1.2), vy: 0.25 + Math.random() * 0.35, vz: -headingZ * (0.8 + Math.random() * 1.2),
        life: 0.6 + Math.random() * 0.5, size0: 0.18, size1: 0.8 + (45 - Math.min(45, durability)) * 0.01,
        color: durability < 45 ? [dark * 0.8, dark * 0.75, dark * 0.7] : [0.72, 0.68, 0.64],
        alpha0: durability < 60 ? 0.38 : 0.2, alpha1: 0, drag: 1.4, fadeIn: 0.1,
      });
    }
  }

  damageSmoke(x, y, z, severity, headingX, headingZ) {
    if (Math.random() > 0.55) return;
    this.smoke.spawn({
      x, y, z, vx: -headingX * 1.1 + (Math.random() - 0.5) * 0.5, vy: 0.7 + Math.random() * 0.5, vz: -headingZ * 1.1 + (Math.random() - 0.5) * 0.5,
      life: 1.0 + Math.random() * 0.8, size0: 0.4, size1: 1.7 + severity * 1.2,
      color: [0.22, 0.2, 0.19], alpha0: 0.4 * severity, alpha1: 0, drag: 0.9, fadeIn: 0.1, swirl: 0.7,
    });
  }

  collisionBurst(x, z, energy, color = [1.0, 0.62, 0.25]) {
    const count = Math.min(34, 6 + Math.floor(energy * 0.9));
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 2.5 + Math.random() * (4 + energy * 0.45);
      this.sparks.spawn({
        x, y: 0.45 + Math.random() * 0.7, z,
        vx: Math.cos(a) * sp, vy: 1.0 + Math.random() * 4.2, vz: Math.sin(a) * sp,
        life: 0.35 + Math.random() * 0.55, size0: 0.16 + Math.random() * 0.26, size1: 0.03,
        color: Math.random() < 0.6 ? color : [1.0, 0.88, 0.55],
        alpha0: 0.95, alpha1: 0, drag: 1.3, gravity: -6.5,
      });
    }
    for (let i = 0; i < 6; i++) {
      this.dustBurst(x + (Math.random() - 0.5) * 1.5, 0.35, z + (Math.random() - 0.5) * 1.5, 1);
    }
  }

  dustBurst(x, y, z, strength = 1) {
    this.smoke.spawn({
      x, y, z, vx: (Math.random() - 0.5) * 2.2 * strength, vy: 0.5 + Math.random() * 0.8, vz: (Math.random() - 0.5) * 2.2 * strength,
      life: 0.8 + Math.random() * 0.8, size0: 0.35, size1: 1.5 * strength,
      color: [0.6, 0.54, 0.48], alpha0: 0.3, alpha1: 0, drag: 1.0, fadeIn: 0.1, swirl: 0.3,
    });
  }

  // continuous tire marks: call from the game while drifting
  emitSkids(dt, tires, yaw, intensity, track) {
    if (intensity < 0.35) return;
    this._skidTimer += dt;
    if (this._skidTimer < 0.035) return;
    this._skidTimer = 0;
    for (let i = 2; i < 4; i++) {
      this.skids.add(tires[i].x, tires[i].z, yaw, 0.92 + intensity * 0.16, 1.0);
    }
  }

  clearSkids() { this.skids.clear(); }

  renderSpeedLines(params) {
    this.speedLines.draw(params.intensity, params.boost, params.drift, params.time);
  }
}
