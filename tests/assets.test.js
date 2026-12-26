import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
const asset = (path) => readFileSync(new URL('../assets/' + path, import.meta.url));
const inflate = (path) => gunzipSync(asset(path));
test('SG-1 draw ranges and texture dimensions match the shipped buffers', () => {
  const map = JSON.parse(asset('maps/sg1.json'));
  const geometry = inflate('maps/sg1.mesh.bin');
  const end = Math.max(...map.batches.map(([, , first, count]) => first + count));
  assert.equal(geometry.length, end * 56);
  assert.equal(map.cars.length, 2);
  assert.equal(inflate('textures/labels.bin').length, 2048 * 768);
  assert.equal(inflate('textures/hyperion.bin').length, 1184 * 568);
  assert.equal(asset('textures/sg1-light.jpg').readUInt16BE(), 0xffd8);
});
test('Legioner GLB includes weapon animations and textures', () => {
  const glb = inflate('models/Legioner-RPK29.glb.bin');
  assert.equal(glb.toString('ascii', 0, 4), 'glTF');
  assert.equal(glb.readUInt32LE(8), glb.length);
  const model = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
  assert.ok(model.animations.some((a) => a.name === 'RPK_Reload'));
  assert.ok(model.images.length && model.images.every((i) => i.bufferView !== undefined));
});
