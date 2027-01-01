import { doorSide } from '../vehicles/ride.js';
import { balance } from '../combat/balance.js';
import { damageColors } from '../combat/damage.js';
import { map } from '../levels/sg1.js';
import { sprintLimit, exposed } from '../levels/atmosphere.js';
import { language, translate } from './language.js';
import { zoneAt } from '../levels/layout.js';
import { dot } from '../core/math.js';
import { $ } from '../rendering/webgl.js';
import { live } from '../player/animation.js';
import { game } from '../core/state.js';
import { aimFactor } from '../rendering/scene.js';
import { lowStamina } from '../player/footing.js';
import { stamina, injuryStamina, repairSeconds, healSeconds, effectSeconds } from '../player/treatment.js';
import { focusKit, focusDoor, focusPanel, lockHint } from '../levels/doors.js';

const text = (key, value) => {
  const v = translate(value);
  if ($(key).textContent !== v) $(key).textContent = v;
};
function msg(s, d = 1.5) {
  game.hint = s;
  game.remain = d;
}
const causes = {
  shot: 'Смертельное пулевое ранение',
  explosion: 'Смертельная взрывная травма',
  hypoxia: 'Удушье, обморожение',
  fall: 'Переломы, несовместимые с жизнью',
};

function ui() {
  const subtitle = $('subtitle');
  const words = game.active && !game.reconstruction && game.dialogue?.current?.line[language];
  subtitle.hidden = !words;
  if (subtitle.textContent !== (words || '')) subtitle.textContent = words || '';
  document.body.classList.toggle('reconstructing', !!game.reconstruction);
  const receipt = $('receipt');
  receipt.hidden = !game.receipt || game.paused;
  if (game.receipt) {
    text('cause', causes[game.receipt.cause]);
    receipt.style.opacity = Math.min(1, game.receipt.remaining * 2);
  }
  if (game.reconstruction) return;
  let { x, z } = game.player;
  const v=game.vitals;
  $('health').style.transform='scaleX('+v.health/balance.health+')';
  $('armour').style.transform='scaleX('+v.armour/balance.armour+')';
  $('confirmHit').hidden=v.hit<=0;
  $('damage').style.opacity=String(v.flash/.32);
  for(const node of $('helios').querySelectorAll('g[id]:not(#left-side)')) {
    node.style.color=damageColors[Math.min(damageColors.length - 1, v.zones[node.id] || 0)];
  }
  text('zone', zoneAt(x, z));
  $('optics').hidden = game.third || live.visor >= .28;
  $('optics').style.opacity = Math.max(0, 1 - live.visor / .28);
  $('readout').classList.toggle('hybrid', game.hybrid);
  text('ir', game.hybrid ? 'Вкл' : 'Выкл');
  text('power', Number(game.magnification.toFixed(1)) + '×');
  let stored = game.mode === 'Carry' || game.mode === 'Stow',
    unloaded = game.mode === 'Reload' && game.clock > 0.413 && game.clock < 2.67,
    ads = aimFactor() > 0.86;
  text('mag', unloaded ? '––' : String(game.ammo).padStart(2, '0'));
  $('mag').classList.toggle('low', game.ammo < 9);
  $('ammoLine').style.transform = 'scaleX(' + (unloaded ? 0 : game.ammo / 45) + ')';
  const burst = !stored && game.mode !== 'Reload' && game.ammo && !game.rightOn && !ads;
  $('ammo').classList.toggle('burst', !!burst);
  $('ammo').classList.toggle('single', !stored && game.mode !== 'Reload' && !!game.ammo && !burst);
  $('ammo').classList.toggle('stowed', stored);
  text(
    'auto',
    stored
      ? 'На ранце'
      : game.mode === 'Reload'
        ? 'Перезарядка'
        : !game.ammo
          ? 'Пусто'
          : game.rightOn || ads
            ? 'S'
            : 'A',
  );
  const air = game.air;
  const dose = game.treatment;
  $('fatigue').hidden = !dose && !air.exposure && !game.impactFatigue && !injuryStamina(game);
  if (!$('fatigue').hidden) {
    const value = stamina(game);
    $('stamina').style.transform = 'scaleX(' + value + ')';
    $('fatigue').classList.toggle('depleted', lowStamina(game));
    if (dose) {
      const healing = dose.time < healSeconds;
      const remaining = Math.ceil((healing ? healSeconds : effectSeconds) - dose.time);
      text('condition', translate(healing ? 'Лечение' : 'Восстановление') + ' · ' + remaining);
    } else if (air.exposure) text('condition', 'Низкое давление');
    else text('condition', Math.round(value * 100) + '%');
  }
  text(
    'seal',
    air.exposure >= sprintLimit
      ? 'Гипоксия · бег недоступен'
      : game.open && exposed(air, x, z)
        ? 'Нет воздуха · закрой забрало'
        : game.open
          ? 'Забрало открыто'
          : 'Герметично',
  );
  $('seal').hidden = !game.open;
  $('seal').classList.toggle('danger', game.open && exposed(air, x, z));
  const truck=game.truck, ride=truck.ride;
  $('ammo').hidden=!!ride;
  $('drive').hidden=ride?.phase!=='drive';
  if(ride?.phase==='drive') {
    text('speedometer',(truck.speed<-.01?'R ':'')+Math.round(Math.abs(truck.speed)*3.6)+' '+translate('км/ч'));
    text('motor',truck.ignition?'I · Пуск':truck.running?'I · Заглушить':'I · Завести');
    text('lowLamp','L · Ближний');
    text('highLamp','K · Дальний');
    $('motor').classList.toggle('off',!truck.running);
    $('lowLamp').classList.toggle('lit',truck.low);
    $('highLamp').classList.toggle('lit',truck.high);
    text('driveKeys',translate('W · Газ   S · Тормоз / задний ход')+'\n'+translate('A/D · Руль   E · Выйти'));
  }
  const control = !ride && focusPanel();
  let d = !ride && focusDoor(),
    s = '';
  if (game.remain > 0) s = game.hint;
  else if (ride) s = '';
  else if (doorSide(game)) s = 'E   ·   Сесть в СГ-1';
  else if (game.injection != null) s = 'Инъекция';
  else if (focusKit()) s = v.armour < balance.armour ? 'Удерживай E   ·   Ремонт 3 с' : 'Броня в норме';
  else if (air.cycling)
    s = map.doors.some((d) => d.airlock && d.q > 0)
      ? 'Закрытие дверей'
      : translate('Выравнивание давления') + ' · ' + Math.ceil(air.remaining);
  else if (control?.type === 'panel') s = air.vacuum ? 'Е   ·   Впустить воздух' : 'Е   ·   Откачать воздух';
  else if (control?.gate) s = control.gate.moving ? '' :
    control.gate.open ? 'Е   ·   Закрыть ворота' : 'Е   ·   Открыть ворота';
  else if (control) s = control.type === 'gate' ? 'Е   ·   Нажать кнопку' : 'Е   ·   Вызвать шлюз';
  else if (d && !d.busy) {
    let toward =
      dot([game.player.x - d.x, 0, game.player.z - d.z], [Math.sin(d.a), 0, Math.cos(d.a)]) *
        d.sign <
      0;
    s = d.lock
      ? lockHint(d)
      : d.q > 0.5
        ? 'Е   ·   Закрыть'
        : toward
          ? 'Е   ·   Потянуть'
          : 'Е   ·   Толкнуть';
  } else if (!stored && game.mode !== 'Draw' && game.mode !== 'Reload' && game.ammo === 0)
    s = 'R   ·   Сменить магазин';
  const ring = $('repairRing');
  const repairing = game.repairTime != null && game.active;
  ring.toggleAttribute('hidden', !repairing);
  if (repairing) $('repairFill').style.strokeDashoffset = 100*(1-game.repairTime/repairSeconds);
  const down = game.footing?.kind === 'fall';
  $('prompt').hidden = down || !s || !game.active;
  text('prompt', s);
  $('cross').hidden = !!ride || down || game.injection != null || (!game.third && live.visor > .06 && live.visor < .75) || stored || game.mode === 'Reload' || game.mode === 'Draw';
  $('cross').classList.toggle('ads', ads);
  $('cross').style.setProperty('--gap', 6 + game.kick * 12 + live.move * 3 + 'px');
  $('badge').hidden = !!ride || !(live.crouch > 0.25 || live.run > 0.25 || game.airborne);
  text('badge', game.airborne ? 'Прыжок' : live.crouch > 0.25 ? 'Присед' : 'Бег');
}

export { text, msg, ui };
