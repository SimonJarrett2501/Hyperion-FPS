import { translate } from '../ui/language.js';
const $ = (id) => document.getElementById(id),
  cv = $('screen'),
  gl = cv.getContext('webgl2', { antialias: false, alpha: false });
function fail(e) {
  $('loading').hidden = false;
  $('loading').textContent = translate('Ошибка загрузки.') + ' ' + e;
  console.error(e);
}
window.onerror = (msg) => fail(msg);
if (!gl) throw Error(translate('Нужен браузер с поддержкой WebGL 2.'));
function shader(t, s) {
  const a = gl.createShader(t);
  gl.shaderSource(a, '#version 300 es\nprecision highp float; precision highp int;\n' + s);
  gl.compileShader(a);
  if (!gl.getShaderParameter(a, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(a));
  return a;
}
function program(v, f) {
  const p = gl.createProgram();
  gl.attachShader(p, shader(gl.VERTEX_SHADER, v));
  gl.attachShader(p, shader(gl.FRAGMENT_SHADER, f));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
  return p;
}
const unit = (p, n) => gl.getUniformLocation(p, n);
function createBuffer(data, binding = gl.ARRAY_BUFFER) {
  let b = gl.createBuffer();
  gl.bindBuffer(binding, b);
  gl.bufferData(binding, data, gl.STATIC_DRAW);
  return b;
}

export { $, cv, gl, program, unit, createBuffer };
