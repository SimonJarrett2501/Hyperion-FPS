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

test('directional tracks are looped, affect both legs and leave the arms free', () => {
  const glb = inflate('models/Legioner-RPK29.glb.bin');
  const offset = glb.readUInt32LE(12) + 28;
  const g = JSON.parse(glb.toString('utf8', 20, offset - 8));
  for (const key of ['Walk', 'Run', 'Crouch']) {
    for (const suffix of ['Back', 'Left', 'Right', ...(key === 'Crouch' ? ['Forward'] : [])]) {
      const clip = g.animations.find((c) => c.name === key + suffix);
      assert.ok(clip, key + suffix);
      const bones = clip.channels.map((c) => g.nodes[c.target.node].name);
      for (const b of ['Thigh.L', 'Thigh.R', 'Shin.L', 'Shin.R', 'Foot.R', 'Foot.L'])
        assert.ok(bones.includes(b));
      assert.ok(bones.every((n) => /^(Pelvis|Thigh|Shin|Foot|Tasset)/.test(n)));
      for (const sampler of clip.samplers) {
        const a = g.accessors[sampler.output];
        const begin = offset + g.bufferViews[a.bufferView].byteOffset + (a.byteOffset || 0);
        const stride = a.type === 'VEC4' ? 16 : 12;
        const at = (i) => glb.subarray(begin + i * stride, begin + (i + 1) * stride);
        assert.deepEqual(at(0), at(a.count - 1));
      }
    }
  }
});
