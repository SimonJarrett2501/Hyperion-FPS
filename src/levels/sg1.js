import { rampGate } from './gates.js';
import { addQuartersDoors } from './plant.js';

export async function resource(path, kind = 'gzip') {
  const url = new URL('../../assets/' + path, import.meta.url);
  if (path === 'maps/foundry.bin') url.search = '?v=trusses1';
  else if (path === 'maps/sg1.json' || path === 'maps/sg1.mesh.bin') url.search = '?v=airlock1';
  else if (path === 'textures/sg1-light.jpg') url.search = '?v=depot6';
  else if (path.startsWith('maps/') || path === 'textures/door.jpg') url.search = '?v=sg1weld5';
  else if (path === 'textures/labels.bin')
    url.search = '?v=sg1weld5';
  else if (path === 'models/Legioner-RPK29.glb.bin') url.search = '?v=reload1';
  const res = await fetch(url);
  if (!res.ok) throw new Error(path + ' — HTTP ' + res.status);
  if (kind === 'json') return res.json();
  if (kind === 'image') return createImageBitmap(await res.blob());
  return new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

const map = await resource('maps/sg1.json', 'json');
// Retire the fixed leaf and its full-width backing. Keep the indexed metal
// bounds and the two final vehicle entries in their original slots.
for(const [i,b] of map.solids.entries()) {
  if(Math.abs(b[2]-26.507)<.0001) map.solids[i]=rampGate.bounds;
  if(Math.abs(b[2]-26.91)<.0001 && b[0]<-5 && b[3]>5) b[1]=4;
}
addQuartersDoors(map);

export { map };
