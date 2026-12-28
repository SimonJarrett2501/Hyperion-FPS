import { clamp } from '../core/math.js';
import { rampHeight } from '../levels/layout.js';

export const ground = rampHeight(58);
// The road continues behind a closed gate. Only the ramp and the hall have
// a sight line into the warehouse. Detailed visibility still uses scene rays.
export const onApproach = (p) => p.z >= 26.9 && (p.z > 30.55 || p.x < 5.45);
const clearance = 0.43;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
function local(b, p) {
  return [(p.x - b.x) * b.c - (p.z - b.z) * b.s, (p.x - b.x) * b.s + (p.z - b.z) * b.c];
}
function point(b, u, v) {
  return { x: b.x + u * b.c + v * b.s, z: b.z - u * b.s + v * b.c };
}
function inside(p) {
  return (
    p.z >= 58.6 &&
    p.z <= 87.1 &&
    Math.abs(p.x) < Math.min(24.3, 21.6 + Math.min(p.z - 58, 88 - p.z))
  );
}
function blocked(b, a, p, pad, eyeY) {
  const start = local(b, a),
    end = local(b, p);
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 2; i++) {
    const extent = (i === 0 ? 1.45 : 3.51) + pad;
    const d = end[i] - start[i];
    if (Math.abs(d) < 1e-8) {
      if (Math.abs(start[i]) > extent) return false;
      continue;
    }
    const s = (-extent - start[i]) / d,
      t = (extent - start[i]) / d;
    lo = Math.max(lo, Math.min(s, t));
    hi = Math.min(hi, Math.max(s, t));
    if (lo > hi) return false;
  }
  if (eyeY !== undefined) {
    const shoulder = ground + 1.45;
    if (shoulder + (eyeY - shoulder) * lo > b.top) return false;
  }
  return true;
}

// Visibility graph around rotated container corners, built once for the hall.
export function warehouse(cargo) {
  const boxes = cargo
    .filter(([, y]) => y < ground + 0.05)
    .map(([x, , z, a]) => ({
      x,
      z,
      c: Math.cos(a),
      s: Math.sin(a),
      top: Math.max(...cargo.filter((p) => p[0] === x && p[2] === z).map((p) => p[1] + 2.604)),
    }));
  const concealed = (p, target, eyeY) => boxes.some((b) => blocked(b, p, target, 0, eyeY));
  const clear = (a, b, pad = clearance) => !boxes.some((box) => blocked(box, a, b, pad));
  const free = (p) => inside(p) && clear(p, p);
  const nodes = [];
  for (const b of boxes) {
    for (const i of [-1, 1])
      for (const j of [-1, 1]) {
        for (const [u, v] of [
          [2.07, 4.13],
          [2.07, 2.72],
          [0.79, 4.13],
        ]) {
          const p = point(b, i * u, j * v);
          if (free(p)) nodes.push(p);
        }
      }
  }
  const graph = nodes.map((a) => nodes.filter((b) => b !== a && clear(a, b)));
  // Dijkstra with an arbitrary start and end, so a bot can replan mid-run.
  function route(a, b) {
    if (clear(a, b)) return [b];
    const cost = nodes.map((n) => (clear(a, n) ? distance(a, n) : Infinity));
    const done = new Set(),
      prev = new Map();
    let end = -1,
      best = Infinity;
    while (done.size < nodes.length) {
      let k = -1,
        low = best;
      for (let i = 0; i < nodes.length; i++)
        if (!done.has(i) && cost[i] < low) {
          low = cost[i];
          k = i;
        }
      if (k < 0) break;
      done.add(k);
      const n = nodes[k],
        total = low + distance(n, b);
      if (total < best && clear(n, b)) {
        best = total;
        end = k;
      }
      for (const q of graph[k]) {
        const j = nodes.indexOf(q),
          d = low + distance(n, q);
        if (d < cost[j]) {
          cost[j] = d;
          prev.set(j, k);
        }
      }
    }
    if (end < 0) return [];
    const path = [b];
    for (let k = end; k !== undefined; k = prev.get(k)) path.unshift(nodes[k]);
    return path;
  }
  function wander(a) {
    for (let i = 0; i < 16; i++) {
      const p = { x: Math.random() * 46 - 23, z: 59 + Math.random() * 27 };
      if (free(p) && distance(a, p) > 5) {
        const path = route(a, p);
        if (path.length) return path;
      }
    }
    return [];
  }
  function cover(a, target, hidden) {
    // Each candidate must have both an occluded waiting place and a reachable
    // firing position on the same side of the obstacle.
    const choices = [];
    for (let i = 0; i < nodes.length; i++) {
      const hide = nodes[i],
        dist = distance(a, hide);
      if (dist > 18 || distance(hide, target) < 3 || !hidden(hide)) continue;
      const peek = graph[i].find((q) => distance(hide, q) < 3.6 && !hidden(q));
      if (peek) choices.push({ hide, peek, cost: dist + Math.random() * 5 });
    }
    for (const choice of choices.sort((u, v) => u.cost - v.cost)) {
      const path = route(a, choice.hide);
      if (path.length) return { ...choice, path };
    }
  }
  // Pick distinct positions on both flanks, close to the aisle, wide and deep.
  // Evaluate concealment from the sighting and a firing lane toward the entrance.
  function ambush(target, eyeY, count) {
    const approach = target.z < 58 ? { x: clamp(target.x, -4, 4), z: 58.6 } : target;
    const covered = new Set(nodes.filter((p) => concealed(p, target, eyeY)));
    const sight = new Set(nodes.filter((p) => !concealed(p, approach, ground + 1.6)));
    const options = nodes
      .map((hide, i) => {
        const peek = graph[i]
          .filter((q) => sight.has(q))
          .sort((a, b) => distance(hide, a) - distance(hide, b))[0];
        return { hide, peek };
      })
      .filter((p) => covered.has(p.hide));
    const posts = [];
    for (let i = 0; i < count && options.length; i++) {
      const wing = i % 2 ? 1 : -1;
      const anchor = { x: wing * [7, 18, 8][(i >> 1) % 3], z: [65, 71, 81][(i >> 1) % 3] };
      const score = ({ hide, peek }) =>
        distance(hide, anchor) +
        (peek ? Math.min(9, distance(hide, peek) * 0.65) : 10) +
        (sight.has(hide) ? 6 : 0) +
        (posts.some((p) => distance(hide, p.hide) < 5) ? 30 : 0);
      options.sort((a, b) => score(a) - score(b));
      const post = options.shift();
      // Keep the nearest hiding place. Reuse its firing lane only if no
      // alternative corner on the same side of the crate is reachable.
      if (post.peek && posts.some((p) => p.peek === post.peek)) {
        const choices = graph[nodes.indexOf(post.hide)].filter(
          (q) => sight.has(q) && posts.every((p) => !p.peek || distance(p.peek, q) > 0.8),
        );
        choices.sort((a, b) => distance(a, post.hide) - distance(b, post.hide));
        if (choices.length) post.peek = choices[0];
      }
      posts.push(post);
    }
    return posts;
  }
  function byWall(p) {
    if (p.z < 58) return p.x < -3.95 || p.x > 4.35;
    const side = Math.min(25, 22.5 + Math.min(p.z - 58, 88 - p.z));
    return (
      side - Math.abs(p.x) < 1.1 ||
      p.z > 86.9 ||
      (p.z < 59.1 && Math.abs(p.x) > 6.5) ||
      !clear(p, p, 1.05)
    );
  }
  // Keep feet, ragdoll particles and rifles on the accessible side of walls.
  function confine(p, r) {
    p.z = clamp(p.z, 58.12 + r, 87.8 - r);
    const edge = Math.min(24.92, 22.3 + Math.min(p.z - 58, 88 - p.z)) - r;
    p.x = clamp(p.x, -edge, edge);
    for (const b of boxes) {
      if (Math.abs(p.x - b.x) > 4.6 || Math.abs(p.z - b.z) > 4.6) continue;
      const [u, v] = local(b, p),
        ex = 1.45 + r - Math.abs(u),
        ez = 3.51 + r - Math.abs(v);
      if (ex <= 0 || ez <= 0) continue;
      const dx = ex < ez ? Math.sign(u || 1) * ex : 0,
        dz = ex < ez ? 0 : Math.sign(v || 1) * ez;
      p.x += dx * b.c + dz * b.s;
      p.z += dz * b.c - dx * b.s;
    }
  }
  function surface(x, z, feet) {
    if (feet > 4 && z >= 86.624 && x >= -8.17 && x <= -3.082) return 4.225;
    if (feet < ground + 2.35) return ground;
    for (const b of boxes) {
      if (feet < b.top - 0.22) continue;
      const [u, v] = local(b, { x, z });
      if (Math.abs(u) < 1.45 && Math.abs(v) < 3.51) return b.top;
    }
    return ground;
  }
  return { free, clear, route, wander, cover, ambush, byWall, confine, concealed, surface, nodes };
}
