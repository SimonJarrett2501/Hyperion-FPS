import { lines } from '../combat/voices.js';
import { metalFloor } from '../levels/layout.js';

// Gain, leading silence in seconds, optional per-contact offsets and duration.
// The original four-second recordings stay intact. Skip incomplete edge hits.
export const samples = {
  'sg1/steady': [2.2,0],
  'sg1/accelerate': [1.25,0],
  'sg1/ignite': [2.4,0],
  'sg1/stall': [2.1,0],
  'sg1/suspension': [1.4,0],
  'sg1/door-open': [1.25,.04],
  'sg1/door-close': [1,.92],
  'sg1/seat-rustling': [2.4,0],
  'sg1/collides-metal': [.9,0],
  'sg1/collides-concrete': [1.15,0],
  'infantryman/open': [1, 0],
  'infantryman/helmet': [.84, 0],
  'infantryman/suffocate': [1, 0],
  'constant-statics': [1.6, 0],
  'temporary-statics': [0.95, 0],
  'time-freeze': [0.7, 0],
  'time-resume': [0.6, 0],
  'menu-appears': [0.75, 0.095],
  'menu-confirm': [0.66, 0.018],
  'menu-selection': [0.7, 0],
  'rifle-taking-on': [0.26, 0],
  'rifle-putting-back': [0.34, 0],
  'magazine-drop': [0.24, 0.2],
  ...Object.fromEntries(Object.values(lines).flat().map(key=>[key,[1,0]])),
  'bullet-metal-1': [0.34, 0],
  'bullet-metal-2': [0.30, 0],
  'bullet-metal-3': [0.19, 0],
  'bullet-concrete-1': [0.34, 0],
  'bullet-concrete-2': [0.29, 0.128],
  'bullet-concrete-3': [0.21, 0],
  'bullet-flyby': [0.53, 0.47],
  'lamp-buzz': [1.2, 0],
  'mars-wind': [0.36, 0],
  'delta-shot': [0.76, 0],
  'rpk-shot': [0.84, 0],
  'aiming-on': [1.95, 0.175],
  'aiming-off': [1.3, 0.105],
  'target-locked': [.57, 0],
  'hud-switch': [3.6, 0],
  'zoom-in': [6.2, 0],
  'zoom-out': [6.2, 0],
  'helmet-visor': [3.8, 0.11],
  'magazine-detach': [0.235, 0.215],
  'magazine-dispensary': [0.92, 0],
  'magazine-insert': [0.24, 0],
  'door-handle-open': [0.76, 0.025],
  'door-handle-close': [0.43, 0.14],
  'door-handle-blocked': [0.52, 0.025],
  'door-operated': [0.81, 0],
  gate: [.7, 0],
  'button-granted': [0.55, 0],
  'button-denied': [0.55, 0],
  'new-u-pack': [4.2, 0.085],
  'new-u-start': [0.78, 0],
  'new-u-wings': [0.78, 0],
  'new-u-tunnel': [1.55, 0.42],
  'new-u-build': [0.8, 0.085],
  stumble: [.83, .56],
  fall: [.73, 0],
  'gets-up': [.94, 0],
  heal: [1.1, 0],
  repair: [1.25, 0],
  airlock: [0.95, 0],
  'walk-concrete': [0.68, 0, [0.2, 0.79, 1.33, 1.89, 2.43, 3.01], 0.46],
  'walk-metal': [0.32, 0, [0.4, 0.9, 1.42, 1.97, 2.45, 2.96, 3.42], 0.4],
  'run-concrete': [0.83, 0, [0.27, 0.6, 0.92, 1.26, 1.57, 1.91, 2.21, 2.54, 2.86, 3.22, 3.54], 0.26],
  'run-metal': [0.31, 0, [0.04, 0.37, 0.71, 1.04, 1.34, 1.71, 2.04, 2.38, 2.7, 3.06, 3.39], 0.27],
};

export function footstep(x, z, running) {
  const metal = metalFloor(x, z);
  return (running ? 'run-' : 'walk-') + (metal ? 'metal' : 'concrete');
}

export const titleSamples = ['constant-statics', 'temporary-statics', 'menu-selection', 'menu-confirm'];
export async function loadSamples(clips, keys = Object.keys(samples)) {
  if (!globalThis.OfflineAudioContext) return;
  const decoder = new OfflineAudioContext(2, 1, 44100);
  await Promise.all(keys.map(async (key) => {
    if (clips[key]) return;
    try {
      const url = new URL('../../assets/audio/' + key + '.mp3', import.meta.url);
      if (key === 'rpk-shot' || key === 'delta-shot') url.search = '?v=acoustic1';
      if (key.startsWith('infantryman/')) url.search = '?v=pitch80';
      const response = await fetch(url);
      if (!response.ok) throw new Error(String(response.status));
      clips[key] = await decoder.decodeAudioData(await response.arrayBuffer());
    } catch (error) {
      console.warn('Sound unavailable:', key, error);
    }
  }));
}
