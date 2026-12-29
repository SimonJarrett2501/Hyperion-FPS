const byId = id => document.getElementById(id);
const frame = () => new Promise(resolve => requestAnimationFrame(resolve));

async function emblem() {
  const file = await fetch(new URL('../../assets/ui/helios.svg', import.meta.url));
  if (!file.ok) throw Error('Helios SVG ' + file.status);
  const root = new DOMParser().parseFromString(await file.text(), 'image/svg+xml').documentElement;
  if (root.localName !== 'svg') throw Error('Helios SVG');
  const holder = byId('helios');
  holder.classList.add('centered');
  holder.replaceChildren(root);
  // The supplied animation holds the unfolded figure between 39.5% and 57.6%.
  // Scrub the original SMIL tracks, retaining the exact pivots and easing.
  root.pauseAnimations();
  const duration = root.querySelector('animateTransform').getSimpleDuration();
  let ready = false;
  async function play() {
    let previous = await frame(), phase = 0;
    const cycle = 2460;
    let stop = Infinity;
    while (phase < stop) {
      const now = await frame();
      phase += Math.min(now - previous, 80) / cycle;
      previous = now;
      if (ready && stop === Infinity) stop = Math.max(1, Math.ceil(phase - .40)) + .46;
      root.setCurrentTime((Math.min(phase, stop) % 1) * duration);
    }
  }
  const running = play();
  return async () => {
    ready = true;
    await running;
    const before = holder.getBoundingClientRect();
    holder.classList.remove('centered');
    const after = holder.getBoundingClientRect();
    const dx = before.x - after.x + (before.width - after.width) / 2;
    const dy = before.y - after.y + (before.height - after.height) / 2;
    byId('caption').animate([{opacity:1},{opacity:0}], {duration:190, fill:'forwards'});
    await holder.animate([
      {transform:`translate(${dx}px,${dy}px) scale(${before.width / after.width})`},
      {transform:'none'},
    ], {duration:760, easing:'cubic-bezier(.53,0,.16,1)'}).finished;
  };
}

export async function boot(resources) {
  for (const animation of byId('caption').getAnimations()) animation.cancel();
  const [dock] = await Promise.all([emblem(), resources]);
  await dock();
  const hud = byId('visor');
  hud.style.opacity = '1';
  hud.animate([{opacity:0},{opacity:1}], {duration:310});
  await Promise.all([...hud.querySelectorAll('.bar i')].map(bar =>
    bar.animate([{transform:'scaleX(0)'},{transform:'scaleX(1)'}],
      {duration:660, easing:'cubic-bezier(.3,0,.3,1)'}).finished
  ));
  const black = byId('loading');
  await black.animate([{opacity:1},{opacity:0}], {duration:500}).finished;
  black.hidden = true;
}
