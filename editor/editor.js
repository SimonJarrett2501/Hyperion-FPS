import { defaults, target, advance, poseAt } from '../src/station/motion.js';
import { loadStation } from '../src/station/model.js';
import { clamp } from '../src/core/math.js';
import { view } from './view.js';
import { bake } from './export.js';

const $ = (s) => document.querySelector(s),
  all = (s) => Array.from(document.querySelectorAll(s));
const icons = {
  save: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  grid: 'M3 3h18v18H3zM9 3v18m6 0V3M3 9h18m0 6H3',
  focus: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  expand: 'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6',
  moon: 'M20 15A9 9 0 0 1 9 3 9 9 0 1 0 20 15Z',
  signal:
    'M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14M8 8a6 6 0 0 0 0 8m8-8a6 6 0 0 1 0 8M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  scan: 'M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5M7 9l5-3 5 3v6l-5 3-5-3zM7 9l5 3 5-3m-5 3v6',
  reset: 'M4 4v6h6M4 10a8.5 8.5 0 1 1 1 7',
  mouse: 'M5 9a7 7 0 0 1 14 0v6a7 7 0 0 1-14 0zM12 6v4',
  play: 'M6 4L20 12 6 20Z',
  pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  back: 'M5 5v14M18 5 8 12l10 7z',
  next: 'M19 5v14M6 5l10 7-10 7z',
  loop: 'M16 2l4 4-4 4M20 6H8a5 5 0 0 0-5 5v2m5 9-4-4 4-4M4 18h12a5 5 0 0 0 5-5v-2',
};
function icon(name) {
  return (
    '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' +
    icons[name] +
    '" fill="' +
    (['play', 'pause'].includes(name) ? 'currentColor' : 'none') +
    '"/></svg>'
  );
}
all('[data-icon]').forEach((i) => (i.innerHTML = icon(i.dataset.icon)));
const cfg = { ...defaults },
  range = $('#range'),
  slider = $('#time'),
  canvas = $('canvas');
let t = cfg.wake,
  clock = 0,
  destination = 1,
  running = false,
  loop = false,
  preview = false,
  paused = false,
  dirty = true;
const end = () => cfg.wake + cfg.deploy;
const pos = (el) => el.style.setProperty('--pos', (100 * el.value) / el.max + '%');
function run(on) {
  running = on;
  $('#play').innerHTML = icon(on ? 'pause' : 'play');
  $('#play').setAttribute('aria-label', on ? 'Пауза' : 'Воспроизвести');
}
function show() {
  slider.max = end();
  slider.value = t;
  pos(slider);
  pos(range);
  $('.timeline').style.setProperty('--wake', (100 * cfg.wake) / end() + '%');
  $('#total').textContent = end().toFixed(2);
  $('#clock').textContent = t.toFixed(2);
  $('#meters').textContent = Number(range.value).toLocaleString('ru') + ' м';
  for (const item of all('[data-mode],[data-jump]')) {
    const selected =
      Number(item.dataset.mode ?? item.dataset.jump) ===
      (preview ? (t === 0 ? 0 : t <= cfg.wake ? 1 : 2) : destination);
    item.classList.toggle('chosen', selected);
    if (item.dataset.mode) item.setAttribute('aria-pressed', selected);
  }
  dirty = true;
}
function seek(value) {
  paused = false;
  preview = false;
  run(false);
  t = clamp(value, 0, end());
  destination = t === 0 ? 0 : t <= cfg.wake ? 1 : 2;
  if (!t) clock = 0;
  show();
}
function go(mode) {
  if (mode === 0 && range.value <= 10) range.value = 15;
  if (mode === 1 && range.value > 10) range.value = 8;
  paused = false;
  preview = false;
  destination = mode;
  run(t !== [0, cfg.wake, end()][mode]);
  show();
}
all('[data-mode]').forEach((el) => (el.onclick = () => go(Number(el.dataset.mode))));
all('[data-jump]').forEach(
  (el) =>
    (el.onclick = () => {
      const k = Number(el.dataset.jump);
      go(k);
      seek([0, cfg.wake, end()][k]);
    }),
);
range.oninput = () => go(target(+range.value, false));
slider.oninput = () => seek(+slider.value);
$('#back').onclick = () => seek(t - 1 / 30);
$('#forward').onclick = () => seek(t + 1 / 30);
$('#loop').onclick = () => $('#loop').setAttribute('aria-pressed', (loop = !loop));
$('#play').onclick = () => {
  if (running) {
    paused = true;
    return run(false);
  }
  if (paused) {
    paused = false;
    return run(true);
  }
  if (!preview) {
    preview = true;
    destination = t >= end() ? 0 : 2;
  }
  run(true);
};
const sets = [
  [
    'Подъём',
    'м',
    [
      ['body', 'Корпус'],
      ['antenna', 'Антенна'],
      ['shroud', 'Кожух'],
    ],
  ],
  [
    'Поворот',
    '°',
    [
      ['red', 'Красные панели'],
      ['lid', 'Крышка'],
      ['hatch', 'Нижний люк'],
      ['wing', 'Крылья'],
      ['emitter', 'Излучатели'],
    ],
  ],
  [
    'Длительность',
    'с',
    [
      ['wake', 'Активация'],
      ['deploy', 'Раскрытие'],
    ],
  ],
];
function build() {
  const panel = $('#params');
  panel.replaceChildren();
  for (const [title, unit, rows] of sets) {
    const h = document.createElement('h3');
    h.textContent = title;
    panel.append(h);
    for (const [key, label] of rows) {
      const row = document.createElement('label');
      row.className = 'param';
      const [min, max, step] =
        unit === 'м' ? [0, 1, 0.01] : unit === '°' ? [0, 180, 1] : [0.3, 6, 0.1];
      row.innerHTML =
        label +
        '<span><input type="number" aria-label="' +
        label +
        '" min="' +
        min +
        '" max="' +
        max +
        '" step="' +
        step +
        '" value="' +
        cfg[key] +
        '">' +
        unit +
        '</span>';
      const field = row.querySelector('input');
      field.onchange = () => {
        const segment = t <= cfg.wake ? t / cfg.wake : 1 + (t - cfg.wake) / cfg.deploy;
        cfg[key] = field.value === '' ? cfg[key] : clamp(+field.value, min, max);
        field.value = cfg[key];
        t = segment <= 1 ? segment * cfg.wake : cfg.wake + (segment - 1) * cfg.deploy;
        show();
      };
      panel.append(row);
    }
  }
}
$('#reset').onclick = () => {
  Object.assign(cfg, defaults);
  build();
  seek([0, cfg.wake, end()][destination]);
};
build();
show();

function controls({ cam, reset }) {
  const refresh = () => {
    dirty = true;
    $('#scale').textContent = Math.round(cam.zoom * 100) + '%';
  };
  $('#home').onclick = () => {
    reset();
    refresh();
  };
  $('#grid').onclick = () => {
    $('#grid').setAttribute('aria-pressed', (cam.grid = !cam.grid));
    refresh();
  };
  $('#expand').onclick = () =>
    document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen();
  canvas.oncontextmenu = (e) => e.preventDefault();
  const fingers = new Map();
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
  };
  canvas.onlostpointercapture = (e) => fingers.delete(e.pointerId);
  canvas.onpointermove = (e) => {
    if (!fingers.has(e.pointerId)) return;
    const [x, y] = fingers.get(e.pointerId),
      dx = e.clientX - x,
      dy = e.clientY - y;
    if (fingers.size === 2) {
      const [u, v] = Array.from(fingers.entries()).find(([k]) => k !== e.pointerId)[1];
      cam.zoom = clamp(
        (cam.zoom * Math.hypot(e.clientX - u, e.clientY - v)) /
          Math.max(1, Math.hypot(x - u, y - v)),
        0.5,
        5,
      );
    } else if (e.buttons & 6 || e.shiftKey) {
      const scale = 3.48 / canvas.clientHeight / cam.zoom;
      cam.focus[0] -= dx * scale * Math.cos(cam.yaw);
      cam.focus[1] += dy * scale;
      cam.focus[2] += dx * scale * Math.sin(cam.yaw);
    } else {
      cam.yaw -= dx * 0.009;
      cam.pitch = clamp(cam.pitch + dy * 0.008, 0.025, 1.56);
    }
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    refresh();
  };
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      cam.zoom = clamp(cam.zoom * Math.exp(-e.deltaY * 0.0012), 0.5, 5);
      refresh();
    },
    { passive: false },
  );
  window.addEventListener('keydown', (e) => {
    if (e.target.matches('input[type=number], select') || e.altKey || e.ctrlKey || e.metaKey)
      return;
    if (['1', '2', '3'].includes(e.key)) go(+e.key - 1);
    else if (e.code === 'Space') $('#play').click();
    else if (e.code === 'ArrowLeft') $('#back').click();
    else if (e.code === 'ArrowRight') $('#forward').click();
    else if (e.code === 'KeyF') $('#home').click();
    else return;
    e.preventDefault();
  });
  new ResizeObserver(refresh).observe(canvas);
}
try {
  const asset = await loadStation(),
    display = view(canvas, asset);
  controls(display);
  $('#save').disabled = false;
  $('#save').onclick = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(bake(asset, cfg));
    link.download = 'New-You.glb';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  };
  let last = performance.now(),
    beacon;
  function tick(now) {
    const elapsed = Math.max(0, (now - last) / 1000);
    last = now;
    clock += elapsed;
    const dt = Math.min(0.1, elapsed);
    if (running) {
      const next = advance(t, destination, dt * Number($('#speed').value), cfg);
      t = next;
      if (Math.abs(t - [0, cfg.wake, end()][destination]) < 1e-7) {
        t = [0, cfg.wake, end()][destination];
        if (!t) clock = 0;
        if (loop && preview) destination = destination === 0 ? 2 : 0;
        else {
          preview = false;
          run(false);
        }
      }
      show();
    }
    const blink = t === 0 && (clock * 1000) % 1000 < 50;
    if (dirty || blink !== beacon) {
      display.render(poseAt(t, clock, cfg));
      dirty = false;
      beacon = blink;
      $('#message').hidden = true;
    }
    requestAnimationFrame(tick);
  }
  tick(last);
} catch (error) {
  $('#message').textContent = 'Ошибка загрузки · ' + error.message;
  console.error(error);
}
