// The bundled rig has tightly packed attributes and no external resources.
export const modelURL = new URL('../../assets/models/new-you.glb', import.meta.url);
export function decode(buffer) {
  const h = new DataView(buffer);
  if (h.getUint32(0, true) !== 0x46546c67 || h.getUint32(4, true) !== 2) throw Error('GLB 2.0');
  const size = h.getUint32(12, true);
  const model = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, size)));
  const bytes = new Uint8Array(buffer, size + 28);
  function attribute(i) {
    const a = model.accessors[i],
      v = model.bufferViews[a.bufferView];
    const Type = { 5121: Uint8Array, 5123: Uint16Array, 5126: Float32Array }[a.componentType];
    return new Type(
      buffer,
      bytes.byteOffset + (v.byteOffset || 0) + (a.byteOffset || 0),
      a.count * { VEC3: 3, VEC4: 4, SCALAR: 1 }[a.type],
    );
  }
  return { model, bytes, attribute };
}
export async function loadStation() {
  const response = await fetch(modelURL);
  if (!response.ok) throw Error('GLB ' + response.status);
  return decode(await response.arrayBuffer());
}
