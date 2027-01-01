import { suitSurface, suitMask } from '../physics/suit.js';
import { gl, createBuffer } from './webgl.js';

async function decode(src) {
  let bytes = new Uint8Array(src),
    dv = new DataView(bytes.buffer),
    n = dv.getUint32(12, true);
  const g = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + n))),
    base = n + 28;
  function get(i) {
    const a = g.accessors[i],
      v = g.bufferViews[a.bufferView],
      T = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[
        a.componentType
      ];
    return new T(
      bytes.buffer,
      base + (v.byteOffset || 0) + (a.byteOffset || 0),
      a.count * { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type],
    );
  }
  const ib = get(g.skins[0].inverseBindMatrices),
    textures = [];
  const body = g.nodes.find(o => o.skin != null);
  const surface = g.meshes[body.mesh].primitives.find(p => !g.materials[p.material].emissiveFactor);
  const atlas = g.materials[surface.material].pbrMetallicRoughness.baseColorTexture;
  let mask;
  for (const item of g.images) {
    const v = g.bufferViews[item.bufferView],
      off = base + (v.byteOffset || 0),
      image = await createImageBitmap(
        new Blob([bytes.slice(off, off + v.byteLength)], { type: item.mimeType }),
      );
    if (atlas && item === g.images[g.textures[atlas.index].source] && image.width) {
      // Reuse the decoded image. Never read back a texture during combat.
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image,0,0);
      mask = suitMask(ctx.getImageData(0,0,image.width,image.height));
    }
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 3);
    textures.push(tex);
    image.close?.();
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
  }
  let suit, draws = [],
    tris = 0;
  for (const [node, o] of g.nodes.entries())
    if (o.mesh != null)
      for (let p of g.meshes[o.mesh].primitives) {
        let vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0', 'COLOR_0'].forEach(
          (key, i) => {
            let attr = p.attributes[key];
            if (attr == null) return;
            createBuffer(get(attr));
            gl.enableVertexAttribArray(i);
            gl.vertexAttribPointer(
              i,
              [3, 3, 2, 4, 4, 3][i],
              g.accessors[attr].componentType,
              false,
              0,
              0,
            );
          },
        );
        let indices = get(p.indices),
          elements = createBuffer(indices, gl.ELEMENT_ARRAY_BUFFER),
          lines = new Uint16Array(indices.length * 2);
        for (let i = 0; i < indices.length; i += 3) {
          let [a, b, c] = indices.subarray(i, i + 3);
          lines.set([a, b, b, c, c, a], i * 2);
        }
        let fps = null,
          lower = null, legs = null;
        if (o.skin != null) {
          let j = get(p.attributes.JOINTS_0),
            js = g.skins[0].joints;
          if (!g.materials[p.material].emissiveFactor) {
            suit = suitSurface(get(p.attributes.POSITION), indices, j, get(p.attributes.WEIGHTS_0),
              js.map(id=>g.nodes[id].name), get(p.attributes.TEXCOORD_0), mask);
          }
          function select(re) {
            let ids = [];
            for (let i = 0; i < indices.length; i += 3) {
              if (re.test(g.nodes[js[j[4 * indices[i]]]].name))
                ids.push(indices[i], indices[i + 1], indices[i + 2]);
            }
            return [createBuffer(new Uint16Array(ids), gl.ELEMENT_ARRAY_BUFFER), ids.length];
          }
          fps = select(/^(UpperArm|Tip_|Hand|Forearm|Index|Middle|Thumb|Ring|Little|Grip)/);
          lower = select(/^(Chest|Spine|Pelvis)/);
          legs = select(/^(Thigh|Tasset|Shin|Toe|Foot)/);
        }
        let m = g.materials[p.material],
          tex = m.pbrMetallicRoughness.baseColorTexture;
        draws.push({
          fps,
          lower, legs,
          node,
          rigid: o.skin == null,
          tex: tex ? textures[g.textures[tex.index].source] : null,
          vao,
          elements,
          lines: createBuffer(lines, gl.ELEMENT_ARRAY_BUFFER),
          count: indices.length,
          vertexCount: g.accessors[p.attributes.POSITION].count,
          emit: g.materials[p.material].emissiveFactor ? 1 : 0,
        });
        tris += indices.length / 3;
      }
  gl.bindVertexArray(null);
  let acts = {};
  for (let a of g.animations) {
    let list = a.channels.map((c) => {
      let s = a.samplers[c.sampler];
      return { node: c.target.node, path: c.target.path, t: get(s.input), v: get(s.output) };
    });
    acts[a.name] = { list, duration: Math.max(...list.map((c) => c.t[c.t.length - 1])) };
  }
  const lowerJoints = g.skins[0].joints.filter((i) =>
    /^(Pelvis|Thigh|Tasset|Shin|Toe|Foot)/.test(g.nodes[i].name),
  );
  const idleHip = acts.Idle.list.find(
    (c) => g.nodes[c.node].name === 'Pelvis' && c.path === 'translation',
  );
  return {
    suit, lowerJoints,
    upperJoints: g.skins[0].joints.filter((i) => !lowerJoints.includes(i)),
    idlePosition: Array.from(idleHip.v.subarray(0, 3)),
    g,
    ib,
    textures,
    draws,
    acts,
    tris,
    ix: Object.fromEntries(g.nodes.map((o, i) => [o.name, i])),
  };
}

export { decode };
