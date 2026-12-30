import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createDevServer } from '../scripts/dev.mjs';

test('dev server serves the entry and ES module, but not project docs', async t => {
  const server = createDevServer().listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const page = await fetch(base + '/');
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /HYPERION: Martian Recall/);
  assert.match(html, /<span>MARTIAN RECALL<\/span>/);
  assert.match(html, /src="\.\/src\/main\.js\?v=radio1"/);
  assert.match(html, /id="continueGame" hidden/);
  assert.match(html, /id="newGame"[^>]*>Новая игра/);
  assert.match(html, /id="exit">Выход/);
  const title = html.match(/<nav id="titleChoices">([\s\S]*?)<\/nav>/)[1];
  assert.match(title, /id="titleConfig".*id="languageToggle".*aria-expanded="false".*id="languageOption"[^>]* hidden/s);
  assert.doesNotMatch(html.split('id="configPanel"')[1], /id="language"/);
  for (const [asset, type] of [
    ['assets/ui/title.webp', 'image/webp'],
    ['assets/ui/english.svg', 'image/svg+xml'],
    ['assets/audio/constant-statics.mp3', 'audio/mpeg'],
    ['assets/audio/temporary-statics.mp3', 'audio/mpeg'],
    ['src/ui/title.css', 'text/css'],
  ]) {
    const resource = await fetch(base + '/' + asset);
    assert.equal(resource.status, 200);
    assert.ok(resource.headers.get('content-type').startsWith(type));
    await resource.body.cancel();
  }
  const module = await fetch(base + '/src/main.js');
  assert.equal(module.status, 200);
  assert.match(module.headers.get('content-type'), /javascript/);
  assert.match(await module.text(), /loadLevel/);
  for (const path of ['/AGENTS.md', '/docs/CANON.md', '/src/%2e%2e%2fAGENTS.md', '/missing.glb']) {
    assert.equal((await fetch(base + path)).status, 404);
  }
});
