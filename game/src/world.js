// SENGIT city builder: dusk sky, PBR road, shophouses, warungs, billboards, gates, traffic props.
import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { ROAD } from './track.js';
import { clamp, createRng } from './utils.js';
import {
  createFacadeTexture, createShopSignTexture, SHOP_SIGNS, createStreetSignTexture,
  createTrafficSignTexture, createDirectionSignTexture, createGateBannerTexture,
  createBillboardTexture, createCheckerTexture, createRoadArrowTexture,
  createStripedAwningTexture, createGlowTexture,
} from './textures.js';

const Y_SIDEWALK = 0.16;

// ───────────────────────── geometry helpers ─────────────────────────
function makeRibbonGeometry(track, latA, latB, yA, yB, uvFn) {
  const N = track.count;
  const pos = [], uv = [], norm = [];
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    const s0 = track.s[i], s1 = (i + 1 === N) ? track.L : track.s[j];
    const ax = track.px[i] + track.rx[i] * latA, az = track.pz[i] + track.rz[i] * latA;
    const bx = track.px[i] + track.rx[i] * latB, bz = track.pz[i] + track.rz[i] * latB;
    const cx = track.px[j] + track.rx[j] * latA, cz = track.pz[j] + track.rz[j] * latA;
    const dx = track.px[j] + track.rx[j] * latB, dz = track.pz[j] + track.rz[j] * latB;
    const v0 = uvFn ? uvFn(latA, s0) : [0, 0];
    const v1 = uvFn ? uvFn(latB, s0) : [1, 0];
    const v2 = uvFn ? uvFn(latA, s1) : [0, 1];
    const v3 = uvFn ? uvFn(latB, s1) : [1, 1];
    // tri 1: a, b, c ; tri 2: b, d, c
    pos.push(ax, yA, az, bx, yB, bz, cx, yA, cz, bx, yB, bz, dx, yB, dz, cx, yA, cz);
    uv.push(v0[0], v0[1], v1[0], v1[1], v2[0], v2[1], v1[0], v1[1], v3[0], v3[1], v2[0], v2[1]);
    for (let k = 0; k < 6; k++) norm.push(0, 1, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  return g;
}

// Vertical ribbon along a lateral offset (curb faces, sidewalk edges).
function makeVerticalRibbonGeometry(track, lat, yA, yB) {
  const N = track.count;
  const pos = [], norm = [];
  for (let i = 0; i < N; i++) {
    const j = (i + 1) % N;
    const ax = track.px[i] + track.rx[i] * lat, az = track.pz[i] + track.rz[i] * lat;
    const cx = track.px[j] + track.rx[j] * lat, cz = track.pz[j] + track.rz[j] * lat;
    // two triangles
    pos.push(ax, yA, az, ax, yB, az, cx, yA, cz, ax, yB, az, cx, yB, cz, cx, yA, cz);
    for (let k = 0; k < 6; k++) norm.push(track.rx[i], 0, track.rz[i]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  return g;
}

function buildBuildingGeometry(w, h, d) {
  const pos = [], uv = [], norm = [], idx = [];
  let vi = 0;
  function quad(p1, p2, p3, p4, uvs, n) {
    pos.push(...p1, ...p2, ...p3, ...p4);
    uv.push(...uvs[0], ...uvs[1], ...uvs[2], ...uvs[3]);
    for (let k = 0; k < 4; k++) norm.push(...n);
    idx.push(vi, vi + 1, vi + 2, vi, vi + 2, vi + 3);
    vi += 4;
  }
  const hw = w / 2, hd = d / 2, H = h;
  // front (+Z) texture full
  quad([-hw, 0, hd], [hw, 0, hd], [hw, H, hd], [-hw, H, hd], [[0, 0], [1, 0], [1, 1], [0, 1]], [0, 0, 1]);
  // back (-Z)
  quad([-hw, 0, -hd], [-hw, H, -hd], [hw, H, -hd], [hw, 0, -hd], [[0, 0], [0, 1], [1, 1], [1, 0]], [0, 0, -1]);
  // +X
  quad([hw, 0, hd], [hw, 0, -hd], [hw, H, -hd], [hw, H, hd], [[0, 0], [1, 0], [1, 1], [0, 1]], [1, 0, 0]);
  // -X
  quad([-hw, 0, -hd], [-hw, 0, hd], [-hw, H, hd], [-hw, H, -hd], [[0, 0], [1, 0], [1, 1], [0, 1]], [-1, 0, 0]);
  // top (+Y): map to dark roof band at top of facade canvas (v≈0.93..0.99)
  quad([-hw, H, hd], [hw, H, hd], [hw, H, -hd], [-hw, H, -hd], [[0.02, 0.94], [0.24, 0.94], [0.24, 0.99], [0.02, 0.99]], [0, 1, 0]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  g.setIndex(idx);
  return g;
}

function mergeBoxes(boxes, material) {
  const geos = boxes.map((b) => {
    const g = new THREE.BoxGeometry(b.w, b.h, b.d);
    const m = new THREE.Matrix4();
    const e = new THREE.Euler(b.rx || 0, b.ry || 0, b.rz || 0);
    m.compose(new THREE.Vector3(b.x || 0, b.y || 0, b.z || 0), new THREE.Quaternion().setFromEuler(e), new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(m);
    return g;
  });
  const merged = BufferGeometryUtils.mergeGeometries(geos);
  geos.forEach((g) => g.dispose());
  return new THREE.Mesh(merged, material);
}

// Instances a loaded GLTF scene (all sub-meshes share materials) via InstancedMesh per sub-mesh.
function instanceGLTF(scene, transforms, opts = {}) {
  scene.updateMatrixWorld(true);
  const group = new THREE.Group();
  const meshes = [];
  scene.traverse((o) => { if (o.isMesh) meshes.push(o); });
  for (const m of meshes) {
    const geo = m.geometry.clone();
    geo.applyMatrix4(m.matrixWorld);
    const inst = new THREE.InstancedMesh(geo, m.material, transforms.length);
    const mat4 = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const posV = new THREE.Vector3();
    const scV = new THREE.Vector3();
    transforms.forEach((t, i) => {
      quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.rotY || 0);
      posV.set(t.x, t.y || 0, t.z);
      const sc = t.scale || 1;
      if (Array.isArray(sc)) scV.set(sc[0], sc[1], sc[2]); else scV.setScalar(sc);
      mat4.compose(posV, quat, scV);
      inst.setMatrixAt(i, mat4);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.frustumCulled = false;
    if (!opts.receiveShadow) inst.castShadow = !!opts.castShadow;
    inst.receiveShadow = !!opts.receiveShadow;
    if (inst.material) {
      inst.material.envMapIntensity = opts.envMapIntensity ?? inst.material.envMapIntensity ?? 0.6;
    }
    group.add(inst);
  }
  return group;
}

function makeDashedGeometry(track, latCenter, width, dashLen = 2.4, period = 6.4, y = 0.022) {
  const pos = [], norm = [], uv = [];
  const N = track.count;
  const half = width / 2;
  for (let s = 0; s < track.L; s += period) {
    const s0 = s, s1 = s + dashLen;
    const a = track.pointAt(s0, latCenter - half);
    const b = track.pointAt(s0, latCenter + half);
    const c = track.pointAt(s1, latCenter - half);
    const d = track.pointAt(s1, latCenter + half);
    // a, c, b / b, c, d -> +Y normals
    pos.push(a.x, y, a.z, c.x, y, c.z, b.x, y, b.z, b.x, y, b.z, c.x, y, c.z, d.x, y, d.z);
    for (let k = 0; k < 6; k++) { norm.push(0, 1, 0); uv.push(0, 0); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

function makeArrowGeometry(track, specs) {
  // specs: [{s, lat, halfW, halfL}]
  const pos = [], uv = [], norm = [];
  for (const sp of specs) {
    const s0 = sp.s - sp.halfL, s1 = sp.s + sp.halfL;
    const a = track.pointAt(s0, sp.lat - sp.halfW);
    const b = track.pointAt(s0, sp.lat + sp.halfW);
    const c = track.pointAt(s1, sp.lat - sp.halfW);
    const d = track.pointAt(s1, sp.lat + sp.halfW);
    const y = 0.024;
    pos.push(a.x, y, a.z, c.x, y, c.z, b.x, y, b.z, b.x, y, b.z, c.x, y, c.z, d.x, y, d.z);
    uv.push(0, 0, 0, 1, 1, 0, 1, 0, 0, 1, 1, 1);
    for (let k = 0; k < 6; k++) norm.push(0, 1, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  return g;
}

// ───────────────────────── World ─────────────────────────
export class World {
  constructor(scene, track, config, assets) {
    this.scene = scene;
    this.track = track;
    this.config = config;
    this.assets = assets;
    this.gates = [];
    this.finishGate = null;
    this.billboards = [];
    this.glowSpecs = [];
    this.steamPoints = [];
    this.pedestrianCount = 0;
    this.buildingCount = 0;
    this._tmp = {};
    this._time = 0;
    this._sunDir = new THREE.Vector3(-0.55, 0.2, -0.82).normalize();
    this._signTexCache = new Map();
    this._facadeMats = {};
    this._buildingsFootprints = [];
    this._textile = {};
    this._sponsorIdx = 0;
    this._arrowSpecs = [];
  }

  async build() {
    await document.fonts.ready.catch(() => {});
    this.buildAtmosphere();
    this.buildGround();
    this.buildRoad();
    this.buildMarkings();
    this.buildCity();
    this.finalizeGlowPools();
    this.updateBillboards(this.config, true);
  }

  // ── sky, fog, lights ──
  buildAtmosphere() {
    const scene = this.scene;
    scene.fog = new THREE.FogExp2(new THREE.Color('#9d5b47'), 0.00185);
    if (this.assets.envMap) scene.environment = this.assets.envMap;
    scene.environmentIntensity = 0.9;

    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        topColor: { value: new THREE.Color('#0e1635') },
        zenithColor: { value: new THREE.Color('#141a44') },
        midColor: { value: new THREE.Color('#8d4a80') },
        lowColor: { value: new THREE.Color('#f06a48') },
        horizonColor: { value: new THREE.Color('#ff9b55') },
        sunColor: { value: new THREE.Color('#ffe9b0') },
        cloudColor: { value: new THREE.Color('#ffd0a0') },
        hazeColor: { value: new THREE.Color('#5c3a3c') },
        sunDir: { value: this._sunDir.clone() },
      },
      vertexShader: /* glsl */`
        varying vec3 vDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vDir = normalize(wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */`
        uniform vec3 topColor, zenithColor, midColor, lowColor, horizonColor, sunColor, cloudColor, hazeColor, sunDir;
        varying vec3 vDir;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 col = mix(horizonColor, lowColor, smoothstep(0.0, 0.06, h));
          col = mix(col, midColor, smoothstep(0.04, 0.24, h));
          col = mix(col, topColor, smoothstep(0.20, 0.62, h));
          col = mix(col, zenithColor, smoothstep(0.55, 0.95, h));
          // layered cloud bands hugging the horizon
          float band = exp(-pow((h - 0.085) / 0.055, 2.0));
          float n = sin(d.x * 8.5 + d.z * 3.1 + sin(d.z * 6.0) * 1.8) * 0.5 + 0.5;
          float n2 = sin(d.x * 19.0 - d.z * 13.0 + 1.7) * 0.5 + 0.5;
          float clouds = clamp(band * (0.35 + 0.5 * n * n2 * 2.2), 0.0, 0.78);
          col = mix(col, cloudColor, clouds * 0.62);
          // sun glow low on the horizon
          float sd = max(dot(d, normalize(sunDir)), 0.0);
          col += sunColor * (pow(sd, 320.0) * 2.0 + pow(sd, 22.0) * 0.38 + pow(sd, 4.0) * 0.16);
          // below horizon
          col = mix(hazeColor, col, smoothstep(-0.06, 0.015, h));
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1450, 40, 24), skyMat);
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    scene.add(sky);
    this.sky = sky;

    // key light: low golden-hour sun
    const sun = new THREE.DirectionalLight(new THREE.Color('#ffbd7c'), 3.25);
    sun.position.copy(this._sunDir).multiplyScalar(160);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 5;
    sun.shadow.camera.far = 420;
    sun.shadow.camera.left = -62;
    sun.shadow.camera.right = 62;
    sun.shadow.camera.top = 62;
    sun.shadow.camera.bottom = -62;
    sun.shadow.bias = -0.00035;
    sun.shadow.normalBias = 0.045;
    scene.add(sun);
    scene.add(sun.target);
    this.sun = sun;
    this._shadowOffset = new THREE.Vector3(0, 0, 0);

    // sky/ground fill + cool rim light
    const hemi = new THREE.HemisphereLight(new THREE.Color('#8f7fc0'), new THREE.Color('#5e4234'), 1.25);
    scene.add(hemi);
    const fill = new THREE.DirectionalLight(new THREE.Color('#9b93d6'), 0.65);
    fill.position.set(120, 110, 180);
    scene.add(fill);
    // subtle warm glow from the city ahead
    const ambient = new THREE.AmbientLight(new THREE.Color('#ff9c6b'), 0.18);
    scene.add(ambient);
  }

  setShadowTarget(pos) {
    const t = this.sun.target.position;
    t.set(pos.x, 0, pos.z);
    this.sun.position.copy(t).addScaledVector(this._sunDir, 170);
  }

  buildGround() {
    const g = new THREE.PlaneGeometry(2200, 2200);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.MeshStandardMaterial({ color: new THREE.Color('#1e1a18'), roughness: 0.94, metalness: 0.02, envMapIntensity: 0.25 });
    const mesh = new THREE.Mesh(g, m);
    mesh.position.y = -0.04;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  buildRoad() {
    const track = this.track;
    const tex = this.assets.tex;
    const roadMat = new THREE.MeshStandardMaterial({
      map: tex.asphaltDiff, normalMap: tex.asphaltNor, roughnessMap: tex.asphaltRough,
      roughness: 0.86, metalness: 0.08, envMapIntensity: 0.55, normalScale: new THREE.Vector2(1.35, 1.35),
    });
    const roadGeo = makeRibbonGeometry(track, -ROAD.asphaltOuter, ROAD.asphaltOuter, 0, 0, (lat, s) => [lat / 6.2, s / 6.2]);
    const road = new THREE.Mesh(roadGeo, roadMat);
    road.receiveShadow = true;
    road.matrixAutoUpdate = false;
    this.scene.add(road);
    this.road = road;

    const sidewalkMat = new THREE.MeshStandardMaterial({
      map: tex.sidewalkDiff, normalMap: tex.sidewalkNor, roughnessMap: tex.sidewalkRough,
      roughness: 0.9, metalness: 0.03, envMapIntensity: 0.35, normalScale: new THREE.Vector2(1.1, 1.1),
    });
    const sidewalkGeo = makeRibbonGeometry(track, ROAD.curbOuter, ROAD.sidewalkOuter, Y_SIDEWALK, Y_SIDEWALK, (lat, s) => [lat / 5.0, s / 5.0]);
    const sidewalkR = new THREE.Mesh(sidewalkGeo, sidewalkMat);
    sidewalkR.receiveShadow = true; sidewalkR.matrixAutoUpdate = false; this.scene.add(sidewalkR);
    const sidewalkLGeo = makeRibbonGeometry(track, -ROAD.sidewalkOuter, -ROAD.curbOuter, Y_SIDEWALK, Y_SIDEWALK, (lat, s) => [lat / 5.0, s / 5.0]);
    const sidewalkL = new THREE.Mesh(sidewalkLGeo, sidewalkMat);
    sidewalkL.receiveShadow = true; sidewalkL.matrixAutoUpdate = false; this.scene.add(sidewalkL);

    // curb tops + faces
    const curbMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#8d877c'), roughness: 0.82, metalness: 0.05, envMapIntensity: 0.35, side: THREE.DoubleSide });
    for (const side of [-1, 1]) {
      const topGeo = makeRibbonGeometry(track, side * ROAD.asphaltOuter, side * ROAD.curbOuter, Y_SIDEWALK, Y_SIDEWALK, (lat, s) => [lat / 2, s / 2]);
      const top = new THREE.Mesh(topGeo, curbMat);
      top.receiveShadow = true; top.frustumCulled = false; this.scene.add(top);
      const faceGeo = makeVerticalRibbonGeometry(track, side * ROAD.asphaltOuter, 0.0, Y_SIDEWALK);
      const face = new THREE.Mesh(faceGeo, curbMat);
      face.frustumCulled = false; this.scene.add(face);
      const edgeGeo = makeVerticalRibbonGeometry(track, side * ROAD.sidewalkOuter, 0.0, Y_SIDEWALK);
      const edge = new THREE.Mesh(edgeGeo, curbMat);
      edge.frustumCulled = false; this.scene.add(edge);
    }
  }

  buildMarkings() {
    const track = this.track;
    const whiteMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#d9d2bf'), toneMapped: false });
    const yellowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc54a'), toneMapped: false });

    // double solid yellow centre line
    const centre = [];
    for (const lat of [-0.21, 0.21]) centre.push(makeRibbonGeometry(track, lat - 0.065, lat + 0.065, 0.022, 0.022));
    const centreGeo = BufferGeometryUtils.mergeGeometries(centre);
    centre.forEach((g) => g.dispose());
    const centreMesh = new THREE.Mesh(centreGeo, yellowMat);
    centreMesh.frustumCulled = false; centreMesh.renderOrder = 1; this.scene.add(centreMesh);

    // edge lines at ±10.7
    const edges = [];
    for (const lat of [-10.7, 10.7]) edges.push(makeRibbonGeometry(track, lat - 0.08, lat + 0.08, 0.022, 0.022));
    const edgeGeo = BufferGeometryUtils.mergeGeometries(edges);
    edges.forEach((g) => g.dispose());
    const edgeMesh = new THREE.Mesh(edgeGeo, whiteMat);
    edgeMesh.frustumCulled = false; edgeMesh.renderOrder = 1; this.scene.add(edgeMesh);

    // dashed lane dividers: between race lanes and oncoming lanes
    const dashes = [];
    for (const lat of [-3.7, -7.3, 3.7, 7.3]) dashes.push(makeDashedGeometry(track, lat, 0.14, 2.4, 6.4));
    const dashGeo = BufferGeometryUtils.mergeGeometries(dashes);
    dashes.forEach((g) => g.dispose());
    const dashMesh = new THREE.Mesh(dashGeo, whiteMat);
    dashMesh.frustumCulled = false; dashMesh.renderOrder = 1; this.scene.add(dashMesh);

    // checkered start/finish line at s = 0
    const checker = createCheckerTexture();
    checker.wrapS = THREE.RepeatWrapping;
    const checkerMat = new THREE.MeshBasicMaterial({ map: checker, toneMapped: false, transparent: true, opacity: 0.95, polygonOffset: true, polygonOffsetFactor: -2 });
    const checkerGeo = makeArrowGeometry(track, [{ s: 0.0, lat: 0, halfW: 11.3, halfL: 0.75 }]);
    // map u across 4 repeats, v along length
    const uvAttr = checkerGeo.getAttribute('uv');
    // current uv arrangement: a(0,0), c(0,1), b(1,0)... build our own via arrow quads; rescale u*4
    for (let i = 0; i < uvAttr.count; i++) uvAttr.setX(i, uvAttr.getX(i) * 4);
    const checkerMesh = new THREE.Mesh(checkerGeo, checkerMat);
    checkerMesh.renderOrder = 2; checkerMesh.frustumCulled = false; this.scene.add(checkerMesh);

    // lane arrows (white, merged)
    const arrowTex = createRoadArrowTexture();
    const arrowMat = new THREE.MeshBasicMaterial({ map: arrowTex, transparent: true, opacity: 0.72, toneMapped: false, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const specs = [];
    const arrowZones = [0.02, 0.205, 0.405, 0.62, 0.78, 0.94];
    for (const z of arrowZones) {
      for (const lat of ROAD.raceLanes) specs.push({ s: track.wrapS(z * track.L), lat, halfW: 0.72, halfL: 2.7 });
    }
    const arrows = new THREE.Mesh(makeArrowGeometry(track, specs), arrowMat);
    arrows.renderOrder = 2; arrows.frustumCulled = false; this.scene.add(arrows);
    this._arrowSpecs = specs;
  }

  // ── building facade materials (cached pools) ──
  prepareFacadeMaterials() {
    const buckets = {
      ruko: [2, 4], shophouse: [2, 4], warung: [1, 2], colonial: [3, 5], glass: [8, 12], tower: [10, 14],
    };
    const rng = createRng(771);
    for (const [style, floorsArr] of Object.entries(buckets)) {
      this._facadeMats[style] = [];
      floorsArr.forEach((floors, bi) => {
        const t = createFacadeTexture({
          style, floors, wide: style === 'glass' || style === 'tower' ? 1.3 : 1.15,
          seed: 1000 + style.length * 131 + bi * 73, lit: style === 'glass' || style === 'tower' ? 0.4 : 0.4,
        });
        const isGlass = style === 'glass' || style === 'tower';
        const mat = new THREE.MeshStandardMaterial({
          map: t, emissiveMap: t, emissive: new THREE.Color('#ffffff'),
          emissiveIntensity: isGlass ? 0.45 : 0.32, roughness: isGlass ? 0.38 : 0.86,
          metalness: isGlass ? 0.38 : 0.04, envMapIntensity: isGlass ? 1.0 : 0.38,
        });
        this._facadeMats[style].push(mat);
      });
    }
  }

  getStreetSignTexture(name) {
    if (!this._signTexCache.has(name)) {
      this._signTexCache.set(name, createStreetSignTexture(`JL. ${name}`, 'JAKARTA SELATAN'));
    }
    return this._signTexCache.get(name);
  }

  getShopSignTex(index) {
    const key = `shop-${index}`;
    if (!this._signTexCache.has(key)) this._signTexCache.set(key, createShopSignTexture(SHOP_SIGNS[index]));
    return this._signTexCache.get(key);
  }

  chooseStyle(sNorm, side, rng) {
    // Districts: tower district on the right around 0.33–0.5; second tower strip left 0.6–0.72; colonial 0.78–0.9.
    if (sNorm > 0.33 && sNorm < 0.5 && side > 0) return rng.chance(0.65) ? 'tower' : 'glass';
    if (sNorm > 0.6 && sNorm < 0.73 && side < 0) return rng.chance(0.6) ? 'glass' : 'tower';
    if (sNorm > 0.08 && sNorm < 0.2) return rng.chance(0.6) ? 'warung' : (rng.chance(0.5) ? 'ruko' : 'shophouse');
    if (sNorm > 0.78 && sNorm < 0.93) return rng.chance(0.45) ? 'colonial' : (rng.chance(0.5) ? 'ruko' : 'shophouse');
    const r = rng.next();
    if (r < 0.33) return 'ruko';
    if (r < 0.55) return 'shophouse';
    if (r < 0.65) return 'warung';
    if (r < 0.79) return 'colonial';
    if (r < 0.9) return 'glass';
    return 'tower';
  }

  buildCity() {
    this.prepareFacadeMaterials();
    const rng = createRng(20261217);
    const track = this.track;
    const scene = this.scene;
    const signCursor = { i: 0 };
    const footprints = this._buildingsFootprints;
    const signPlaneGeo = new THREE.PlaneGeometry(1, 1);
    const tmp = this._tmp;

    // reserve zones (mosque / police post)
    const mosqueS = 0.285 * track.L;
    const mosqueHalf = 19;
    const footR = { x: 0, z: 0, r: 22 };

    for (const side of [-1, 1]) {
      let s = 2 + rng.range(0, 4);
      let guard = 0;
      while (s < track.L - 4 && guard++ < 500) {
        if (side === -1 && s < mosqueS + mosqueHalf && s + 10 > mosqueS - mosqueHalf) { s = mosqueS + mosqueHalf; continue; }
        const style = this.chooseStyle(s / track.L, side, rng);
        const floors = this.pickFloors(style, rng);
        let width, depth, setback;
        if (style === 'glass' || style === 'tower') {
          width = rng.range(13, 23); depth = rng.range(18, 28); setback = rng.range(1.2, 4.0);
        } else if (style === 'warung') {
          width = rng.range(6.5, 11); depth = rng.range(9, 13); setback = rng.range(0.3, 1.8);
        } else {
          width = rng.range(9, 20); depth = rng.range(12, 20); setback = rng.range(0.5, 3.2);
        }
        if (s + width > track.L - 2) break;
        const centreS = s + width / 2;
        const sample = track.pointAt(centreS, side * (ROAD.sidewalkOuter + setback + depth / 2), 0, tmp);
        // overlap check with existing footprints
        const rad = Math.hypot(width / 2, depth / 2) * 0.82;
        let blocked = false;
        for (const f of footprints) {
          if (Math.hypot(sample.x - f.x, sample.z - f.z) < rad + f.r) { blocked = true; break; }
        }
        if (blocked) { s += rng.range(1.5, 4.0); continue; }

        const height = floors * 3.1 + 0.9;
        const geo = buildBuildingGeometry(width, height, depth);
        const floorBucket = style === 'glass' || style === 'tower'
          ? (floors <= 9 ? 1 : (floors <= 12 && this._facadeMats[style].length > 1 ? 0 : 1))
          : (style === 'colonial' ? (floors <= 3 ? 0 : 1) : (floors <= 2 ? 0 : 1));
        const mat = this._facadeMats[style][clamp(floorBucket, 0, this._facadeMats[style].length - 1)];
        const mesh = new THREE.Mesh(geo, mat);
        // group faces road: rotation = yaw + side*PI/2
        const rotY = sample.yaw + side * Math.PI / 2;
        // position: facade point is at centre with lat = side*(sidewalkOuter + setback + depth/2)... geometry centred at 0 depth, so it's fine as centre.
        mesh.position.set(sample.x, Y_SIDEWALK, sample.z);
        mesh.rotation.y = rotY;
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        scene.add(mesh);
        this.buildingCount++;

        // rooftop water tank / AC on some low buildings
        if ((style === 'ruko' || style === 'shophouse' || style === 'warung') && rng.chance(0.35)) {
          const tankGeo = new THREE.BoxGeometry(1.9, 1.5, 1.5);
          const tankMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#6d7d8a'), roughness: 0.7, metalness: 0.25, envMapIntensity: 0.5 });
          const tank = new THREE.Mesh(tankGeo, tankMat);
          const localX = rng.range(-width * 0.25, width * 0.25);
          tank.position.set(sample.x, Y_SIDEWALK + height + 0.75, sample.z);
          // offset by local X along building tangent
          tank.position.x += Math.cos(rotY) * localX;
          tank.position.z += -Math.sin(rotY) * localX;
          tank.rotation.y = rotY;
          scene.add(tank);
        }

        footprints.push({ x: sample.x, z: sample.z, r: rad });

        // shop sign on the facade
        if (rng.chance(0.84)) {
          signCursor.i = (signCursor.i + rng.int(1, 5)) % SHOP_SIGNS.length;
          const idx = signCursor.i;
          const signW = Math.min(width * 0.86, 7.8);
          const signH = signW / 6.1;
          const signTex = this.getShopSignTex(idx);
          const signMat = new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false, fog: true });
          const sign = new THREE.Mesh(signPlaneGeo, signMat);
          sign.scale.set(signW, signH, 1);
          // facade front point (toward road) local z: geometry front at +depth/2 -> toward road due to rotY
          const signLat = side * (ROAD.sidewalkOuter + setback - 0.08);
          const sp = track.pointAt(centreS, signLat, 0, tmp);
          sign.position.set(sp.x, Y_SIDEWALK + Math.min(height * 0.72, 4.15), sp.z);
          sign.rotation.y = rotY;
          sign.matrixAutoUpdate = false;
          sign.updateMatrix();
          scene.add(sign);
        }
        s += width + rng.range(0.5, 2.8);
        if (rng.chance(0.12)) s += rng.range(2.0, 4.5); // alley gap
      }
    }

    this.buildMosque(mosqueS, -1);
    this.buildPolicePost(0.952 * track.L, 1);
    this.buildGatesAndGantries(rng);
    this.buildBillboards(rng);
    this.buildLamps(rng);
    this.buildSigns(rng);
    this.buildWarungCluster(rng);
    this.buildProps(rng);
    this.buildPedestrians(rng);
  }

  pickFloors(style, rng) {
    switch (style) {
      case 'glass': return rng.int(8, 13);
      case 'tower': return rng.int(10, 17);
      case 'colonial': return rng.int(2, 4);
      case 'warung': return rng.int(1, 2);
      case 'shophouse': return rng.int(2, 4);
      default: return rng.int(2, 4);
    }
  }

  buildMosque(sCentre, side) {
    const track = this.track;
    const sample = track.pointAt(sCentre, side * (ROAD.sidewalkOuter + 2.2), 0, {});
    const rotY = sample.yaw + side * Math.PI / 2;
    const g = new THREE.Group();
    g.position.set(sample.x, Y_SIDEWALK, sample.z);
    g.rotation.y = rotY;
    const scene = this.scene;

    const tex = createFacadeTexture({ style: 'colonial', floors: 3, wide: 1.6, base: '#efe3cf', seed: 4242, lit: 0.5 });
    const baseMat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.3, roughness: 0.7, metalness: 0.04, envMapIntensity: 0.4 });
    const W = 27, H = 12.5, D = 19;
    const base = new THREE.Mesh(buildBuildingGeometry(W, H, D), baseMat);
    base.position.z = -D / 2; // facade at z = 0
    g.add(base);

    const greenMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#2c7a63'), roughness: 0.34, metalness: 0.38, envMapIntensity: 1.0 });
    const creamMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#f1e4cc'), roughness: 0.5, metalness: 0.15, envMapIntensity: 0.7 });
    const goldMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#e2b44b'), roughness: 0.28, metalness: 0.85, envMapIntensity: 1.2 });

    const dome = new THREE.Mesh(new THREE.SphereGeometry(6.4, 32, 20, 0, Math.PI * 2, 0, Math.PI / 2), greenMat);
    dome.position.set(0, H + 0.05, -D * 0.48);
    dome.scale.y = 0.92;
    g.add(dome);
    // dome base ring
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(6.55, 6.7, 0.9, 32), greenMat);
    ring.position.set(0, H + 0.35, -D * 0.48);
    g.add(ring);
    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.32, 2.0, 8), goldMat);
    finial.position.set(0, H + 6.4, -D * 0.48);
    g.add(finial);

    // minaret with balcony rings
    const minaret = new THREE.Group();
    minaret.position.set(-W * 0.44, 0, 0.6);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.25, 22, 16), creamMat);
    shaft.position.y = 11;
    minaret.add(shaft);
    const balcony = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.7, 0.7, 16), greenMat);
    balcony.position.y = 16.2;
    minaret.add(balcony);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1.25, 3.4, 16), greenMat);
    cap.position.y = 24.2;
    minaret.add(cap);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.36, 12, 8), goldMat);
    orb.position.y = 26.1;
    minaret.add(orb);
    g.add(minaret);

    // sign (faces road, local +Z)
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(9.2, 1.5), new THREE.MeshBasicMaterial({
      map: createShopSignTexture({ text: 'MASJID AGUNG SENOPATI', sub: 'KEMANG • JAKARTA SELATAN', bg: '#0c4a3b', fg: '#fff2d5', accent: '#ffcf6e' }),
      toneMapped: false, fog: true,
    }));
    sign.position.set(0, H * 0.62, 0.06);
    g.add(sign);

    scene.add(g);
    // reserve footprint so nearby buildings won't crowd the mosque (also prevents duplicates in placement)
    this._buildingsFootprints.push({ x: sample.x, z: sample.z, r: 20 });
  }

  buildPolicePost(sPos, side) {
    const track = this.track;
    const smp = track.pointAt(sPos, side * (ROAD.sidewalkOuter + 1.0), 0, {});
    const rotY = smp.yaw + side * Math.PI / 2;
    const g = new THREE.Group();
    g.position.set(smp.x, Y_SIDEWALK, smp.z);
    g.rotation.y = rotY;
    const blueMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#1e3f86'), roughness: 0.6, metalness: 0.1 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#e9e4d4'), roughness: 0.65, metalness: 0.05 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.9, 3.2), blueMat);
    body.position.set(0, 1.45, -1.7);
    g.add(body);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(5.1, 0.35, 3.7), whiteMat);
    roof.position.set(0, 3.05, -1.7);
    g.add(roof);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.8), new THREE.MeshBasicMaterial({
      map: createShopSignTexture({ text: 'POS POLISI SENOPATI', sub: 'SIAGA 24 JAM • POLRES JAKSEL', bg: '#0d2f66', fg: '#fff4dc', accent: '#ffc94e' }),
      toneMapped: false, fog: true,
    }));
    sign.position.set(0, 2.35, 0.02);
    g.add(sign);
    this.scene.add(g);
  }

  // ── gates, checkpoint arches, direction gantries ──
  buildGatesAndGantries(rng) {
    const track = this.track;
    const steelMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#232b36'), roughness: 0.55, metalness: 0.7, envMapIntensity: 0.9 });
    const neonTeal = new THREE.MeshBasicMaterial({ color: new THREE.Color('#35f0e0'), toneMapped: false });
    const neonOrange = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff7a22'), toneMapped: false });

    const cpFractions = [0.25, 0.52, 0.78];
    const cpNames = ['CHECKPOINT 1', 'CHECKPOINT 2', 'CHECKPOINT 3'];
    const cpSubs = ['SENOPATI', 'KEMANG RAYA', 'SUDIRMAN'];

    const makeGate = (s, text, sub, opts = {}) => {
      const smp = track.sample(s, {});
      const rotY = smp.yaw + Math.PI;
      const group = new THREE.Group();
      group.position.set(smp.x, 0, smp.z);
      group.rotation.y = rotY;

      const boxes = [
        // pillars + bases
        { w: 0.75, h: 10.4, d: 0.75, x: -12.95, y: 5.2, z: 0 },
        { w: 0.75, h: 10.4, d: 0.75, x: 12.95, y: 5.2, z: 0 },
        { w: 1.55, h: 0.9, d: 1.5, x: -12.95, y: 0.45, z: 0 },
        { w: 1.55, h: 0.9, d: 1.5, x: 12.95, y: 0.45, z: 0 },
        // truss beam
        { w: 27.4, h: 0.8, d: 0.85, x: 0, y: 10.5, z: 0 },
        { w: 27.4, h: 0.4, d: 0.5, x: 0, y: 11.35, z: 0 },
        // diagonal bracing over the roadway
        { w: 0.22, h: 2.2, d: 0.4, x: -10.5, y: 9.9, z: 0.05, rz: 0.62 },
        { w: 0.22, h: 2.2, d: 0.4, x: -6.2, y: 9.9, z: 0.05, rz: -0.62 },
        { w: 0.22, h: 2.2, d: 0.4, x: 6.2, y: 9.9, z: 0.05, rz: 0.62 },
        { w: 0.22, h: 2.2, d: 0.4, x: 10.5, y: 9.9, z: 0.05, rz: -0.62 },
        // hanging sign brackets
        { w: 0.2, h: 2.2, d: 0.35, x: -8.8, y: 10.0, z: 0.28 },
        { w: 0.2, h: 2.2, d: 0.35, x: 8.8, y: 10.0, z: 0.28 },
      ];
      const truss = mergeBoxes(boxes, steelMat);
      truss.matrixAutoUpdate = false; truss.updateMatrix();
      group.add(truss);

      // neon light strips
      const neonBoxes = [
        { w: 0.17, h: 8.0, d: 0.2, x: -12.55, y: 5.3, z: 0.43 },
        { w: 0.17, h: 8.0, d: 0.2, x: 12.55, y: 5.3, z: 0.43 },
        { w: 22.5, h: 0.16, d: 0.2, x: 0, y: 11.68, z: 0.3 },
      ];
      const neonMat = opts.finish ? neonOrange.clone() : neonTeal.clone();
      const neon = mergeBoxes(neonBoxes, neonMat);
      neon.matrixAutoUpdate = false; neon.updateMatrix();
      group.add(neon);

      const bannerW = opts.finish ? 20.8 : 18.4, bannerH = opts.finish ? 4.0 : 3.35;
      const bannerTex = createGateBannerTexture({ text, sub, finish: !!opts.finish });
      const bannerMat = new THREE.MeshBasicMaterial({ map: bannerTex, toneMapped: false, fog: true, side: THREE.DoubleSide });
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(bannerW, bannerH), bannerMat);
      banner.position.set(0, opts.finish ? 7.95 : 8.15, 0.48);
      group.add(banner);

      this.scene.add(group);
      return { group, banner, bannerMat, neonMat, bannerW, bannerH, pulse: 0, baseNeon: neonMat.color.clone(), finish: !!opts.finish };
    };

    const finishGate = makeGate(0.0, 'FINISH', 'SENGIT JAKARTA RUSH', { finish: true });
    finishGate.checkpointIndex = -1;
    this.finishGate = finishGate;
    this.gates.push(finishGate);
    for (let i = 0; i < cpFractions.length; i++) {
      const gate = makeGate(cpFractions[i] * track.L, cpNames[i], cpSubs[i], {});
      gate.checkpointIndex = i;
      gate.cpFraction = cpFractions[i];
      this.gates.push(gate);
    }

    // green directional gantries
    const directionSpecs = [
      { frac: 0.13, lines: [{ to: 'SCBD', dist: '1,5 km' }, { to: 'BLOK M', dist: '3 km' }, { to: 'MONAS', dist: '7 km' }] },
      { frac: 0.62, lines: [{ to: 'KEMANG', dist: '800 m', arrow: 'right' }, { to: 'PATRA', dist: '2 km' }, { to: 'CILANDAK', dist: '4 km' }] },
      { frac: 0.89, lines: [{ to: 'SENOPATI', dist: '500 m' }, { to: 'SUDIRMAN', dist: '1,2 km', arrow: 'right' }] },
    ];
    for (const spec of directionSpecs) {
      const s = spec.frac * track.L;
      const smp = track.sample(s, {});
      const group = new THREE.Group();
      group.position.set(smp.x, 0, smp.z);
      group.rotation.y = smp.yaw + Math.PI;
      const boxes = [
        { w: 0.55, h: 9.4, d: 0.55, x: -12.95, y: 4.7, z: 0 },
        { w: 0.55, h: 9.4, d: 0.55, x: 12.95, y: 4.7, z: 0 },
        { w: 27, h: 0.55, d: 0.6, x: 0, y: 9.4, z: 0 },
        { w: 13.6, h: 0.25, d: 0.3, x: 0, y: 6.2, z: 0.3 },
        { w: 0.2, h: 2.0, d: 0.3, x: -6.7, y: 7.2, z: 0.3 },
        { w: 0.2, h: 2.0, d: 0.3, x: 6.7, y: 7.2, z: 0.3 },
      ];
      const truss = mergeBoxes(boxes, steelMat);
      group.add(truss);
      const tex = createDirectionSignTexture(spec.lines);
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(13.0, 4.1), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, fog: true, side: THREE.DoubleSide }));
      plate.position.set(0, 8.1, 0.45);
      group.add(plate);
      this.scene.add(group);
    }
  }

  // ── billboards ──
  buildBillboards(rng) {
    const track = this.track;
    const metalMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#202833'), roughness: 0.5, metalness: 0.75, envMapIntensity: 1.0 });
    const specs = [
      { frac: 0.07, side: 1 }, { frac: 0.19, side: -1 }, { frac: 0.33, side: 1 }, { frac: 0.43, side: -1 },
      { frac: 0.56, side: 1 }, { frac: 0.66, side: -1 }, { frac: 0.80, side: 1 }, { frac: 0.91, side: -1 },
    ];
    const planeGeo = new THREE.PlaneGeometry(11.8, 5.4);
    specs.forEach((spec, idx) => {
      const s = spec.frac * track.L;
      const side = spec.side;
      const smp = track.pointAt(s, side * 14.4, 0, {});
      const rotY = smp.yaw + side * Math.PI / 2;
      const group = new THREE.Group();
      group.position.set(smp.x, 0, smp.z);
      group.rotation.y = rotY;
      // frame + poles + catwalk (merged into one steel mesh)
      const frame = mergeBoxes([
        { w: 12.5, h: 6.1, d: 0.5, x: 0, y: 10.7, z: -0.35 },
        { w: 0.42, h: 10.2, d: 0.42, x: -4.4, y: 5.2, z: -0.42 },
        { w: 0.42, h: 10.2, d: 0.42, x: 4.4, y: 5.2, z: -0.42 },
        { w: 12.2, h: 0.16, d: 0.9, x: 0, y: 7.65, z: 0.15 },
        { w: 0.22, h: 0.22, d: 0.56, x: -3.2, y: 14.0, z: 0.0 },
        { w: 0.22, h: 0.22, d: 0.56, x: 3.2, y: 14.0, z: 0.0 },
      ], metalMat);
      group.add(frame);
      const tex = createBillboardTexture(this.config.sponsors[idx % this.config.sponsors.length], this.config.game.title);
      const material = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, fog: true });
      const plane = new THREE.Mesh(planeGeo, material);
      plane.position.set(0, 10.7, 0.02);
      group.add(plane);
      // small glowing trim bar under the screen
      const bar = new THREE.Mesh(new THREE.BoxGeometry(11.9, 0.14, 0.12), new THREE.MeshBasicMaterial({ color: new THREE.Color(this.config.sponsors[idx % this.config.sponsors.length].accent), toneMapped: false }));
      bar.position.set(0, 7.86, 0.62);
      group.add(bar);
      this.scene.add(group);
      this.billboards.push({ plane, material, tex, frame, bar, idx, side, s });
      // glow pool under each billboard near road
      this.glowSpecs.push({ s: s, lat: side * 5.2, scale: 12, color: [1.0, 0.55, 0.25] });
    });
  }

  updateBillboards(cfg, force = false) {
    this.config = cfg;
    for (const b of this.billboards) {
      const sponsor = cfg.sponsors[b.idx % cfg.sponsors.length];
      const newTex = createBillboardTexture(sponsor, cfg.game.title || 'SENGIT');
      b.material.map = newTex;
      b.material.needsUpdate = true;
      if (b.tex && b.tex !== newTex) b.tex.dispose();
      b.tex = newTex;
      b.bar.material.color.set(sponsor.accent);
      b.bar.material.needsUpdate = true;
    }
    // finish gate banner carries sponsor line + title
    this.updateFinishBanner(cfg);
  }

  updateFinishBanner(cfg, sub = null) {
    if (!this.finishGate) return;
    const sponsor = cfg.sponsors[0] || { name: 'SENGIT' };
    const text = 'FINISH';
    const subline = `${cfg.game.title || 'SENGIT'} • ${sponsor.name}`;
    const tex = createGateBannerTexture({ text, sub: subline, finish: true });
    this.finishGate.bannerMat.map = tex;
    this.finishGate.bannerMat.needsUpdate = true;
    if (this.finishGate.bannerTexOLD && this.finishGate.bannerTexOLD !== tex) this.finishGate.bannerTexOLD.dispose();
    this.finishGate.bannerTexOLD = tex;
  }

  // ── street lamps (Poly Haven CC0 model, instanced) ──
  buildLamps(rng) {
    const track = this.track;
    const lampScene = this.assets.models.lamp;
    const transforms = [];
    const count = Math.floor(track.L / 64);
    for (let i = 0; i < count; i++) {
      const s = (i + 0.35) * (track.L / count);
      const side = i % 2 === 0 ? 1 : -1;
      const p = track.pointAt(s, side * 13.35, 0, {});
      transforms.push({ x: p.x, y: Y_SIDEWALK - 0.02, z: p.z, rotY: p.yaw + rng.range(-0.2, 0.2), scale: 1.82 });
      // warm light pool on the road near the lamp
      this.glowSpecs.push({ s, lat: side * 5.6, scale: 14, color: [1.0, 0.62, 0.28] });
    }
    // scale lamp geometry via instance scale; the model base sits at y=0
    const inst = instanceGLTF(lampScene, transforms, { envMapIntensity: 0.9 });
    this.scene.add(inst);
    this.lampCount = count;
  }

  // ── street name signs, traffic signs (instanced poles) ──
  buildSigns(rng) {
    const track = this.track;
    const names = ROAD.directionNames;
    const groups = new Map(); // key -> {texture, items:[{x,z,rotY,w,h,y}]}
    const polePositions = [];

    // street name signs every ~74m, mostly on the race (left) side
    const streetCount = Math.floor(track.L / 74);
    for (let i = 0; i < streetCount; i++) {
      const s = (i + 0.12) * (track.L / streetCount);
      const side = i % 4 === 0 ? 1 : -1;
      const name = names[i % names.length];
      const p = track.pointAt(s, side * 13.25, 0, {});
      const tex = this.getStreetSignTexture(name);
      if (!groups.has(tex.uuid)) groups.set(tex.uuid, { texture: tex, items: [] });
      groups.get(tex.uuid).items.push({ x: p.x, z: p.z, rotY: p.yaw + Math.PI, w: 2.55, h: 0.8, y: 3.25 });
      polePositions.push({ x: p.x, z: p.z });
    }

    // traffic signs
    const kinds = ['speed', 'warn', 'oneway', 'slow'];
    const trafficCount = Math.floor(track.L / 128);
    for (let i = 0; i < trafficCount; i++) {
      const s = (i + 0.55) * (track.L / trafficCount);
      const side = i % 2 === 0 ? -1 : 1;
      const kind = kinds[i % kinds.length];
      const tex = createTrafficSignTexture(kind);
      if (!groups.has(tex.uuid)) groups.set(tex.uuid, { texture: tex, items: [] });
      const p = track.pointAt(s, side * 13.0, 0, {});
      groups.get(tex.uuid).items.push({ x: p.x, z: p.z, rotY: p.yaw + Math.PI, w: 0.98, h: 0.98, y: 2.9 });
      polePositions.push({ x: p.x, z: p.z });
    }

    const planeGeo = new THREE.PlaneGeometry(1, 1);
    for (const g of groups.values()) {
      const mat = new THREE.MeshBasicMaterial({ map: g.texture, toneMapped: false, fog: true, side: THREE.DoubleSide });
      const inst = new THREE.InstancedMesh(planeGeo, mat, g.items.length);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pv = new THREE.Vector3(), sv = new THREE.Vector3();
      g.items.forEach((it, i) => {
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), it.rotY);
        pv.set(it.x, it.y, it.z);
        sv.set(it.w, it.h, 1);
        m.compose(pv, q, sv);
        inst.setMatrixAt(i, m);
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.frustumCulled = false;
      this.scene.add(inst);
    }

    // poles (instanced cylinder)
    const poleGeo = new THREE.CylinderGeometry(0.065, 0.075, 3.2, 6);
    poleGeo.translate(0, 1.6 + Y_SIDEWALK, 0);
    const poleMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#3a424b'), roughness: 0.55, metalness: 0.6, envMapIntensity: 0.7 });
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, polePositions.length);
    const m = new THREE.Matrix4();
    polePositions.forEach((p, i) => {
      m.makeTranslation(p.x, 0, p.z);
      poles.setMatrixAt(i, m);
    });
    poles.instanceMatrix.needsUpdate = true;
    poles.frustumCulled = false;
    this.scene.add(poles);
  }

  // ── street-food warung carts + glow lanterns ──
  buildWarungCluster(rng) {
    const track = this.track;
    const woodMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#4a2d1a'), roughness: 0.82, metalness: 0.04, envMapIntensity: 0.35 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: new THREE.Color('#1b1e24'), roughness: 0.55, metalness: 0.55, envMapIntensity: 0.6 });
    const canopyMat = new THREE.MeshStandardMaterial({ map: createStripedAwningTexture(), side: THREE.DoubleSide, roughness: 0.85, metalness: 0.02, envMapIntensity: 0.3 });
    canopyMat.map.wrapS = canopyMat.map.wrapT = THREE.RepeatWrapping;
    const panelMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb257'), toneMapped: false });
    const bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff0b8'), toneMapped: false });
    const steamEmitter = [];

    const cartSigns = [0, 2, 4, 5, 8, 9, 12, 18]; // BAKSO, MIE, SATE, BATIK?, NASI GORENG, PECEL, JAJANAN, SOTO
    const specs = [
      { frac: 0.055, side: 1 }, { frac: 0.071, side: 1 }, { frac: 0.087, side: 1 },
      { frac: 0.118, side: -1 }, { frac: 0.135, side: -1 },
      { frac: 0.212, side: 1 }, { frac: 0.228, side: 1 },
      { frac: 0.455, side: -1 }, { frac: 0.468, side: -1 },
      { frac: 0.842, side: 1 },
    ];
    specs.forEach((spec, idx) => {
      const s = spec.frac * track.L;
      const side = spec.side;
      const p = track.pointAt(s, side * 13.7, 0, {});
      const rotY = p.yaw + side * Math.PI / 2; // local +Z toward road
      const g = new THREE.Group();
      g.position.set(p.x, Y_SIDEWALK, p.z);
      g.rotation.y = rotY;

      const body = new THREE.Mesh(new THREE.BoxGeometry(2.35, 1.0, 1.2), woodMat);
      body.position.set(0, 0.62, -0.15);
      g.add(body);
      const counter = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.12, 1.42), new THREE.MeshStandardMaterial({ color: new THREE.Color('#77543a'), roughness: 0.7 }));
      counter.position.set(0, 1.16, -0.15);
      g.add(counter);
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.52), panelMat);
      panel.position.set(0, 0.66, 0.46);
      g.add(panel);
      // wheels
      const wheelGeo = new THREE.CylinderGeometry(0.27, 0.27, 0.12, 12);
      wheelGeo.rotateZ(Math.PI / 2);
      const w1 = new THREE.Mesh(wheelGeo, darkMetal); w1.position.set(-0.78, 0.27, 0.42); g.add(w1);
      const w2 = new THREE.Mesh(wheelGeo, darkMetal); w2.position.set(0.78, 0.27, 0.42); g.add(w2);
      // canopy
      const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.48, 0.52, 12, 1, true), canopyMat);
      canopy.position.set(0, 2.6, -0.1);
      canopy.scale.set(1.05, 1, 1.0);
      g.add(canopy);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.4, 6), darkMetal);
      pole.position.set(0, 1.9, -0.1);
      g.add(pole);
      // lanterns (two bulbs merged)
      const bulbGeo = new THREE.SphereGeometry(0.11, 10, 8);
      const bulb1 = new THREE.Mesh(bulbGeo, bulbMat); bulb1.position.set(-0.55, 2.32, 0.35); g.add(bulb1);
      const bulb2 = new THREE.Mesh(bulbGeo, bulbMat); bulb2.position.set(0.55, 2.32, 0.35); g.add(bulb2);
      // sign board
      const def = SHOP_SIGNS[cartSigns[idx % cartSigns.length]];
      const signTex = this.getShopSignTex(cartSigns[idx % cartSigns.length]);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.345), new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false, fog: true }));
      sign.position.set(0, 1.82, 0.3);
      g.add(sign);

      this.scene.add(g);
      // lantern glow on sidewalk/cart
      const gp = track.pointAt(s, side * 11.8, 0, {});
      this.glowSpecs.push({ s, lat: side * 11.8, scale: 5.5, color: [1.0, 0.68, 0.3] });
      // steam emitter world position (local 0, 1.5, 0.6)
      const wx = p.x + Math.sin(rotY) * 0.6, wz = p.z + Math.cos(rotY) * 0.6;
      this.steamPoints.push({ x: wx, y: Y_SIDEWALK + 1.2, z: wz, rate: 5 });
    });
  }

  // ── Poly Haven potted plants + covered cars as road hazards / parked props ──
  buildProps(rng) {
    const track = this.track;
    // potted plants along the sidewalks (instanced GLB)
    const plantScene = this.assets.models.plant;
    const plantT = [];
    const nPlants = 26;
    for (let i = 0; i < nPlants; i++) {
      const s = (i + rng.range(0.1, 0.9)) * (track.L / nPlants);
      const side = rng.chance(0.5) ? 1 : -1;
      const latAbs = rng.range(14.9, 15.5);
      const p = track.pointAt(s, side * latAbs, 0, {});
      plantT.push({ x: p.x, y: Y_SIDEWALK - 0.07, z: p.z, rotY: rng.range(0, Math.PI * 2), scale: rng.range(1.9, 3.1) });
    }
    const plants = instanceGLTF(plantScene, plantT, { envMapIntensity: 0.5 });
    this.scene.add(plants);

    // covered cars: hazards in the free outer race lane + a few parked on the sidewalk
    const coveredScene = this.assets.models.covered;
    const hazardDefs = this.hazardDefs = [
      { s: 0.175 * track.L, lat: -10.6, halfW: 0.8, halfL: 2.3 },
      { s: 0.42 * track.L, lat: -10.6, halfW: 0.8, halfL: 2.3 },
      { s: 0.66 * track.L, lat: -10.6, halfW: 0.8, halfL: 2.3 },
      { s: 0.87 * track.L, lat: -10.6, halfW: 0.8, halfL: 2.3 },
    ];
    const coveredT = [];
    for (const h of hazardDefs) {
      const p = track.pointAt(h.s, h.lat, 0, {});
      coveredT.push({ x: p.x, y: 0.3, z: p.z, rotY: p.yaw, scale: 1.0 });
    }
    // parked covered cars on the pavement / near police post
    const parked = [{ s: 0.30 * track.L, side: -1, latAbs: 14.1 }, { s: 0.61 * track.L, side: 1, latAbs: 14.2 }, { s: 0.955 * track.L, side: -1, latAbs: 14.3 }];
    for (const pk of parked) {
      const p = track.pointAt(pk.s, pk.side * pk.latAbs, 0, {});
      coveredT.push({ x: p.x, y: Y_SIDEWALK + 0.3, z: p.z, rotY: p.yaw + pk.side * 0.4, scale: 1.0 });
    }
    const covered = instanceGLTF(coveredScene, coveredT, { castShadow: true, envMapIntensity: 0.7 });
    this.scene.add(covered);
  }

  buildPedestrians(rng) {
    const track = this.track;
    const count = 58;
    const bodyGeo = new THREE.CapsuleGeometry(0.22, 0.7, 3, 7);
    const headGeo = new THREE.SphereGeometry(0.165, 10, 8);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.02, envMapIntensity: 0.3 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0.02, envMapIntensity: 0.35 });
    const bodies = new THREE.InstancedMesh(bodyGeo, bodyMat, count);
    const heads = new THREE.InstancedMesh(headGeo, headMat, count);
    const shirts = ['#d94a3c', '#2b9e97', '#e19a3a', '#3b5c9c', '#d8c9a8', '#7b4f9e', '#59793b', '#b5486c', '#e8e2d2', '#c44a2c'];
    const skins = ['#c98e62', '#a9714a', '#e0b08a', '#b5825d', '#d29a70'];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pv = new THREE.Vector3(), sv = new THREE.Vector3();
    const sc = new THREE.Vector3(1, 1, 1);
    const col = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const s = ((i + rng.range(0.0, 1.0)) / count) * track.L;
      const side = rng.chance(0.5) ? 1 : -1;
      const p = track.pointAt(s, side * rng.range(13.1, 15.25), 0, {});
      const rotY = rng.range(0, Math.PI * 2);
      const scale = rng.range(0.86, 1.08);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
      pv.set(p.x, Y_SIDEWALK + 0.58 * scale, p.z);
      sc.set(scale, scale, scale);
      m.compose(pv, q, sc);
      bodies.setMatrixAt(i, m);
      bodies.setColorAt(i, col.set(rng.pick(shirts)));
      pv.set(p.x, Y_SIDEWALK + 1.30 * scale, p.z);
      m.compose(pv, q, sc);
      heads.setMatrixAt(i, m);
      heads.setColorAt(i, col.set(rng.pick(skins)));
    }
    bodies.instanceMatrix.needsUpdate = true;
    bodies.instanceColor.needsUpdate = true;
    heads.instanceMatrix.needsUpdate = true;
    heads.instanceColor.needsUpdate = true;
    bodies.frustumCulled = false; heads.frustumCulled = false;
    bodies.castShadow = false;
    this.scene.add(bodies, heads);
    this.pedestrianCount = count;
  }

  finalizeGlowPools() {
    const specs = this.glowSpecs;
    if (!specs.length) return;
    const glowTex = createGlowTexture();
    const geo = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.MeshBasicMaterial({
      map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      toneMapped: false, opacity: 0.62, fog: false,
    });
    const inst = new THREE.InstancedMesh(geo, mat, specs.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pv = new THREE.Vector3(), sv = new THREE.Vector3();
    const col = new THREE.Color();
    q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
    specs.forEach((sp, i) => {
      const p = this.track.pointAt(sp.s, sp.lat, 0, {});
      pv.set(p.x, 0.035, p.z);
      sv.set(sp.scale, sp.scale, 1);
      m.compose(pv, q, sv);
      inst.setMatrixAt(i, m);
      const c = sp.color || [1, 0.6, 0.28];
      col.setRGB(c[0], c[1], c[2]);
      inst.setColorAt(i, col);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.instanceColor.needsUpdate = true;
    inst.frustumCulled = false;
    inst.renderOrder = 3;
    this.scene.add(inst);
    this.glowPools = inst;
  }

  pulseGate(checkpointIndex) {
    for (const g of this.gates) {
      if (g.checkpointIndex === checkpointIndex) { g.pulse = 1; return g; }
    }
    return null;
  }

  flashFinish() {
    if (this.finishGate) this.finishGate.pulse = 1;
  }

  update(dt, time) {
    this._time += dt;
    for (const g of this.gates) {
      if (g.pulse > 0) {
        g.pulse = Math.max(0, g.pulse - dt * 0.9);
      }
      const p = g.pulse;
      g.banner.scale.setScalar(1 + 0.035 * p);
      // tint banner toward white-hot on pulse
      const base = g.finish ? 1.0 : 1.0;
      if (g.finish) g.bannerMat.color.setRGB(base + p * 0.8, base + p * 0.55, base + p * 0.3);
      else g.bannerMat.color.setRGB(base + p * 0.25, base + p * 0.9, base + p * 0.95);
      g.neonMat.color.copy(g.baseNeon).multiplyScalar(1 + p * 1.6);
    }
  }
}
