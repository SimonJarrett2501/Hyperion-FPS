export async function resource(path, kind = 'gzip') {
  const url = new URL('../../assets/' + path, import.meta.url);
  if (path.startsWith('maps/') || path === 'textures/door.jpg') url.search = '?v=sg1cargo4';
  else if (path === 'textures/sg1-light.jpg' || path === 'textures/labels.bin')
    url.search = '?v=sg1cargo4';
  else if (path === 'models/Legioner-RPK29.glb.bin') url.search = '?v=reload1';
  const res = await fetch(url);
  if (!res.ok) throw new Error(path + ' — HTTP ' + res.status);
  if (kind === 'json') return res.json();
  if (kind === 'image') return createImageBitmap(await res.blob());
  return new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

const map = await resource('maps/sg1.json', 'json');

export { map };
