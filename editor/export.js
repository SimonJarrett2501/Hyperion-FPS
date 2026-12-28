import { channel, poseAt } from '../src/station/motion.js';

// Bake local TRS curves into the uncompressed GLB without mutating the editor scene.
export function bake({ model, bytes }, cfg) {
  const g = structuredClone(model);
  const chunks = [bytes];
  let size = bytes.byteLength;
  function append(values, type, bounds = {}) {
    const a = new Float32Array(values.flat());
    const view = g.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: a.byteLength }) - 1;
    size += a.byteLength;
    chunks.push(a);
    return (
      g.accessors.push({
        bufferView: view,
        componentType: 5126,
        type,
        count: values.length,
        ...bounds,
      }) - 1
    );
  }
  const w = cfg.wake,
    end = w + cfg.deploy;
  g.extras = { station: { ...cfg, rangeMetres: 10, blinkSeconds: 0.05, periodSeconds: 1 } };
  // Use standard scale tracks for the lights. This keeps the 50 ms flash
  // in readers without animation-pointer or material-animation support.
  const lamps = [];
  for (const [id, n] of model.nodes.entries()) {
    const lamp = n.extras?.light;
    if (!lamp) continue;
    const colors =
      lamp === 'beacon'
        ? [
            [1, 0.025, 0.004],
            [0.035, 1, 0.07],
          ]
        : [lamp === 'eye' ? [0.08, 0.9, 1] : [0.2, 0.72, 1]];
    for (const [k, emissiveFactor] of colors.entries()) {
      const name = n.name + (lamp === 'beacon' ? (k ? 'Green' : 'Red') : 'Glow');
      const prim = model.meshes[n.mesh].primitives[0];
      const material =
        g.materials.push({
          name,
          emissiveFactor,
          pbrMetallicRoughness: { baseColorFactor: [0.04, 0.04, 0.04, 1] },
        }) - 1;
      const mesh = g.meshes.push({ name, primitives: [{ ...prim, material }] }) - 1;
      const node =
        g.nodes.push({
          name,
          mesh,
          scale: [0, 0, 0],
          translation: [0, 0, lamp === 'eye' ? 0.001 : 0],
        }) - 1;
      (g.nodes[id].children ??= []).push(node);
      lamps.push({ node, lamp, k });
    }
  }
  g.animations = [];
  for (const [name, from, to] of [
    ['Activate', 0, w],
    ['Reconstruct', w, end],
    ['Retract', end, w],
    ['Standby', w, 0],
    ['Idle', 0, 0],
  ]) {
    const idle = name === 'Idle';
    const length = idle ? 1 : Math.abs(to - from),
      count = idle ? 1 : Math.ceil(length * 30);
    const times = Array.from({ length: count + 1 }, (_, i) => (length * i) / count);
    const frames = times.map((t) => poseAt(from + Math.sign(to - from) * t, t, cfg));
    const input = append(times, 'SCALAR', { min: [0], max: [Math.fround(length)] });
    const clip = { name, samplers: [], channels: [] };
    for (const [node, n] of g.nodes.entries()) {
      const samples = frames.map((f) => channel(n, f));
      const path = Object.keys(samples[0])[0];
      if (!path) continue;
      // Include constant poses so clips can also be inspected in isolation.
      const output = append(
        samples.map((s) => s[path]),
        path === 'rotation' ? 'VEC4' : 'VEC3',
      );
      const sampler = clip.samplers.push({ input, output, interpolation: 'LINEAR' }) - 1;
      clip.channels.push({ sampler, target: { node, path } });
    }
    const flash = idle ? append([0, 0.05, 1], 'SCALAR', { min: [0], max: [1] }) : input;
    for (const { node, lamp, k } of lamps) {
      const on =
        lamp === 'beacon'
          ? k === 0 && idle
            ? [1, 0, 1]
            : Array(times.length).fill(k === 1 && !idle ? 1 : 0)
          : frames.map((f) => (f.light[lamp][2] > 0.5 ? 1 : 0));
      const output = append(
        on.map((v) => Array(3).fill(v * 1.04)),
        'VEC3',
      );
      const sampler =
        clip.samplers.push({
          input: on.length === 3 && idle ? flash : input,
          output,
          interpolation: 'STEP',
        }) - 1;
      clip.channels.push({ sampler, target: { node, path: 'scale' } });
    }
    g.animations.push(clip);
  }
  g.buffers[0].byteLength = size;
  const json = new TextEncoder().encode(JSON.stringify(g));
  const pad = new Uint8Array((4 - (json.length % 4)) % 4).fill(32),
    n = json.length + pad.length;
  return new Blob(
    [
      new Uint32Array([0x46546c67, 2, n + 28 + size, n, 0x4e4f534a]),
      json,
      pad,
      new Uint32Array([size, 0x004e4942]),
      ...chunks,
    ],
    { type: 'model/gltf-binary' },
  );
}
