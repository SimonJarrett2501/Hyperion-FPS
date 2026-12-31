import { shotSpread } from '../src/combat/ballistics.js';
import { animate } from '../src/combat/rig.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ground, warehouse } from '../src/combat/arena.js';
import { initBattle, restartBattle, battleTick, rpkHit } from '../src/combat/battle.js';
import { freshVitals, takeHit, trace } from '../src/combat/damage.js';
import { collapse, simulate } from '../src/combat/ragdoll.js';
import { balance } from '../src/combat/balance.js';
import { cross, diff, dot, norm } from '../src/core/math.js';

const { cargo } = JSON.parse(readFileSync(new URL('../assets/maps/sg1.json', import.meta.url)));
function scene() {
  const g = { player: { x: 0, z: 57 }, altitude: ground, sparks: [] };
  initBattle(g, cargo);
  return g;
}
function advance(g, t) {
  const io = {
    eyeY: ground + 1.8,
    ray: () => ({ t: 0.01 }),
    sound() {
      assert.fail('shot through wall');
    },
  };
  for (let i = 0; i < Math.round(t * 60); i++) battleTick(g, 1 / 60, io);
}

test('localized damage stages, last point of chest protection and exposed face', () => {
  const v = freshVitals();
  assert.equal(takeHit(v, 'left-thigh', false), false);
  assert.equal(v.health, 100);
  assert.equal(v.armour, 94);
  assert.deepEqual(v.zones, {});
  for (let i = 1; i <= 4; i++) {
    takeHit(v, 'left-thigh', false);
    assert.equal(v.zones['left-thigh'], i);
    assert.equal(v.zones['right-thigh'], undefined);
  }
  const before = v.health;
  v.armour = 1;
  takeHit(v, 'left-chest', false);
  assert.equal(v.health, before);
  assert.equal(v.armour, 0);
  takeHit(v, 'right-chest', false);
  assert.ok(v.health < before);
  const fresh = freshVitals();
  takeHit(fresh, 'face', false);
  assert.ok(fresh.health > 0);
  takeHit(fresh, 'head', true);
  assert.ok(fresh.health > 0);
  takeHit(fresh, 'face', true);
  assert.equal(fresh.health, 0);
});

test('nearest capsule wins up to the scenery distance', () => {
  const zones = [
    ['head', 'skull', [0, 1, 8], [0, 1.2, 8], 0.1],
    ['left-hand', 'elbow', [0, 0.8, 5], [0, 1.2, 5], 0.08],
  ];
  assert.equal(trace(zones, [0, 1, 0], [0, 0, 1], 6).zone, 'left-hand');
  assert.equal(trace(zones, [0, 1, 0], [0, 0, 1], 4), null);
});

test('deployment starts at level reset, clears rail, rolls and patrols without player entry', () => {
  const g = scene();
  g.player.z = 24.75;
  advance(g, 0.5);
  const first = g.enemies[0];
  assert.equal(first.hp, 25);
  assert.ok(first.z > 87.3 && first.y >= 4.22);
  advance(g, 0.61);
  assert.ok(first.y > 5.3 && first.z < 86.7);
  advance(g, 2.32);
  assert.ok(first.rollProgress > 0 && first.rollProgress < 1);
  advance(g, 8);
  assert.equal(g.deployment.phase, 'idle');
  assert.equal(g.enemies.length, 6);
  assert.ok(
    g.enemies.every((e) => e.y === ground && e.z > 58 && e.z < 88 && e.pose.every(Number.isFinite)),
  );
  g.player.z = 63;
  advance(g, 1);
  assert.equal(g.enemies.length, 6);
  restartBattle(g);
  assert.equal(g.enemies.length, 0);
  assert.equal(g.vitals.health, 100);
  g.player.z = 24.75;
  advance(g, 0.52);
  assert.equal(g.enemies[0].mode, 'drop');
});

test('ambush route has concealed endpoint and connected peek position', () => {
  const a = warehouse(cargo),
    target = { x: 0, z: 60 };
  const hidden = (p) => a.concealed(p, target, ground + 1.88);
  const { path, hide, peek } = a.cover({ x: 0, z: 76 }, target, hidden);
  assert.ok(path.length && hidden(hide) && !hidden(peek) && a.clear(hide, peek));
  assert.ok(path.every((p) => a.free(p)));
});

test('RPK stops at cover and kills on an unobstructed helmet hit', () => {
  const g = scene();
  g.player.z = 61;
  advance(g, 0.51);
  const e = g.enemies[0],
    o = [0, 0, 62],
    d = norm(diff(e.points.skull, o));
  assert.equal(rpkHit(g, o, d, 1), false);
  assert.equal(e.hp, 25);
  assert.ok(rpkHit(g, o, d, 60) && e.dead);
  assert.equal(rpkHit(g, o, d, 60), false);
  advance(g, 0.05);
  assert.equal(g.deployment.phase, 'attack');
});

test('midair ragdoll and released rifle settle on the actual floor', () => {
  const g = scene();
  g.player.z = 60;
  advance(g, 2.33);
  const e = g.enemies[0];
  collapse(e, [0, 0, 1], 'neck');
  for (let i = 0; i < 360; i++) simulate(e, g.arena, 1 / 60);
  for (const key of ['skull', 'pelvis', 'gun'])
    assert.ok(e.points[key][1] >= ground && e.points[key][1] < ground + 0.5);
  assert.ok(e.physics.asleep);
  assert.ok(e.pose.every(Number.isFinite));
});

test('patrol halves travel and cadence without slowing a combat run', () => {
  const g = scene();
  g.player.z = 24;
  advance(g, 12);
  const e = g.enemies[0];
  g.enemies = [e];
  Object.assign(e, {
    x: 0,
    z: 70,
    yaw: 0,
    rollProgress: 0,
    travel: 0,
    mode: 'run',
    path: [{ x: 0, z: 84 }],
  });
  const start = e.phase;
  advance(g, 1);
  const cadence = e.phase - start;
  assert.ok(Math.abs(e.z - 70 - balance.speed / 2) < 1e-6);
  const patrolEnd = e.z;
  g.deployment.phase = 'attack';
  advance(g, 1);
  assert.ok(Math.abs(e.z - patrolEnd - balance.speed) < 1e-6);
  assert.ok(Math.abs(e.phase - start - 3 * cadence) < 1e-6);
});

test('patrol checks view, cover and stance, then holds six posts until the 8 m signal', () => {
  const g = scene();
  g.player.z = 24.75;
  advance(g, 12);
  const io = {
    eyeY: ground + 1.86,
    ray: () => ({ t: 60 }),
    sound() {
      assert.fail('premature shot');
    },
  };
  const tick = (n) => {
    for (let i = 0; i < n; i++) battleTick(g, 1 / 60, io);
  };
  const first = g.enemies[0];
  // Hold the patrol course steady for a repeatable view-cone check.
  const patrol = () => {
    for (const [i, e] of g.enemies.entries()) {
      Object.assign(e, {
        x: i - 3,
        z: 72,
        yaw: 0,
        scan: 0,
        rollProgress: 0,
        travel: 0,
        mode: 'run',
        path: [{ x: i - 3, z: 84 }],
      });
    }
  };
  patrol();
  Object.assign(g.player, { x: 0, z: 42 });
  tick(30);
  assert.equal(g.deployment.phase, 'idle');
  patrol();
  Object.assign(g.player, { x: -4.25, z: 55 });
  g.locomotion = 'duck';
  Object.assign(first, { yaw: Math.PI, path: [{ x: -3, z: 59 }] });
  tick(44);
  assert.equal(g.deployment.phase, 'idle');
  g.locomotion = 'stand';
  Object.assign(g.player, { x: 0, z: 41 });
  tick(14);
  assert.equal(g.deployment.phase, 'ambush');
  tick(480);
  assert.ok(g.enemies.every((e) => e.mode === 'hide' && e.duck > 0.95));
  assert.equal(new Set(g.enemies.map((e) => e.post.hide)).size, 6);
  const front = g.enemies.reduce((a, b) => (a.z < b.z ? a : b));
  Object.assign(g.player, { x: front.x, z: front.z - 8.1 });
  tick(3);
  assert.equal(g.deployment.phase, 'ambush');
  g.player.z += 0.2;
  tick(1);
  assert.equal(g.deployment.phase, 'attack');
  assert.ok(g.enemies.every((e) => e.mode === 'rush'));
});

test('a rifle against the wall and a rolling casualty do not launch on short frame remainders', () => {
  const g = scene();
  advance(g, 0.55);
  for (const pose of [
    { z: 87.3, pitch: 0.4, rollProgress: 0 },
    { z: 70, pitch: 0, rollProgress: 0.55 },
  ]) {
    const e = structuredClone(g.enemies[0]);
    Object.assign(e, { x: 0, y: ground, yaw: 0, vx: 0, vy: 0, vz: 0, duck: 0.35, ...pose });
    animate(e);
    const top = e.points.pelvis[1];
    collapse(e, [0, 0.1, -0.995], 'neck');
    for (let i = 0; i < 300 && !e.physics.asleep; i++) {
      for (const dt of [0.00012, 0.0167, 0.0167]) {
        simulate(e, g.arena, dt);
        assert.ok(e.points.pelvis[1] < top + 0.2);
        if (e.physics.age > .1) {
          const p = e.points;
          const hips = norm(diff(p.leftHip, p.rightHip));
          const up = norm(diff(p.neck, p.pelvis));
          assert.ok(dot(up, norm(diff(p.skull, p.neck))) > Math.cos(20*Math.PI/180));
          for (const s of ['left', 'right']) {
            const axis = norm(diff(p[s+'Foot'], p[s+'Hip']));
            const bend = norm(cross(axis, hips));
            const thigh = diff(p[s+'Knee'], p[s+'Hip']);
            assert.ok(dot(thigh, bend) >= -.002);
            assert.ok(Math.abs(dot(thigh, cross(axis, bend))) <= .15*dot(thigh, bend)+.004);
          }
        }
        for (const velocity of Object.values(e.physics.velocity)) {
          assert.ok(velocity[1] < 0.7 && Math.hypot(...velocity) < 5);
        }
      }
    }
    assert.ok(e.physics.asleep);
    assert.ok(e.points.gun[1] < ground + 0.25);
    const p = e.points;
    const side = norm(diff(p.leftShoulder, p.rightShoulder));
    for (const joint of ['Knee', 'Foot', 'Elbow', 'Hand']) {
      assert.ok(dot(diff(p['left' + joint], p['right' + joint]), side) > 0.15, joint);
    }
    assert.ok(Math.hypot(...diff(p.neck, p.leftFoot)) > 1.2);
    assert.ok(Math.hypot(...diff(p.neck, p.rightFoot)) > 1.2);
    assert.ok(Object.values(e.physics.velocity).every((v) => v.every((n) => n === 0)));
    const settled = structuredClone(e.points);
    simulate(e, g.arena, 1 / 60);
    assert.deepEqual(e.points, settled);
  }
});

test('both breastplate halves absorb hits without wound colours or a damage flash', () => {
  const v = freshVitals();
  for (let i = 0; i < 10; i++) {
    assert.equal(takeHit(v, i % 2 ? 'left-chest' : 'right-chest', false), false);
    assert.equal(v.armour, 100 - (i + 1) * 10);
    assert.equal(v.health, 100);
    assert.equal(v.flash, 0);
    assert.deepEqual(v.zones, {});
  }
  assert.equal(takeHit(v, 'left-chest', false), true);
  assert.equal(v.health, 82);
  assert.deepEqual(v.zones, { 'left-chest': 1 });
});

test('a distant stop settles into a tighter crouched burst, a close one stays upright', () => {
  for (const range of [5, 12]) {
    const g = scene();
    advance(g, 12);
    g.enemies.length = 1;
    const e = g.enemies[0];
    Object.assign(e, { x: 0, z: 70, yaw: Math.PI, rollProgress: 0, duck: 0, stride: 0 });
    animate(e);
    g.player.z = 70 - range;
    g.deployment.hit = true;
    const shots = [];
    const eye = [0, ground + 1.8, g.player.z];
    const zone = ['left-chest', 'chest', eye, eye, 0.12];
    const io = {
      eyeY: eye[1],
      ray: () => ({ t: 60 }),
      player: () => [zone, zone, zone],
      hurt() {},
      sound(key) {
        if (key === 'delta-shot') shots.push([e.duck, shotSpread(e)]);
      },
    };
    for (let i = 0; i < 58; i++) battleTick(g, 1 / 60, io);
    assert.ok(shots.length >= 2);
    for (const [duck, spread] of shots) {
      assert.equal(duck, range > 8 ? 1 : 0);
      assert.equal(spread, range > 8 ? balance.crouchedSpread : balance.spread);
    }
  }
  assert.ok(balance.crouchedSpread < balance.spread && balance.spread > 0.033);
});

test('armour before impact controls exponential damage except for the plate and open face', () => {
  function loss(zone, armour, open = false) {
    const v = { ...freshVitals(), armour };
    takeHit(v, zone, open);
    return 100 - v.health;
  }
  for (const zone of ['head', 'face', 'right-abdomen', 'left-foot']) {
    assert.equal(loss(zone, 100), 0);
    const hits = [100, 75, 50, 25, 0].map(a => loss(zone, a));
    for (let i = 2; i < hits.length; i++) {
      assert.ok(hits[i] - hits[i - 1] > hits[i - 1] - hits[i - 2]);
    }
  }
  assert.ok(Math.abs(loss('left-abdomen', 50) - 2) < .2);
  assert.ok(Math.abs(loss('left-abdomen', 5) - 20) < .5);
  assert.equal(loss('right-chest', 5), 0);
  assert.equal(loss('face', 100, true), 100);
});

function kill(g, id) {
  const e = g.enemies[id];
  const origin = [...e.points.skull];
  origin[1] += .4;
  assert.ok(rpkHit(g, origin, [0, -1, 0], .5));
  assert.ok(e.dead);
}

test('one minute from first casualty replaces only lost slots, even across reconstruction', () => {
  const g = scene();
  g.player.z = 24;
  advance(g, 11);
  const original = [...g.enemies];
  original[1].hp = 8;
  g.vitals.health = 61;
  kill(g, 4);
  advance(g, 55);
  kill(g, 2);
  g.reconstruction = { time: 0 };
  advance(g, 5 - 1/60);
  assert.equal(g.enemies.filter(e => !e.dead).length, 4);
  assert.ok(g.deployment.slide > .9);
  battleTick(g, 0, {});
  assert.equal(g.enemies[2], original[2]);
  advance(g, 1/60);
  assert.equal(g.enemies[2].mode, 'drop');
  assert.equal(g.enemies[2].hp, 25);
  assert.equal(g.enemies[4], original[4]);
  g.reconstruction = null;
  kill(g, 2);
  advance(g, 2);
  assert.equal(g.enemies[4].hp, 25);
  assert.notEqual(g.enemies[4], original[4]);
  assert.equal(g.enemies[1], original[1]);
  assert.equal(g.enemies[1].hp, 8);
  assert.equal(g.deployment.phase, 'attack');
  assert.equal(g.vitals.health, 61);
  assert.ok(g.enemies[2].dead);
  advance(g, 58);
  assert.equal(g.enemies.filter(e => !e.dead).length, 6);
  assert.deepEqual(g.enemies.map(e => e.id), [0, 1, 2, 3, 4, 5]);
  kill(g, 2);
  restartBattle(g);
  assert.equal(g.deployment.refill, null);
});

test('wiped team redeploys through the booth and can patrol and call an ambush again', () => {
  const g = scene();
  g.player.z = 24;
  advance(g, 12);
  g.voices.ambushCalled = true;
  for (let i = 0; i < 6; i++) kill(g, i);
  advance(g, 60);
  assert.equal(g.enemies.filter(e => !e.dead).length, 1);
  assert.equal(g.enemies[0].mode, 'drop');
  assert.equal(g.deployment.phase, 'idle');
  assert.equal(g.voices.ambushCalled, false);
  advance(g, 12);
  assert.equal(g.enemies.length, 6);
  assert.ok(g.enemies.every(e => e.hp === 25 && e.patrol && e.y === ground));
  assert.equal(g.deployment.slide, 0);
});
