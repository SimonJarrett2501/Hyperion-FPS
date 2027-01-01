import { createTruck } from '../vehicles/drive.js';
import { restartBattle } from '../combat/battle.js';
import { resetZoom } from '../player/optics.js';
import { stopEffects } from './audio.js';
import { game } from './state.js';
import { $ } from '../rendering/webgl.js';
import { live, resetGait } from '../player/animation.js';
import { play, release } from '../weapons/rpk29.js';
import { arrival } from './reconstruction.js';
import { spawn } from '../levels/layout.js';
import { setupDoors } from '../levels/doors.js';

export function resetLevel() {
  stopEffects();
  game.dialogue = null;
  restartBattle(game);
  game.reconstruction = game.receipt = null;
  setupDoors();
  game.drops = [];
  game.marks = [];
  game.sparks = [];
  game.ammo = 45;
  game.shotCount = 0;
  game.truck=createTruck();
  resetPlayer('Hip');
  Object.assign(game, spawn());
}

export function returnToStation() {
  const stowed = game.mode === 'Carry' || game.mode === 'Stow';
  Object.assign(game, arrival(game.vitals));
  game.air.exposure = game.air.vision = 0;
  resetPlayer(stowed ? 'Carry' : 'Hip');
}

function resetPlayer(mode) {
  game.lastBody = null;
  game.targetLock = null;
  game.footing = game.cargoLaunch = null;
  game.impactFatigue = 0;
  game.criticalReserve = game.repairTime = null;
  game.exhausted = false;
  game.treatment = game.injection = null;
  game.keys = {};
  game.remain = 0;
  game.altitude = game.vertical = 0;
  game.airborne = false;
  game.recovery = game.impact = 0;
  game.moving = false;
  resetGait();
  game.orbit = 0;
  game.third = false;
  game.ducked = false;
  game.aimOn = game.aimLock = false;
  game.cmd = '';
  game.kick = game.flashTimer = 0;
  play(mode);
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
