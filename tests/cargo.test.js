import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cargoSupport, exposedTops, facingLip, lip, bodyRadius } from '../src/physics/cargo.js';
import { LIFT, GRAVITY } from '../src/physics/kinematics.js';

const c = Math.cos(.43), s = Math.sin(.43);
const crate = {
  origin: [8, -1.818, 62],
  axes: [[c,0,-s],[0,1,0],[s,0,c]],
  bounds: [-1.45,0,-3.51,1.45,2.604,3.51],
};
const base = crate.origin[1];
const apex = base + LIFT ** 2 / (2 * GRAVITY);
const at = (u,v) => [8 + u*c + v*s, 62 - u*s + v*c];

test('a rotated crate catches a jumping boot on every side and keeps a level roof', () => {
  for (const sign of [-1,1]) {
    for (const edge of [d => at(sign*(1.45+d),0), d => at(0,sign*(3.51+d))]) {
      let feet = apex;
      assert.equal(cargoSupport([crate], ...edge(.1), base), -Infinity);
      assert.equal(cargoSupport([crate], ...edge(bodyRadius), feet), -Infinity);
      for (let i = 1; i <= 12; i++) {
        const h = cargoSupport([crate], ...edge(bodyRadius-i*.04), feet);
        assert.ok(h >= lip(crate) && h <= feet + .075);
        feet = h;
      }
      assert.equal(feet, base + 2.604);
      assert.equal(cargoSupport([crate], ...edge(.12), feet), feet);
    }
  }
});

test('only inward input engages a standing jump and a stacked seam cannot catch a boot', () => {
  const point = at(1.45+bodyRadius,0);
  assert.equal(facingLip([crate], ...point, apex, -c,s), true);
  assert.equal(facingLip([crate], ...point, apex, c,-s), false);
  const above = { ...crate, origin: [8,base+2.606,62] };
  const tops = exposedTops([crate,above]);
  assert.deepEqual(tops, [above]);
  assert.equal(cargoSupport(tops, ...at(1.44,0), apex), -Infinity);
});
