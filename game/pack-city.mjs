// Pack the three Poly Haven props into one request each on the public site.
// Keep the original mesh, JPEG bytes, licensing and editable glTFs unchanged.
import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';

function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
}

function align(data, fill=0) {
  return Buffer.concat([data, Buffer.alloc((4 - data.length % 4) % 4, fill)]);
}

function pack(name) {
  const dir = new URL('./public/assets/models/'+name+'/', import.meta.url);
  function read(file) {
    const path = new URL(file, dir);
    assert(path.href.startsWith(dir.href));
    return readFileSync(path);
  }
  const gltf = JSON.parse(read(name+'.gltf'));
  assert.equal(gltf.buffers.length, 1);
  const mesh = read(gltf.buffers[0].uri);
  assert.equal(mesh.length, gltf.buffers[0].byteLength);
  const chunks = [align(mesh)];
  let size = chunks[0].length;
  const seen = new Map();
  for (const image of gltf.images) {
    assert.equal(image.mimeType,'image/jpeg');
    if (!seen.has(image.uri)) {
      const payload = read(image.uri);
      seen.set(image.uri, gltf.bufferViews.length);
      gltf.bufferViews.push({buffer:0,byteOffset:size,byteLength:payload.length});
      const bytes = align(payload);
      chunks.push(bytes);
      size += bytes.length;
    }
    image.bufferView = seen.get(image.uri);
    delete image.uri;
  }
  gltf.buffers = [{byteLength:size}];
  const json = align(Buffer.from(JSON.stringify(gltf)), 0x20);
  const length = 12 + 8 + json.length + 8 + size;
  return Buffer.concat([Buffer.from('glTF'),u32(2),u32(length),u32(json.length),
    Buffer.from('JSON'),json,u32(size),Buffer.from('BIN\0'),...chunks]);
}

export function cityAssets() {
  return {
    name:'sengit-city-assets',
    apply:'build',
    buildStart() {
      for (const name of ['street_lamp_01','potted_plant_02','covered_car']) {
        this.emitFile({type:'asset',fileName:'assets/props/'+name+'.glb',source:pack(name)});
      }
    },
  };
}
