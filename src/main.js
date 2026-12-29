import { loadSamples, titleSamples, samples } from './core/samples.js';
import { game } from './core/state.js';
import { soundOn } from './core/audio.js';
import { initLanguage, translate } from './ui/language.js';
import { boot } from './ui/boot.js';
import { atTitle, showTitle, leaveTitle, refreshLanguage } from './ui/menu.js';
import { startRadio } from './ui/radio.js';

const $ = id => document.getElementById(id);
initLanguage();
refreshLanguage();
showTitle();
const radio = loadSamples(game.clips, titleSamples).then(() => {
  if (atTitle()) startRadio();
});

// Give the poster a paint before starting shader compilation and bulk downloads.
// The button and the background loader share this single promise, even on a fast click.
let engine, running = false;
async function prepare() {
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const [{ loadLevel }, runtime] = await Promise.all([
    import('./rendering/scene.js'), import('./core/game.js'), import('./player/input.js'),
  ]);
  engine = runtime;
  await Promise.all([loadLevel(), radio,
    loadSamples(game.clips, Object.keys(samples).filter(key => !titleSamples.includes(key)))]);
}
const ready = prepare().catch(error => {
  console.error(error);
  return error;
});
$('newGame').onclick = async () => {
  if (!atTitle()) return;
  leaveTitle();
  $('loading').hidden = false;
  if (!game.first) engine.restart();
  // Authorize the pointer and audio in the user gesture even on a cold load.
  soundOn();
  // A new run can inherit a suspended airlock or wind loop. Keep it silent
  // through the intro until the first update at spawn has reset the mix.
  if (game.mix) game.mix.master.gain.value = 0;
  try {
    $('screen').requestPointerLock?.()?.catch(() => { game.freeMouse = true; });
  } catch { game.freeMouse = true; }
  try {
    const resources = ready.then(error => {
      if (error) throw error;
      if (!running) {
        engine.loop(performance.now());
        running = true;
      }
    });
    await boot(resources);
    game.lock = document.pointerLockElement === $('screen');
    engine.start(true);
    if (game.mix && game.sound) game.mix.master.gain.value = 1;
  } catch (error) {
    if (document.pointerLockElement) document.exitPointerLock();
    $('helios').hidden = true;
    $('loading').textContent = translate('Ошибка загрузки комплекса.') + ' ' + error.message;
    console.error(error);
  }
};
$('continueGame').onclick = () => {
  if (game.first || !atTitle()) return;
  leaveTitle();
  engine.start();
};
