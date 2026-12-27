import { loadSamples } from './core/samples.js';
import { game } from './core/state.js';
import { initLanguage, translate } from './ui/language.js';
initLanguage();
try {
  await import('./player/input.js');
  const { loadLevel } = await import('./rendering/scene.js');
  await Promise.all([loadLevel(), loadSamples(game.clips)]);
  const { loop } = await import('./core/game.js');
  document.getElementById('loading').hidden = true;
  requestAnimationFrame(loop);
} catch (error) {
  const loading = document.getElementById('loading');
  loading.hidden = false;
  loading.textContent = translate('Ошибка загрузки комплекса.') + ' ' + error.message;
  console.error(error);
}
