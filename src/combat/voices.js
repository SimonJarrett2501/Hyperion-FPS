import { combatants } from './roster.js';
import { onApproach } from './arena.js';

// The four banks match the supplied recording names (unnumbered Death is #1).
const bank = (kind, count) =>
  Array.from({ length: count }, (_, i) => 'delta/' + kind + '-' + (i + 1));
export const lines = {
  idle: bank('idle', 4),
  ambush: bank('ambush', 3),
  attack: bank('attack', 6),
  death: bank('death', 6),
};
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const random = (a, b) => a + Math.random() * (b - a);

export function newVoices(count, guards=0) {
  return {
    actors: Array.from({ length: count+guards }, (_, id) => ({
      // Even spacing keeps every voice distinct and stable across level resets.
      rate: id<count ? (100 + 40 * id / Math.max(1, count - 1)) / 100 :
        1 + .4 * (id-count+.5) / guards,
      last: -Infinity,
      due: random(0, 4),
      previous: '',
    })),
    phase: 'idle',
    ambushCalled: false,
    next: 0,
    pair: false,
    previous: '',
    scream: '',
  };
}

// One spoken line at a time. A sudden casualty takes the second channel.
// Use simulation seconds for chatter deadlines, and actual playback for overlap.
export function updateVoices(g, io) {
  const v = g.voices;
  const inOffice = g.guards && g.player.z>88 && g.player.z<124;
  const phase = inOffice ? (g.guards.some(e=>e.visible&&!e.dead) ? 'attack' : 'idle') : g.deployment.phase;
  if (!io.voice || !g.audio || !g.sound) {
    for (const e of combatants(g)) if (e.dead) e.cried = true;
    return;
  }
  const now = g.time ?? g.audio.currentTime;
  const audible = onApproach(g.player) && g.player.z<124;
  for (const name of ['speech', 'death']) {
    const playing = v[name];
    if (!playing) continue;
    // Varispeed dialogue can outlast the original wall-clock estimate.
    if (playing.stopped ?? (now >= playing.end)) v[name] = null;
    else if (!audible || (name === 'speech' && playing.actor.dead)) {
      playing.stop();
      v[name] = null;
    } else playing.follow();
  }
  for (const e of combatants(g)) {
    if (!e.dead || e.cried) continue;
    e.cried = true;
    if (!audible) continue;
    const options = lines.death.filter((k) => g.clips[k] && k !== v.scream);
    if (!options.length) continue;
    // In a rapid series of kills, keep the newest event, never queue late cries.
    v.death?.stop();
    v.scream = pick(options);
    v.death = io.voice(e, v.scream, v.actors[e.id].rate);
  }
  if (!audible) return;
  if (phase !== v.phase) {
    // Switch banks without cutting a sentence or queuing stale replies.
    const wasWaiting = v.phase === 'ambush';
    v.phase = phase;
    v.next = now + 0.18;
    v.pair = false;
    for (const a of v.actors) {
      // Skip missed patrol lines after a silent ambush, retaining active cooldowns.
      if (wasWaiting && now - a.last >= 10) a.last = -Infinity;
      a.due = now;
    }
  }
  if (v.speech) {
    v.next = Math.max(v.next, v.speech.end + 0.12);
    return;
  }
  if (now < v.next || (phase === 'ambush' && v.ambushCalled)) return;
  const team = (inOffice ? g.guards : g.enemies).filter((e) => !e.dead);
  if (!team.length) return;
  const actor = (e) => v.actors[e.id];
  // Give the least recent speaker priority. Reserve enough time for the
  // remaining soldiers before their individual 25-second deadlines.
  team.sort((a, b) => actor(a).last - actor(b).last || actor(a).due - actor(b).due);
  const e = team[0],
    a = actor(e);
  const keys = lines[phase]
    .filter((k) => g.clips[k])
    .sort((a, b) => g.clips[a].duration - g.clips[b].duration);
  if (!keys.length) return;
  if (now < a.last + 10) return;
  // A single order for the whole squad, chosen uniformly. Never let the
  // periodic chatter scheduler favour short clips or send a second reply.
  if (phase === 'ambush') {
    const line = pick(keys);
    v.speech = io.voice(e, line, a.rate);
    if (v.speech) {
      v.ambushCalled = true;
      a.last = now;
      a.previous = v.previous = line;
    }
    return;
  }
  const duration = (k) => g.clips[k].duration / a.rate;
  // After this line the shortest two recordings can alternate without
  // repetition. Budget for those starts, including a small frame margin.
  function latestFinish(key) {
    let deadline = Infinity,
      reserved = 0,
      previous = key;
    for (const other of team.slice(1)) {
      const s = actor(other);
      if (Number.isFinite(s.last)) deadline = Math.min(deadline, s.last + 24.8 - reserved);
      previous = keys.find((k) => k !== previous) || keys[0];
      reserved += g.clips[previous].duration / s.rate + 0.32;
    }
    return deadline;
  }
  const options = keys.filter((k) => k !== v.previous);
  if (!options.length) options.push(keys[0]);
  const budget = options.map((key) => ({ key, free: latestFinish(key) - duration(key) - now }));
  const best = budget.reduce((x, y) => (x.free > y.free ? x : y));
  const latest = Math.min(a.last === -Infinity ? Infinity : a.last + 24.8, now + best.free - 0.32);
  // Keep ordinary replies clear of a scream whenever the next cooldown permits.
  if (now < Math.min(Math.max(a.due, v.death?.end || 0), latest)) return;
  const gap = v.pair ? random(0.85, 1.65) : random(0.16, 0.38);
  const fit = budget.filter((o) => o.free >= gap);
  const fresh = fit.filter((o) => o.key !== a.previous);
  const { key: line, free } = pick(fresh.length ? fresh : fit) || best;
  v.speech = io.voice(e, line, a.rate);
  if (!v.speech) return;
  a.previous = v.previous = line;
  a.last = now;
  a.due = now + random(10, 25);
  v.pair = !v.pair;
  v.next = v.speech.end + Math.max(0.12, Math.min(gap, free));
}
