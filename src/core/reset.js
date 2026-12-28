import { restartBattle } from '../combat/battle.js';
import { resetZoom } from '../player/optics.js';
import { stopEffects } from './audio.js';
import { game } from './state.js';
import { $ } from '../rendering/webgl.js';
import { live, resetGait } from '../player/animation.js';
import { play, release } from '../weapons/rpk29.js';
import { spawn } from '../levels/layout.js';
import { setupDoors } from '../levels/doors.js';

export function resetLevel() {
  stopEffects();
  restartBattle(game);
  game.keys = {};
  game.remain = 0;
  game.shotCount = 0;
  game.altitude = game.vertical = 0;
  game.airborne = false;
  game.recovery = game.impact = 0;
  game.moving = false;
  resetGait();
  Object.assign(game, spawn());
  game.orbit = 0;
  game.third = false;
  setupDoors();
  game.ducked = false;
  game.drops = [];
  game.marks = [];
  game.sparks = [];
  game.ammo = 45;
  game.aimOn = game.aimLock = false;
  game.cmd = '';
  game.kick = game.flashTimer = 0;
  play('Hip');
  release();
  game.locomotion = 'stand';
  game.open = game.hybrid = false;
  resetZoom(game);
  Object.assign(live, {
    visor: 0,
    face: 'auto',
    life: 0,
    blink: 1,
    pain: 0,
    clench: 0,
  });
  $('expression').value = 'auto';
  $('manual').hidden = true;
}
