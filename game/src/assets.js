import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

const texLoader = new THREE.TextureLoader();
const gltfLoader = new GLTFLoader();
const hdrLoader = new HDRLoader();

async function loadTexture(url, opts = {}) {
  const tex = await texLoader.loadAsync(url);
  if (opts.color !== false) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = opts.anisotropy ?? 8;
  if (opts.repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

async function loadHDR(url) {
  const tex = await hdrLoader.loadAsync(url);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  return tex;
}

async function loadGLTF(name) {
  const url = import.meta.env.PROD
    ? './assets/props/' + name + '.glb'
    : './assets/models/' + name + '/' + name + '.gltf';
  return gltfLoader.loadAsync(url);
}

// PBR set for the asphalt + sidewalk, downloaded from Poly Haven (CC0).
export async function loadWorldTextures() {
  const [asphaltDiff, asphaltNor, asphaltRough, sidewalkDiff, sidewalkNor, sidewalkRough] = await Promise.all([
    loadTexture('./assets/textures/asphalt_diff.jpg', { repeat: true }),
    loadTexture('./assets/textures/asphalt_nor.jpg', { color: false, repeat: true }),
    loadTexture('./assets/textures/asphalt_rough.jpg', { color: false, repeat: true }),
    loadTexture('./assets/textures/sidewalk_diff.jpg', { repeat: true }),
    loadTexture('./assets/textures/sidewalk_nor.jpg', { color: false, repeat: true }),
    loadTexture('./assets/textures/sidewalk_rough.jpg', { color: false, repeat: true }),
  ]);
  return { asphaltDiff, asphaltNor, asphaltRough, sidewalkDiff, sidewalkNor, sidewalkRough };
}

export async function loadEnvMap(renderer) {
  const hdr = await loadHDR('./assets/hdri/sunset_jhbcentral_1k.hdr');
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const env = pmrem.fromEquirectangular(hdr).texture;
  hdr.dispose();
  pmrem.dispose();
  return env;
}

// Loads the three Poly Haven CC0 models used in the streetscape.
export async function loadCityModels() {
  const [lamp, plant, covered] = await Promise.all([
    loadGLTF('street_lamp_01'),
    loadGLTF('potted_plant_02'),
    loadGLTF('covered_car'),
  ]);
  return { lamp: lamp.scene, plant: plant.scene, covered: covered.scene };
}

// Loads the Kenney Car Kit CC0 GLBs used for traffic. Each model is baked to a single
// merged mesh (all nodes share one colormap material) to keep draw calls low.
export async function loadTrafficModels(names) {
  const out = {};
  const entries = await Promise.all(names.map(async (name) => {
    const gltf = await gltfLoader.loadAsync(`./assets/models/traffic/${name}.glb`);
    return [name, gltf.scene];
  }));
  for (const [name, scene] of entries) out[name] = scene;
  return out;
}
