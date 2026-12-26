export async function resource(path, kind = 'gzip') {
  const url = new URL('../../assets/' + path, import.meta.url);
  const res = await fetch(url);
  if (!res.ok) throw new Error(path + ' — HTTP ' + res.status);
  if (kind === 'json') return res.json();
  if (kind === 'image') return createImageBitmap(await res.blob());
  return new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

const map = await resource('maps/sg1.json', 'json');

export { map };
