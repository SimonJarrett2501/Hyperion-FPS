import { initLanguage, translate } from './ui/language.js';
initLanguage();
try {
  await import('./player/input.js');
  const { loadLevel } = await import('./rendering/scene.js');
  await loadLevel();
  const { loop } = await import('./core/game.js');
  document.getElementById('loading').hidden = true;
  requestAnimationFrame(loop);
} catch (error) {
  const loading = document.getElementById('loading');
  loading.hidden = false;
  loading.textContent = translate('Ошибка загрузки комплекса.') + ' ' + error.message;
  console.error(error);
}
