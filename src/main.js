import { loadSamples } from './core/samples.js';
import { game } from './core/state.js';
import { initLanguage, translate } from './ui/language.js';
import { boot } from './ui/boot.js';

async function prepare() {
  const samples = loadSamples(game.clips);
  const [{ loadLevel }, { loop, capture, start }] = await Promise.all([
    import('./rendering/scene.js'), import('./core/game.js'), import('./player/input.js'),
  ]);
  // A gesture can authorize pointer capture during startup, but never skips it.
  const cover = document.getElementById('loading');
  cover.addEventListener('mousedown', capture, {once:true});
  await Promise.all([loadLevel(), samples]);
  // Compile and present the first world frame behind the opaque cover.
  loop(performance.now());
  return start;
}

initLanguage();
try {
  const ready = prepare();
  await boot(ready);
  const start = await ready;
  start(true);
} catch (error) {
  document.getElementById('helios').hidden = true;
  const loading = document.getElementById('loading');
  loading.hidden = false;
  loading.textContent = translate('Ошибка загрузки комплекса.') + ' ' + error.message;
  console.error(error);
}
