import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { trans } from '../src/core/math.js';
import { defaults, target, poseAt, advance, matrices } from '../src/station/motion.js';
import { decode, modelURL } from '../src/station/model.js';
import { bake } from '../editor/export.js';

const asset = decode(Uint8Array.from(readFileSync(modelURL)).buffer);
const { model } = asset;
const id = (name) => model.nodes.findIndex((n) => n.name === name);
const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-5, x + ' != ' + y);
test('station range, reconstruction priority and exact idle pulse', () => {
  assert.equal(target(10.001, false), 0);
  assert.equal(target(10, false), 1);
  assert.equal(target(38, true), 2);
  for (const t of [0, 0.0499, 1, 1.049, 60.049]) assert.equal(poseAt(0, t).light.beacon[0], 1);
  for (const t of [0.05, 0.999, 1.05, 60.05])
    assert.deepEqual(poseAt(0, t).light.beacon, [0, 0, 0]);
  assert.equal(poseAt(1, 1).light.beacon[1], 1);
  close(advance(advance(0.4, 2, 0.1), 0, 0.1), 0.4);
  close(advance(3, 1, 8), defaults.wake);
});
test('local lifts, moving red panels and forward-facing emitters', () => {
  const base = matrices(model, poseAt(0)),
    on = matrices(model, poseAt(1.8)),
    full = matrices(model, poseAt(3));
  for (const [name, h] of Object.entries({
    Base: 0,
    Body: 0.3,
    Shroud: 0.5,
    Antenna: 0.8,
    Beacon: 0.8,
  })) {
    const i = id(name);
    close(on[i][13] - base[i][13], h);
  }
  const angle = (m) => (Math.acos((m[0] + m[5] + m[10] - 1) / 2) * 180) / Math.PI;
  close(angle(on[id('Lid')]), 110);
  close(angle(on[id('Hatch')]), 140);
  for (const [s, sign] of [
    ['L', 1],
    ['R', -1],
  ]) {
    const wing = id('Wing' + s),
      red = id('Red' + s);
    assert.ok(model.nodes[wing].children.includes(red));
    close(angle(on[red]), 90);
    close(angle(full[wing]), 60);
    close(trans(full[id('Emitter' + s)], [-sign, 0, 0], 0)[2], 1);
  }
});
test('GLB export preserves custom timings, local lift and 50 ms blink', async () => {
  const out = decode(await bake(asset, { ...defaults, wake: 2.2, body: 0.35 }).arrayBuffer());
  assert.equal(out.model.animations.length, 5);
  assert.equal(out.bytes.length, out.model.buffers[0].byteLength);
  for (const clip of out.model.animations) {
    for (const c of clip.channels) {
      const { input, output } = clip.samplers[c.sampler],
        times = out.attribute(input),
        values = out.attribute(output);
      assert.equal(times.length, out.model.accessors[output].count);
      assert.ok(values.every(Number.isFinite));
      const name = out.model.nodes[c.target.node].name;
      if (name === 'Body' && clip.name === 'Activate') {
        close(times.at(-1), 2.2);
        close(values.at(-2), 0.35);
      }
      if (name === 'BeaconRed' && clip.name === 'Idle') {
        close(times[1], 0.05);
        assert.ok(values[0] > 0 && values[3] === 0);
      }
    }
  }
});
