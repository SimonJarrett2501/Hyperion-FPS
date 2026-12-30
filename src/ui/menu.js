import { menuSound, noise, stopEffects } from '../core/audio.js';
import { game } from '../core/state.js';
import { translate } from './language.js';
import { projectTitle, dismissTitle } from './title.js';
import { startRadio, stopRadio } from './radio.js';

const $ = id => document.getElementById(id);

const menu = $('menu');
let choices = $('titleChoices');
const panels = [$('mainPanel'), $('configPanel'), $('keysPanel'), $('front')];
let silent = false;

function highlight(item) {
  if (!choices.contains(item)) return;
  choices.querySelector('.chosen')?.classList.remove('chosen');
  item.classList.add('chosen');
}
const picker = $('language');
const toggle = $('languageToggle');
const option = $('languageOption');
function expandLanguages(open, restoreFocus = false) {
  toggle.setAttribute('aria-expanded', String(open));
  if (!open && option.classList.contains('chosen')) highlight(toggle);
  option.hidden = !open;
  if (restoreFocus) {
    silent = true;
    highlight(toggle);
    toggle.focus();
    silent = false;
  }
}
toggle.onclick = () => expandLanguages(option.hidden);
picker.addEventListener('change', () => {
  expandLanguages(false, true);
  refreshLanguage();
});
document.addEventListener('pointerdown', e => {
  if (!option.hidden && !picker.contains(e.target)) expandLanguages(false);
});
picker.addEventListener('focusout', e => {
  if (!picker.contains(e.relatedTarget)) expandLanguages(false);
});
function panel(index, id) {
  expandLanguages(false);
  panels.forEach((el, i) => el.hidden = i !== index);
  silent = true;
  highlight($(id));
  $(id).focus();
  silent = false;
}
export const atTitle = () => menu.classList.contains('title');
export function showTitle() {
  menu.hidden = false;
  menu.classList.add('title');
  choices = $('titleChoices');
  $('continueGame').hidden = game.first;
  panel(3, game.first ? 'newGame' : 'continueGame');
  projectTitle();
}
export function leaveTitle() {
  expandLanguages(false);
  dismissTitle();
  menu.hidden = true;
  menu.classList.remove('title');
}
export function showMenu() {
  choices = $('choices');
  menu.hidden = false;
  panel(0, 'go');
  menuSound('menu-appears');
}
export function menuBack() {
  if (!option.hidden) expandLanguages(false, true);
  else if (!$('keysPanel').hidden) panel(1, 'bindings');
  else if (!$('configPanel').hidden) backMain();
  else return false;
  menuSound('menu-confirm');
  return true;
}
function backMain() {
  if (atTitle()) panel(3, 'titleConfig');
  else panel(0, 'configure');
}
$('exit').onclick = showTitle;
$('titleConfig').onclick = $('configure').onclick = () => panel(1, 'sounds');
$('bindings').onclick = () => panel(2, 'backConfig');
$('backMain').onclick = backMain;
$('backConfig').onclick = () => panel(1, 'bindings');
$('sens').oninput = () => $('sensValue').value = $('sens').value;

export function toggleSound() {
  game.sound = !game.sound;
  if (!game.sound) {
    stopEffects();
    stopRadio();
  } else {
    if (atTitle()) startRadio();
    if (game.active) noise('tap');
    else menuSound('menu-confirm');
  }
  if (game.mix) game.mix.master.gain.value = game.sound ? Math.sqrt(game.speed) : 0;
  refreshLanguage();
}
export function refreshLanguage() {
  $('sounds').textContent = translate(game.sound ? 'Включён' : 'Выключен');
  game.redraw = true;
}
$('sounds').onclick = toggleSound;
$('full').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.()?.catch(() => {});
};
document.addEventListener('keydown', e => {
  if (atTitle() && e.key === 'Escape' && !e.repeat) menuBack();
});

const enabled = 'button:enabled, input:enabled, select:enabled';
menu.addEventListener('pointerover', e => {
  const item = e.target.closest(enabled);
  if (!item || item.contains(e.relatedTarget)) return;
  highlight(item);
  menuSound('menu-selection');
});
menu.addEventListener('focusin', e => {
  if (!e.target.matches(enabled)) return;
  highlight(e.target);
  if (!silent && e.target.matches(':focus-visible') && !e.target.matches(':hover'))
    menuSound('menu-selection');
});
menu.addEventListener('click', e => {
  if (e.target.closest(enabled)) menuSound('menu-confirm');
}, true);
menu.addEventListener('keydown', e => {
  if (picker.contains(e.target) && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
    e.preventDefault();
    if (e.key === 'ArrowRight') {
      expandLanguages(true);
      option.focus();
    } else expandLanguages(false, true);
    return;
  }
  if (e.key === 'Tab') {
    const current = panels.find(el => !el.hidden);
    const items = [...current.querySelectorAll(enabled)].filter(item => item.getClientRects().length);
    const first = items[0], last = items.at(-1);
    if (e.target === (e.shiftKey ? first : last)) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    }
    return;
  }
  if ($('mainPanel').hidden && $('front').hidden) return;
  const buttons = [...choices.querySelectorAll('button:enabled:not([hidden])')];
  const index = buttons.indexOf(choices.querySelector('.chosen'));
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault();
    const next = buttons[(index + (e.key === 'ArrowUp' ? -1 : 1) + buttons.length) % buttons.length];
    highlight(next);
    next.focus();
  } else if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    if (!e.repeat) buttons[index]?.click();
  }
});
