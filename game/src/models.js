// Vehicle modelling: custom livery hero/rival cars, Kenney CC0 traffic templates, and
// procedural Indonesian buses, angkots and motorcycles.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import {
  createSideDecalTexture, createHoodDecalTexture, createPlateTexture, createGlowTexture,
  createShopSignTexture, createScratchTexture,
} from './textures.js';
import { createRng, makeCanvas, canvasTexture } from './utils.js';

// ───────────────────────── generic merge helpers ─────────────────────────
function partOf(geo, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
  const g = geo.clone();
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(pos[0], pos[1], pos[2]),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2])),
    new THREE.Vector3(scale[0], scale[1], scale[2]),
  );
  g.applyMatrix4(m);
  return g;
}

function mergeGeos(geos) {
  const normalized = geos.map((g) => {
    let h = g;
    if (h.index) h = h.toNonIndexed();
    for (const name of Object.keys(h.attributes)) {
      if (!['position', 'normal', 'uv'].includes(name)) h.deleteAttribute(name);
    }
    return h;
  });
  const merged = BufferGeometryUtils.mergeGeometries(normalized);
  normalized.forEach((g) => g.dispose());
  if (!merged) throw new Error('mergeGeos failed');
  return merged;
}

function mergedMesh(geos, material) {
  const merged = mergeGeos(geos);
  geos.forEach((g) => { if (!g.disposed) { try { g.dispose(); } catch (e) {} } });
  const mesh = new THREE.Mesh(merged, material);
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  return mesh;
}

function box(w, h, d) { return new THREE.BoxGeometry(w, h, d); }
function geoRounded(w, h, d, seg = 3, r = 0.1) { return new RoundedBoxGeometry(w, h, d, seg, r); }

const matCache = new Map();
function stdMat(color, roughness = 0.6, metalness = 0.1, extra = {}) {
  return new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness, metalness, envMapIntensity: 0.6, ...extra });
}
function basicMat(color, extra = {}) {
  return new THREE.MeshBasicMaterial({ color: new THREE.Color(color), toneMapped: false, ...extra });
}

// ───────────────────────── Kenney Car Kit traffic templates ─────────────────────────
export const KENNEY_DIMS = {
  taxi: { length: 4.35, width: 1.92, height: 2.0 },
  suv: { length: 4.5, width: 1.95, height: 2.1 },
  'suv-luxury': { length: 4.65, width: 1.96, height: 2.05 },
  sedan: { length: 4.4, width: 1.9, height: 1.9 },
  van: { length: 4.85, width: 2.0, height: 2.2 },
  truck: { length: 5.4, width: 2.15, height: 2.4 },
  delivery: { length: 5.8, width: 2.2, height: 2.7 },
  'garbage-truck': { length: 6.3, width: 2.3, height: 3.0 },
  ambulance: { length: 5.6, width: 2.2, height: 2.7 },
  police: { length: 4.6, width: 1.95, height: 2.05 },
  race: { length: 4.5, width: 1.95, height: 1.8 },
};

export function prepareKenneyTemplates(rawModels, dimsMap = KENNEY_DIMS) {
  const out = {};
  for (const [name, scene] of Object.entries(rawModels)) {
    const dims = dimsMap[name];
    if (!dims) continue;
    scene.updateMatrixWorld(true);
    const box3 = new THREE.Box3().setFromObject(scene);
    const size = box3.getSize(new THREE.Vector3());
    const center = box3.getCenter(new THREE.Vector3());
    const sx = dims.width / (size.x || 1);
    const sy = dims.height / (size.y || 1);
    const sz = dims.length / (size.z || 1);

    // group meshes by material so we can merge into one geometry per material
    const groups = new Map();
    scene.traverse((o) => {
      if (!o.isMesh) return;
      let g = o.geometry.clone();
      if (g.index) g = g.toNonIndexed();
      for (const name of Object.keys(g.attributes)) {
        if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
      }
      g.applyMatrix4(o.matrixWorld);
      // normalize: center x/z, ground at y=0, then non-uniform scale to target proportions
      const m = new THREE.Matrix4().makeTranslation(-center.x, -box3.min.y, -center.z);
      g.applyMatrix4(m);
      const s = new THREE.Matrix4().makeScale(sx, sy, sz);
      g.applyMatrix4(s);
      const mat = o.material;
      const key = mat.uuid;
      if (!groups.has(key)) groups.set(key, { material: mat, geos: [] });
      groups.get(key).geos.push(g);
    });

    const parts = [];
    for (const { material, geos } of groups.values()) {
      const merged = BufferGeometryUtils.mergeGeometries(geos);
      geos.forEach((g) => g.dispose());
      if (!merged) continue;
      material.roughness = 0.52;
      material.metalness = 0.1;
      material.envMapIntensity = 0.8;
      parts.push({ geometry: merged, material });
    }
    out[name] = {
      type: name,
      parts,
      length: dims.length, width: dims.width, height: dims.height,
      halfL: dims.length / 2, halfW: dims.width / 2,
    };
  }
  return out;
}

export function instantiateTemplate(template) {
  const g = new THREE.Group();
  for (const p of template.parts) {
    const m = new THREE.Mesh(p.geometry, p.material);
    m.castShadow = true;
    m.receiveShadow = false;
    g.add(m);
  }
  if (template.signMesh) {
    const s = template.signMesh.clone();
    s.castShadow = false;
    g.add(s);
  }
  g.userData.template = template;
  return g;
}

// ───────────────────────── procedural Indonesian traffic ─────────────────────────
function makeSignCanvas(lines, bg, fg, accent, W = 512, H = 128) {
  const canvas = makeCanvas(W, H);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = accent; ctx.fillRect(0, 0, W, 9); ctx.fillRect(0, H - 9, W, 9);
  ctx.strokeStyle = accent; ctx.lineWidth = 3; ctx.strokeRect(9, 12, W - 18, H - 24);
  ctx.fillStyle = fg;
  ctx.font = `700 ${Math.floor(H * 0.56)}px "Bebas Neue", Impact, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(lines, W / 2, H / 2 + 1);
  return canvasTexture(canvas, { anisotropy: 4 });
}

let busTemplates = null;
export function buildIndonesianBusTemplates() {
  if (busTemplates) return busTemplates;
  const rng = createRng(99);
  const variants = [
    { body: '#e26419', stripe: '#fff1db', accent: '#1554a3', sign: 'BUS KOTA 1 · BLOK M', signBg: '#1554a3' },
    { body: '#c83d2b', stripe: '#f5ebd8', accent: '#f0b23a', sign: 'BUS KOTA 6 · KEMANG', signBg: '#7a1e24' },
    { body: '#1f5f95', stripe: '#f1f0e2', accent: '#ffb640', sign: 'BUS KOTA 3 · SENOPATI', signBg: '#112c50' },
  ];
  const templates = [];
  for (const v of variants) {
    const bodyMat = stdMat(v.body, 0.45, 0.22, { envMapIntensity: 0.7 });
    const glassMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color('#101a25'), roughness: 0.12, metalness: 0.55, envMapIntensity: 1.35, clearcoat: 0.8, clearcoatRoughness: 0.05 });
    const trimMat = stdMat('#222a34', 0.55, 0.5);
    const tireMat = stdMat('#15171c', 0.85, 0.05);
    const lightMat = basicMat('#ffe9b0');
    const tailMat = basicMat('#ff4630');
    const accentMat = stdMat(v.stripe, 0.6, 0.15);

    const L = 11.4, Wd = 2.55, H = 3.0;
    const bodyGeos = [
      partOf(box(Wd, 2.0, L), [0, 1.62, 0]),
      partOf(box(Wd - 0.16, 0.55, L - 0.5), [0, 0.66, 0]),
      partOf(box(Wd - 0.3, 0.28, L - 1.4), [0, 2.75, 0]),
      partOf(box(Wd + 0.02, 2.02, 0.35), [0, 1.62, L / 2 + 0.1]),
      partOf(box(Wd + 0.02, 2.02, 0.25), [0, 1.62, -L / 2 - 0.05]),
    ];
    const stripeGeos = [
      partOf(box(Wd + 0.03, 0.34, 0.06), [0, 1.2, L / 2 + 0.31]),
      partOf(box(0.06, 0.28, L - 0.4), [Wd / 2 + 0.01, 1.22, 0]),
      partOf(box(0.06, 0.28, L - 0.4), [-Wd / 2 - 0.01, 1.22, 0]),
    ];
    const glassGeos = [
      // side window band (both sides) + windscreen + rear window
      partOf(box(0.04, 0.92, L - 2.1), [Wd / 2 + 0.005, 1.86, -0.15]),
      partOf(box(0.04, 0.92, L - 2.1), [-Wd / 2 - 0.005, 1.86, -0.15]),
      partOf(box(Wd - 0.32, 0.9, 0.05), [0, 1.86, L / 2 + 0.285]),
      partOf(box(Wd - 0.42, 0.6, 0.05), [0, 2.1, -L / 2 - 0.14]),
    ];
    const trimGeos = [];
    for (const x of [-1, 1]) for (const z of [-3.8, 0.2, 4.0]) trimGeos.push(partOf(new THREE.CylinderGeometry(0.52, 0.52, 0.26, 14).rotateZ(Math.PI / 2), [x * (Wd / 2 - 0.15), 0.52, z]));
    trimGeos.push(partOf(box(2.2, 0.26, 0.3), [0, 0.36, L / 2 + 0.28]));
    trimGeos.push(partOf(box(2.2, 0.26, 0.3), [0, 0.36, -L / 2 - 0.2]));
    const headGeos = [
      partOf(box(0.34, 0.2, 0.06), [0.85, 1.42, L / 2 + 0.34]),
      partOf(box(0.34, 0.2, 0.06), [-0.85, 1.42, L / 2 + 0.34]),
    ];
    const tailGeos = [
      partOf(box(0.34, 0.22, 0.06), [0.9, 1.5, -L / 2 - 0.19]),
      partOf(box(0.34, 0.22, 0.06), [-0.9, 1.5, -L / 2 - 0.19]),
      partOf(box(0.5, 0.22, 0.06), [0, 1.8, -L / 2 - 0.19]),
    ];
    const parts = [
      { geometry: mergeGeos(bodyGeos), material: bodyMat },
      { geometry: mergeGeos(stripeGeos), material: accentMat },
      { geometry: mergeGeos(glassGeos), material: glassMat },
      { geometry: mergeGeos(trimGeos), material: trimMat },
      { geometry: mergeGeos(headGeos), material: lightMat },
      { geometry: mergeGeos(tailGeos), material: tailMat },
    ];
    bodyGeos.forEach((g) => g.dispose()); stripeGeos.forEach((g) => g.dispose()); glassGeos.forEach((g) => g.dispose()); trimGeos.forEach((g) => g.dispose()); headGeos.forEach((g) => g.dispose()); tailGeos.forEach((g) => g.dispose());

    const signTex = makeSignCanvas(v.sign, v.signBg, '#fff2d2', '#ffbb45', 768, 112);
    const signMaterial = new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false });
    const signGeo = new THREE.PlaneGeometry(2.2, 0.42);
    const signMesh = new THREE.Mesh(signGeo, signMaterial);
    signMesh.position.set(0, 2.34, L / 2 + 0.36);

    templates.push({
      type: 'bus', parts, signMesh, length: L, width: Wd, height: 2.9,
      halfL: L / 2, halfW: Wd / 2, laneSpeed: { min: 5.5, max: 8.0 },
    });
  }
  busTemplates = templates;
  return templates;
}

let angkotTemplates = null;
export function buildAngkotTemplates() {
  if (angkotTemplates) return angkotTemplates;
  const variants = [
    { body: '#1f7f6a', stripe: '#f3ead8', sign: 'ANGKOT 08 · KEMANG', signBg: '#15584a' },
    { body: '#2b6dae', stripe: '#f1f2e9', sign: 'ANGKOT 05 · SENOPATI', signBg: '#1b3f78' },
    { body: '#a13d2c', stripe: '#f6ecda', sign: 'ANGKOT 12 · BLOK M', signBg: '#7a261c' },
  ];
  const templates = [];
  for (const v of variants) {
    const bodyMat = stdMat(v.body, 0.5, 0.15);
    const glassMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color('#111b26'), roughness: 0.14, metalness: 0.5, envMapIntensity: 1.2 });
    const trimMat = stdMat('#20262f', 0.55, 0.45);
    const stripeMat = stdMat(v.stripe, 0.55, 0.1);
    const lightMat = basicMat('#ffe9b0');
    const tailMat = basicMat('#ff4630');
    const L = 4.9, Wd = 1.85, H = 2.1;
    const bodyGeos = [
      partOf(box(Wd, 1.55, L), [0, 1.2, 0]),
      partOf(box(Wd - 0.1, 0.28, L - 0.4), [0, 1.99, 0]),
      partOf(box(Wd + 0.02, 1.0, 0.22), [0, 1.05, L / 2 + 0.08]),
    ];
    const stripeGeos = [
      partOf(box(Wd + 0.03, 0.2, 0.06), [0, 0.85, L / 2 + 0.19]),
      partOf(box(0.05, 0.2, L - 0.5), [Wd / 2 + 0.004, 0.85, 0]),
      partOf(box(0.05, 0.2, L - 0.5), [-Wd / 2 - 0.004, 0.85, 0]),
    ];
    const glassGeos = [
      partOf(box(0.035, 0.6, L - 1.6), [Wd / 2 + 0.004, 1.55, -0.1]),
      partOf(box(0.035, 0.6, L - 1.6), [-Wd / 2 - 0.004, 1.55, -0.1]),
      partOf(box(Wd - 0.3, 0.6, 0.04), [0, 1.55, L / 2 + 0.19]),
    ];
    const trimGeos = [];
    for (const x of [-1, 1]) for (const z of [-1.55, 1.6]) trimGeos.push(partOf(new THREE.CylinderGeometry(0.34, 0.34, 0.18, 12).rotateZ(Math.PI / 2), [x * (Wd / 2 - 0.1), 0.34, z]));
    trimGeos.push(partOf(box(1.6, 0.18, 0.2), [0, 0.32, L / 2 + 0.2]));
    const headGeos = [
      partOf(box(0.28, 0.16, 0.05), [0.62, 1.15, L / 2 + 0.19]),
      partOf(box(0.28, 0.16, 0.05), [-0.62, 1.15, L / 2 + 0.19]),
    ];
    const tailGeos = [
      partOf(box(0.26, 0.18, 0.05), [0.64, 1.12, -L / 2 - 0.02]),
      partOf(box(0.26, 0.18, 0.05), [-0.64, 1.12, -L / 2 - 0.02]),
    ];
    const parts = [
      { geometry: mergeGeos(bodyGeos), material: bodyMat },
      { geometry: mergeGeos(stripeGeos), material: stripeMat },
      { geometry: mergeGeos(glassGeos), material: glassMat },
      { geometry: mergeGeos(trimGeos), material: trimMat },
      { geometry: mergeGeos(headGeos), material: lightMat },
      { geometry: mergeGeos(tailGeos), material: tailMat },
    ];
    bodyGeos.forEach((g) => g.dispose()); stripeGeos.forEach((g) => g.dispose()); glassGeos.forEach((g) => g.dispose()); trimGeos.forEach((g) => g.dispose()); headGeos.forEach((g) => g.dispose()); tailGeos.forEach((g) => g.dispose());
    const signTex = makeSignCanvas(v.sign, v.signBg, '#ffefc8', '#ffd24a', 512, 96);
    const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 0.3), new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false }));
    signMesh.position.set(0, 1.86, L / 2 + 0.2);
    templates.push({ type: 'angkot', parts, signMesh, length: L, width: Wd, height: H, halfL: L / 2, halfW: Wd / 2 });
  }
  angkotTemplates = templates;
  return templates;
}

let motoTemplates = null;
export function buildMotoTemplates() {
  if (motoTemplates) return motoTemplates;
  const jackets = ['#0f8a4a', '#d1492e', '#2b5fa5', '#c9922a', '#5f3c92', '#0f8a4a'];
  const bikeColors = ['#c92f2a', '#2a5a8d', '#22262e', '#d2a038', '#2f8a63', '#8a2f58'];
  const templates = [];
  for (let v = 0; v < jackets.length; v++) {
    const rng = createRng(400 + v);
    const bikeMat = stdMat(bikeColors[v], 0.45, 0.35, { envMapIntensity: 0.8 });
    const jacketMat = stdMat(jackets[v], 0.65, 0.05);
    const darkMat = stdMat('#171b22', 0.7, 0.2);
    const helmetMat = stdMat(v === 0 ? '#f2e6b8' : '#1b2029', 0.35, 0.25);
    const tireMat = stdMat('#101216', 0.88, 0.02);

    const bikeGeos = [
      partOf(RoundedBoxGeometry ? geoRounded(0.34, 0.26, 1.0, 2, 0.08) : box(0.34, 0.26, 1.0), [0, 0.62, -0.1]),
      partOf(box(0.34, 0.24, 0.55), [0, 0.76, 0.24]), // tank
      partOf(box(0.26, 0.18, 0.72), [0, 0.82, -0.38]), // seat
    ];
    const darkGeos = [
      partOf(box(0.18, 0.34, 0.22), [0, 0.42, 0.1]),
      partOf(box(0.06, 0.55, 0.1), [0, 0.74, 0.66], [0.28, 0, 0]), // fork
      partOf(box(0.56, 0.04, 0.06), [0, 1.05, 0.64]), // handlebar
      partOf(box(0.3, 0.035, 0.03), [0, 0.45, 1.0]), // footrest
      partOf(box(0.14, 0.22, 0.3), [0, 0.5, -0.95]), // holder
    ];
    const tireGeos = [];
    for (const z of [0.72, -0.72]) tireGeos.push(partOf(new THREE.CylinderGeometry(0.32, 0.32, 0.1, 16).rotateZ(Math.PI / 2), [0, 0.32, z]));
    // rider: leaning forward
    const riderGeos = [
      partOf(geoRounded(0.42, 0.56, 0.3, 2, 0.1), [0, 1.1, -0.22], [-0.18, 0, 0]),
      partOf(box(0.12, 0.42, 0.62), [0.28, 1.04, -0.14], [-0.5, 0, 0]),
      partOf(box(0.12, 0.42, 0.62), [-0.28, 1.04, -0.14], [-0.5, 0, 0]),
      partOf(box(0.2, 0.22, 0.78), [0.18, 0.6, 0.12], [0.18, 0, 0]),
      partOf(box(0.2, 0.22, 0.78), [-0.18, 0.6, 0.12], [0.18, 0, 0]),
    ];
    const helmetGeo = [partOf(new THREE.SphereGeometry(0.2, 14, 10), [0, 1.47, -0.04], [-0.15, 0, 0])];
    // delivery box for couriers
    const extraParts = [];
    if (v === 0 || v === 2 || v === 4) {
      const deliveryMat = stdMat('#0f8a4a', 0.6, 0.1);
      extraParts.push({ geometry: partOf(box(0.46, 0.46, 0.46), [0, 1.12, -0.85]), material: deliveryMat });
    }
    const parts = [
      { geometry: mergeGeos(bikeGeos), material: bikeMat },
      { geometry: mergeGeos(darkGeos), material: darkMat },
      { geometry: mergeGeos(tireGeos), material: tireMat },
      { geometry: mergeGeos(riderGeos), material: jacketMat },
      { geometry: mergeGeos(helmetGeo), material: helmetMat },
      ...extraParts,
    ];
    [...bikeGeos, ...darkGeos, ...tireGeos, ...riderGeos, ...helmetGeo].forEach((g) => g.dispose());
    templates.push({ type: 'moto', parts, length: 1.9, width: 0.72, height: 1.7, halfL: 1.0, halfW: 0.38 });
  }
  motoTemplates = templates;
  return templates;
}

// ───────────────────────── hero / rival livery car ─────────────────────────
function flameMaterial(colorA, colorB) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
      uCore: { value: new THREE.Color('#fff4d8') },
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uTime, uIntensity;
      uniform vec3 uColorA, uColorB, uCore;
      varying vec2 vUv;
      void main() {
        float flick = 0.68 + 0.32 * sin(vUv.x * 22.0 + vUv.y * 17.0 - uTime * 38.0);
        float pulse = 0.85 + 0.15 * sin(uTime * 13.0 + vUv.y * 6.0);
        float fade = pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.35);
        vec3 col = mix(uColorA, uColorB, smoothstep(0.15, 0.85, vUv.y));
        col = mix(col, uCore, pow(clamp(1.0 - vUv.y, 0.0, 1.0), 7.0) * 0.8);
        float a = fade * flick * pulse * uIntensity;
        gl_FragColor = vec4(col * a * 1.6, 1.0);
      }
    `,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  });
}

export class CarVisual {
  constructor(livery, opts = {}) {
    this.opts = opts;
    this.lite = !!opts.lite;
    this.group = new THREE.Group();
    this.chassis = new THREE.Group();
    this.group.add(this.chassis);
    this.wheels = [];
    this.frontPivots = [];
    this.flameMats = [];
    this.flameMeshes = [];
    this.wheelSpin = 0;
    this.roll = 0; this.pitch = 0; this.bounce = 0;
    this._temp = new THREE.Vector3();
    this._build(livery);
    this.setLivery(livery, true);
  }

  _build() {
    const lite = this.lite;
    // materials
    this.paintMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0.55, roughness: 0.26, clearcoat: 1.0, clearcoatRoughness: 0.06, envMapIntensity: 1.35 });
    this.cabinMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0.4, roughness: 0.3, clearcoat: 0.9, clearcoatRoughness: 0.08, envMapIntensity: 1.3 });
    this.trimMat = stdMat('#1a1f27', 0.5, 0.6, { envMapIntensity: 0.9 });
    this.rubberMat = stdMat('#121418', 0.88, 0.05);
    this.rimMat = stdMat('#b9c0cb', 0.3, 0.85, { envMapIntensity: 1.2 });
    this.glassMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color('#07131c'), metalness: 0.7, roughness: 0.08, envMapIntensity: 1.6, clearcoat: 1.0, transparent: true, opacity: 0.93 });
    this.headMat = basicMat('#fff0c0');
    this.tailMat = basicMat('#d1281e');
    this.indicatorMat = basicMat('#ffae2e');
    this.accentMat = basicMat('#3af3e4');

    const chassis = this.chassis;

    // hull
    const hull = new THREE.Mesh(geoRounded(1.88, 0.53, 4.35, 5, 0.17), this.paintMat);
    hull.position.set(0, 0.63, 0);
    chassis.add(hull);

    // bonnet
    const bonnet = new THREE.Mesh(geoRounded(1.7, 0.16, 1.2, 3, 0.07), this.paintMat);
    bonnet.position.set(0, 0.925, 1.42);
    bonnet.rotation.x = -0.045;
    chassis.add(bonnet);

    // cabin
    const cabin = new THREE.Mesh(geoRounded(1.64, 0.53, 2.1, 4, 0.14), this.cabinMat);
    cabin.position.set(0, 1.16, -0.15);
    chassis.add(cabin);

    // windows
    const ws = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 0.38), this.glassMat);
    ws.position.set(0, 1.13, 0.855); ws.rotation.x = -0.62;
    chassis.add(ws);
    const rw = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.34), this.glassMat);
    rw.position.set(0, 1.14, -1.115); rw.rotation.x = 0.62; rw.rotation.y = Math.PI;
    chassis.add(rw);
    for (const side of [-1, 1]) {
      const sw = new THREE.Mesh(new THREE.PlaneGeometry(1.72, 0.34), this.glassMat);
      sw.position.set(side * 0.826, 1.17, -0.2);
      sw.rotation.y = side * Math.PI / 2;
      chassis.add(sw);
      const quarter = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.3), this.glassMat);
      quarter.position.set(side * 0.826, 1.17, -1.0);
      quarter.rotation.y = side * Math.PI / 2;
      chassis.add(quarter);
    }

    // trim: bumpers, skirts, diffuser, mirrors, spoiler stays
    const trimGeos = [
      partOf(geoRounded(1.9, 0.21, 0.28, 2, 0.07), [0, 0.45, 2.1]),
      partOf(geoRounded(1.86, 0.2, 0.26, 2, 0.06), [0, 0.46, -2.08]),
      partOf(box(1.74, 0.1, 3.4), [0, 0.38, 0]),
      partOf(box(0.08, 0.12, 0.4), [0.97, 1.04, 0.55]),
      partOf(box(0.08, 0.12, 0.4), [-0.97, 1.04, 0.55]),
      partOf(box(0.08, 0.34, 0.14), [0.55, 1.1, -2.02]),
      partOf(box(0.08, 0.34, 0.14), [-0.55, 1.1, -2.02]),
    ];
    if (lite) trimGeos.splice(3, 2); // skip mirrors on rivals
    chassis.add(mergedMesh(trimGeos, this.trimMat));

    // spoiler wing (accent color under trim)
    const wing = new THREE.Mesh(geoRounded(1.62, 0.07, 0.38, 2, 0.03), this.accentPaintMat || new THREE.MeshPhysicalMaterial({ color: new THREE.Color('#3af3e4'), metalness: 0.35, roughness: 0.3, clearcoat: 0.8, envMapIntensity: 1.1 }));
    this.wingMat = wing.material;
    wing.position.set(0, 1.3, -2.02);
    wing.rotation.x = 0.16;
    chassis.add(wing);

    // headlights + front glow
    const headGeos = [
      partOf(geoRounded(0.38, 0.14, 0.08, 2, 0.03), [0.62, 0.74, 2.17]),
      partOf(geoRounded(0.38, 0.14, 0.08, 2, 0.03), [-0.62, 0.74, 2.17]),
      partOf(box(0.04, 0.05, 0.18), [0.91, 0.7, 1.82]), // side indicators
      partOf(box(0.04, 0.05, 0.18), [-0.91, 0.7, 1.82]),
    ];
    chassis.add(mergedMesh(headGeos, this.headMat));
    this.headGeoAnchor = true;

    // taillights
    const tailGeos = [
      partOf(geoRounded(0.4, 0.12, 0.06, 2, 0.025), [0.62, 0.78, -2.2]),
      partOf(geoRounded(0.4, 0.12, 0.06, 2, 0.025), [-0.62, 0.78, -2.2]),
      partOf(box(0.16, 0.05, 0.05), [0.62, 0.64, -2.2]),
      partOf(box(0.16, 0.05, 0.05), [-0.62, 0.64, -2.2]),
    ];
    this.tailMesh = mergedMesh(tailGeos, this.tailMat);
    chassis.add(this.tailMesh);

    // dual exhaust tubes (two pipes!)
    const pipeGeo = new THREE.CylinderGeometry(0.072, 0.086, 0.42, 12);
    pipeGeo.rotateX(Math.PI / 2); // axis along Z
    const pipeGeos = [
      partOf(pipeGeo, [0.4, 0.44, -2.32]),
      partOf(pipeGeo, [-0.4, 0.44, -2.32]),
      partOf(new THREE.CylinderGeometry(0.11, 0.1, 0.12, 12).rotateX(Math.PI / 2), [0.4, 0.44, -2.14]),
      partOf(new THREE.CylinderGeometry(0.11, 0.1, 0.12, 12).rotateX(Math.PI / 2), [-0.4, 0.44, -2.14]),
    ];
    chassis.add(mergedMesh(pipeGeos, this.trimMat));

    // nitro flames (two tubes)
    const flameGeo = new THREE.ConeGeometry(0.135, 0.95, 10, 1, true);
    flameGeo.rotateX(-Math.PI / 2);
    this.flameMat = flameMaterial('#3af3e4', '#ff7a1e');
    for (const x of [-0.4, 0.4]) {
      const core = new THREE.Mesh(flameGeo, this.flameMat);
      core.position.set(x, 0.44, -2.53 - 0.475);
      core.visible = false;
      core.frustumCulled = false;
      chassis.add(core);
      this.flameMeshes.push(core);
      // small inner white-hot cone
      const innerMat = flameMaterial('#fff6dd', '#ffc35a');
      innerMat.uniforms.uIntensity = this.flameMat.uniforms.uIntensity;
      innerMat.uniforms.uTime = this.flameMat.uniforms.uTime;
      const innerGeo = new THREE.ConeGeometry(0.055, 0.55, 8, 1, true);
      innerGeo.rotateX(-Math.PI / 2);
      const inner = new THREE.Mesh(innerGeo, innerMat);
      inner.position.set(x, 0.44, -2.53 - 0.275);
      inner.visible = false;
      inner.frustumCulled = false;
      chassis.add(inner);
      this.flameMeshes.push(inner);
      this.flameMats.push(innerMat);
    }
    this.flameMats.push(this.flameMat);

    // nitro glow behind the car
    const glowTex = createGlowTexture('rgba(120,240,255,0.85)', 'rgba(255,110,40,0)');
    this.glowMat = new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, toneMapped: false });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), this.glowMat);
    glow.position.set(0, 0.55, -2.75);
    glow.rotation.y = Math.PI;
    glow.visible = false;
    chassis.add(glow);
    this.nitroGlow = glow;

    // nitro light
    this.flameLight = new THREE.PointLight(new THREE.Color('#3fdcff'), 0, 14, 2);
    this.flameLight.position.set(0, 0.6, -2.6);
    chassis.add(this.flameLight);

    // decals
    this.hoodDecalMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3 });
    const hoodDecal = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 0.92), this.hoodDecalMat);
    hoodDecal.position.set(0, 0.998, 1.46);
    hoodDecal.rotation.set(-Math.PI / 2 + 0.045, 0, Math.PI);
    chassis.add(hoodDecal);
    this.hoodDecal = hoodDecal;

    this.sideDecalMats = [];
    for (const side of [-1, 1]) {
      const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3 });
      const decal = new THREE.Mesh(new THREE.PlaneGeometry(2.55, 0.64), mat);
      decal.position.set(side * 0.946, 0.64, -0.02);
      decal.rotation.y = side * Math.PI / 2;
      chassis.add(decal);
      this.sideDecalMats.push(mat);
    }

    // roof decal
    this.roofDecalMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3 });
    const roofDecal = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 1.32), this.roofDecalMat);
    roofDecal.position.set(0, 1.43, -0.2);
    roofDecal.rotation.set(-Math.PI / 2, 0, Math.PI);
    chassis.add(roofDecal);

    // damage overlays (scuffs, scratches, soot) fade in as durability drops
    this.scratchMats = [];
    if (!lite) {
      const scratchTex = createScratchTexture();
      for (const side of [-1, 1]) {
        const mat = new THREE.MeshBasicMaterial({ map: scratchTex, transparent: true, depthWrite: false, toneMapped: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -3.2 });
        const dmg = new THREE.Mesh(new THREE.PlaneGeometry(2.56, 0.66), mat);
        dmg.position.set(side * 0.955, 0.64, -0.02);
        dmg.rotation.y = side * Math.PI / 2;
        chassis.add(dmg);
        this.scratchMats.push(mat);
      }
      const hoodMat = new THREE.MeshBasicMaterial({ map: scratchTex, transparent: true, depthWrite: false, toneMapped: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -3.2 });
      const hoodDmg = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.9), hoodMat);
      hoodDmg.position.set(0, 1.006, 1.46);
      hoodDmg.rotation.set(-Math.PI / 2 + 0.045, 0, Math.PI);
      chassis.add(hoodDmg);
      this.scratchMats.push(hoodMat);
    }

    // plate
    if (!lite) {
      this.plateMat = new THREE.MeshBasicMaterial({ toneMapped: false });
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.145), this.plateMat);
      plate.position.set(0, 0.52, -2.235);
      plate.rotation.y = Math.PI;
      chassis.add(plate);
      this.plateMesh = plate;
    }

    // wheels: tire + rim merged per wheel; front wheels in steering pivots
    const tireGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.26, 20);
    tireGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.266, 12);
    rimGeo.rotateZ(Math.PI / 2);
    const wheelPositions = [
      { x: 0.86, z: 1.42, front: true }, { x: -0.86, z: 1.42, front: true },
      { x: 0.86, z: -1.42, front: false }, { x: -0.86, z: -1.42, front: false },
    ];
    for (const wp of wheelPositions) {
      const tire = new THREE.Mesh(tireGeo, this.rubberMat);
      const rim = new THREE.Mesh(rimGeo, this.rimMat);
      tire.castShadow = true;
      const wheelGroup = new THREE.Group();
      wheelGroup.add(tire, rim);
      const pivot = new THREE.Group();
      pivot.position.set(wp.x, 0.34, wp.z);
      pivot.add(wheelGroup);
      this.group.add(pivot);
      this.wheels.push(wheelGroup);
      if (wp.front) this.frontPivots.push(pivot);
    }

    // under chassis shadow catch (thin dark plane) - skip, real shadows handle it
  }

  setLivery(livery, initial = false) {
    this.livery = { ...livery };
    this.paintMat.color.set(livery.primary || '#ff5a1f');
    this.cabinMat.color.set(livery.secondary || '#f7f2e8');
    if (this.wingMat) this.wingMat.color.set(livery.accent || '#25f4ee');
    this.accentMat.color.set(livery.accent || '#25f4ee');
    // decals
    const sideTex = createSideDecalTexture(livery);
    const hoodTex = createHoodDecalTexture(livery);
    for (const m of this.sideDecalMats) {
      if (m.map) m.map.dispose();
      m.map = sideTex;
      m.needsUpdate = true;
    }
    if (this.hoodDecalMat.map) this.hoodDecalMat.map.dispose();
    this.hoodDecalMat.map = hoodTex;
    this.hoodDecalMat.needsUpdate = true;
    if (this.roofDecalMat.map) this.roofDecalMat.map.dispose();
    this.roofDecalMat.map = hoodTex;
    this.roofDecalMat.needsUpdate = true;
    if (this.plateMat) {
      if (this.plateMat.map) this.plateMat.map.dispose();
      const num = livery.number || '07';
      this.plateMat.map = createPlateTexture(`B ${num} SGT`);
      this.plateMat.needsUpdate = true;
    }
  }

  updateVisual(dt, state) {
    // state: { speed, steer (-1..1), yawRate, accelVisual, nitro01, braking, time }
    this.wheelSpin += (state.speed / 0.34) * dt;
    this.wheelSpin = Math.min(this.wheelSpin, 6000);
    for (const w of this.wheels) w.rotation.x = -this.wheelSpin;
    if (state.steer !== undefined) {
      for (const pv of this.frontPivots) pv.rotation.y = state.steer * 0.52;
    }
    // body roll & pitch
    const rollTarget = Math.max(-0.1, Math.min(0.1, state.yawRate * Math.abs(state.speed) * 0.0016));
    const pitchTarget = Math.max(-0.055, Math.min(0.065, -state.accelVisual * 0.0017));
    this.roll += (rollTarget - this.roll) * Math.min(1, dt * 6);
    this.pitch += (pitchTarget - this.pitch) * Math.min(1, dt * 6);
    this.chassis.rotation.z = this.roll;
    this.chassis.rotation.x = this.pitch;
    // suspension bounce from speed & bumps
    this.chassis.position.y = Math.sin(state.time * 9.0) * 0.008 * Math.min(1, Math.abs(state.speed) / 25);
    // taillights brighten on brake
    if (state.braking) this.tailMat.color.set('#ff6a3a'); else this.tailMat.color.set('#d1281e');
    // damage scuffs grow as durability falls
    if (this.scratchMats && this.scratchMats.length) {
      const dur = state.durability ?? 100;
      const dmg01 = Math.max(0, Math.min(1, (78 - dur) / 78));
      for (const m of this.scratchMats) m.opacity = dmg01 * 0.78;
    }
    // nitro flames
    const n = state.nitro01 || 0;
    for (const f of this.flameMeshes) f.visible = n > 0.02;
    for (const fm of this.flameMats) {
      fm.uniforms.uTime.value = state.time;
      fm.uniforms.uIntensity.value = n;
    }
    this.flameMat.uniforms.uTime.value = state.time;
    this.flameMat.uniforms.uIntensity.value = n;
    this.glowMat.opacity = n * 0.8;
    this.nitroGlow.visible = n > 0.02;
    this.flameLight.intensity = n * 26;
    // flicker scale
    if (n > 0.02) {
      const s = 0.82 + 0.25 * n + 0.1 * Math.sin(state.time * 45.0);
      for (let i = 0; i < this.flameMeshes.length; i++) {
        this.flameMeshes[i].scale.set(1 + 0.1 * n, 1 + 0.1 * n, s);
      }
    }
  }

  // returns world-space positions of the 4 tire contact patches (for smoke & skid marks)
  getTireWorldPositions(out = []) {
    const g = this.group;
    const yaw = g.rotation.y;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const lx = Math.cos(yaw), lz = -Math.sin(yaw); // local +X (car left)
    const px = g.position.x, pz = g.position.z;
    const coords = [[0.86, 1.42], [-0.86, 1.42], [0.86, -1.42], [-0.86, -1.42]];
    for (let i = 0; i < 4; i++) {
      const [dx, dz] = coords[i];
      const p = out[i] || (out[i] = { x: 0, z: 0 });
      p.x = px + lx * dx + fx * dz;
      p.z = pz + lz * dx + fz * dz;
    }
    return out;
  }
}
