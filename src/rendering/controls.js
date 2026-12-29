import { mul, rot, step, tr } from '../core/math.js';
import { gaugeAngle } from '../levels/atmosphere.js';
import { buttons, panel } from '../levels/controls.js';
import { makeMesh } from '../physics/surfaces.js';
import { gl } from './webgl.js';
import { inView } from './visibility.js';

// Five vertex counts, SG-1 vertices and the two used rows of the GLB's
// glyph atlas. Each physical part shares its matrix with the bullet trace.
export function prepareControls(bytes, mapBuffer, surfaces, game) {
  const counts = new Uint32Array(bytes, 0, 5);
  const data = new Float32Array(bytes, 20, counts.reduce((a,b)=>a+b,0)*14);
  const glyphs = new Uint8Array(bytes, 20+data.byteLength, 1024*64);
  const vao = mapBuffer(data);
  let first = 0;
  const [body, pointer, lens, casing, cap] = Array.from(counts, count => {
    const ids = [];
    for (let i=first*14; i<(first+count)*14; i+=42) {
      if (data[i+8] !== 44) ids.push(i); // lettering
    }
    const part = {first, count, mesh:makeMesh(data,ids)};
    first += count;
    return part;
  });

  function bind(control, part, matrix = () => control.matrix) {
    const object = {...part, control, matrix};
    surfaces.push(object);
    return object;
  }
  const axle = mul(panel.matrix,tr(.15,.15,0));
  const dial = [
    bind(panel,body),
    bind(panel,pointer,()=>mul(axle,rot(2,gaugeAngle(game.air)))),
  ];
  const glass = bind(panel,lens);
  const switches = buttons.map(button => [
    bind(button,casing),
    bind(button,cap,()=>{
      const press = game.air.press;
      if (press?.control !== button) return button.matrix;
      const t = game.time-press.time;
      const travel = step(0,.075,t)*(1-step(.13,.3,t));
      return travel ? mul(button.matrix,tr(0,0,-.022*travel)) : button.matrix;
    }),
  ]);
  function visible(control, r) {
    const [x,y,z] = control.center;
    return [x-r,y-r,z-r,x+r,y+r,z+r];
  }
  const dialBounds = visible(panel,.72);
  const bounds = buttons.map(b=>visible(b,.22));
  function draw(part, setWorld) {
    setWorld(part.matrix());
    gl.drawArrays(gl.TRIANGLES,part.first,part.count);
  }
  function render(pv, setWorld, transparent) {
    gl.bindVertexArray(vao);
    if (inView(pv,dialBounds)) {
      if (transparent) draw(glass,setWorld);
      else for (const part of dial) draw(part,setWorld);
    }
    if (!transparent) {
      for (let i=0; i<switches.length; i++) {
        if (inView(pv,bounds[i])) for (const part of switches[i]) draw(part,setWorld);
      }
    }
  }
  return {glyphs,render};
}
