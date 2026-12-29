import { $ } from '../rendering/webgl.js';
import { menuSound } from '../core/audio.js';

const menu = $('menu');
const choices = $('choices');
const panels = [$('mainPanel'), $('configPanel'), $('keysPanel')];
let silent = false;

function highlight(item) {
  if (!choices.contains(item)) return;
  choices.querySelector('.chosen')?.classList.remove('chosen');
  item.classList.add('chosen');
}
function panel(index, id) {
  panels.forEach((el, i) => el.hidden = i !== index);
  silent = true;
  $(id).focus();
  silent = false;
}
export function showMenu() {
  menu.hidden = false;
  panel(0, 'go');
  menuSound('menu-appears');
}
export function menuBack() {
  if (!$('keysPanel').hidden) panel(1, 'bindings');
  else if (!$('configPanel').hidden) panel(0, 'configure');
  else return false;
  menuSound('menu-confirm');
  return true;
}
$('configure').onclick = () => panel(1, 'sounds');
$('bindings').onclick = () => panel(2, 'backConfig');
$('backMain').onclick = () => panel(0, 'configure');
$('backConfig').onclick = () => panel(1, 'bindings');
$('sens').oninput = () => $('sensValue').value = $('sens').value;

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
  if ($('mainPanel').hidden) return;
  const buttons = [...choices.querySelectorAll('button:enabled')];
  const index = buttons.indexOf(choices.querySelector('.chosen'));
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault();
    buttons[(index + (e.key === 'ArrowUp' ? -1 : 1) + buttons.length) % buttons.length].focus();
  } else if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    if (!e.repeat) buttons[index]?.click();
  }
});
