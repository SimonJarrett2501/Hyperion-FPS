import { local, mul, dot } from '../src/core/math.js';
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

test('reload keeps the left elbow bent at pickup without a sudden roll on either sweep', () => {
  const glb = inflate('models/Legioner-RPK29.glb.bin');
  const base = 28 + glb.readUInt32LE(12);
  const g = JSON.parse(glb.toString('utf8', 20, base - 8));
  const clip = g.animations.find((a) => a.name === 'RPK_Reload');
  function values(id, components) {
    const a = g.accessors[id];
    const start = base + (g.bufferViews[a.bufferView].byteOffset || 0) + (a.byteOffset || 0);
    return new Float32Array(glb.buffer, glb.byteOffset + start, a.count * components);
  }
  for (const name of ['UpperArm.L', 'Forearm.L', 'Hand.L']) {
    const ch = clip.channels.find(({ target }) =>
      g.nodes[target.node].name === name && target.path === 'rotation');
    const { input, output } = clip.samplers[ch.sampler];
    const times = values(input, 1);
    const rotations = values(output, 4);
    const at = (i) => rotations.subarray(i * 4, i * 4 + 4);
    const pickup = times.findIndex((t) => t >= 1.5);
    assert.ok(pickup > 0);
    for (let i = 1; i < times.length; i++) {
      if (times[i] < 0.83 || times[i] > 2.35) continue;
      const a = at(i - 1), b = at(i);
      const cosine = Math.abs(dot(a, b));
      assert.ok(cosine > Math.cos(Math.PI / 12), name + ' snapped at ' + times[i]);
    }
    // The bones run along their local +Y axes.
    const rotation = local({ rotation: at(pickup) });
    if (name === 'Forearm.L') assert.ok(Math.abs(rotation[5]) < 0.35);
    if (name === 'UpperArm.L') {
      const clavicle = g.nodes.find((n) => n.name === 'Clavicle.L');
      assert.ok(mul(local(clavicle), rotation)[4] > 0.9);
    }
  }
});
