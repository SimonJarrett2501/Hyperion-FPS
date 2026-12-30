import { cross, diff, norm } from '../core/math.js';
import { makeMesh } from '../physics/surfaces.js';
import { gl, createBuffer } from './webgl.js';

// Small rigid accessories use the soldier shader. The case keeps a copy of
// the same triangles for interaction, impacts and clipped bullet marks.
function geometry(collision) {
  const vertices = [], indices = [];
  function quad(a, b, c, d, color, uv) {
    const normal = norm(cross(diff(b, a), diff(c, a)));
    const base = vertices.length / 11;
    const corners = [a,b,c,d];
    corners.forEach((p,i) => vertices.push(...p,...normal,...(uv?.[i] ?? [0,0]),...color));
    for (const j of [0,1,2,0,2,3]) {
      indices.push(base+j);
      if (collision) collision.push(...corners[j], ...normal, 0,0,3,0,0,0,0,0);
    }
  }
  function box(x,y,z,w,h,d,color,top=true,bottom=true) {
    const a=x-w/2, b=x+w/2, l=y-h/2, u=y+h/2, f=z+d/2, r=z-d/2;
    const ring=[[a,f],[b,f],[b,r],[a,r]];
    ring.forEach(([i,j],k)=>{
      const [m,n]=ring[(k+1)%4];
      quad([i,l,j],[m,l,n],[m,u,n],[i,u,j],color);
    });
    if (top) quad(...ring.map(([i,j])=>[i,u,j]),color);
    if (bottom) quad(...ring.reverse().map(([i,j])=>[i,l,j]),color);
  }
  function finish(tex) {
    const vao=gl.createVertexArray();
    gl.bindVertexArray(vao);
    createBuffer(new Float32Array(vertices));
    for(const [i,size,offset] of [[0,3,0],[1,3,12],[2,2,24],[5,3,32]]) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,size,gl.FLOAT,false,44,offset);
    }
    const elements=createBuffer(new Uint16Array(indices),gl.ELEMENT_ARRAY_BUFFER);
    gl.bindVertexArray(null);
    return {vao,elements,count:indices.length,rigid:true,emit:0,tex};
  }
  return {quad,box,finish};
}
const steel=[.34,.36,.38], rubber=[.035,.036,.043], chrome=[.73,.76,.79];
const red=[.76,.021,.009], gold=[.91,.53,.047];

// Revolved sections, dimensions in metres, tip at z=0, plunger along +Z.
function lathe(profile) {
  const mesh=geometry();
  for(let k=1;k<profile.length;k++){
    const [z,r,color]=profile[k], [prev,r0]=profile[k-1];
    for(let i=0;i<16;i++){
      const at=(n,r,h)=>[r*Math.cos(n*Math.PI/8),r*Math.sin(n*Math.PI/8),h];
      const a=at(i,r0,prev), b=at(i+1,r0,prev), c=at(i+1,r,z), d=at(i,r,z);
      // Start an end cap from the non-degenerate edge.
      if(!r0) mesh.quad(c,d,a,b,color);
      else mesh.quad(a,b,c,d,color);
    }
  }
  return mesh.finish();
}

function kit(texture,position,surfaces) {
  const faces=[], body=geometry(faces), lid=geometry(faces);
  const {box}=body;
  box(0,.038,0,.63,.076,.362,gold,false);
  box(0,.08,0,.636,.008,.368,rubber);
  box(0,.109,0,.63,.050,.362,gold,false,false);
  // Inverse perspective of the supplied lid. Keep its original lettering.
  function point(i,j) {
    const u=i/16, v=j/10, w=1+.152954*u-.229083*v;
    return [[.63*(u-.5),.134,.362*(v-.5)],
      [(1414.78*u+168.64*v+159)/(2048*w),(-242.06*u+265.04*v+317)/(1152*w)]];
  }
  for(let i=0;i<16;i++) for(let j=0;j<10;j++){
    const q=[point(i,j+1),point(i+1,j+1),point(i+1,j),point(i,j)];
    lid.quad(...q.map(p=>p[0]),chrome,q.map(p=>p[1]));
  }
  for(const sign of [-1,1]){
    for(const side of [-1,1]){
      box(sign*.291,.067,side*.166,.054,.132,.039,steel);
      box(sign*.304,.063,side*.163,.033,.094,.048,rubber);
      box(sign*.292,.039,side*.187,.012,.012,.005,chrome);
    }
    box(sign*.181,.083,.186,.068,.1,.021,rubber);
    box(sign*.181,.094,.197,.061,.078,.012,steel);
    box(sign*.181,.073,.205,.034,.052,.008,chrome);
    box(sign*.181,.063,.21,.023,.015,.004,rubber);
    box(sign*.091,.045,.199,.022,.028,.051,steel);
    box(sign*.16,.094,-.187,.058,.047,.02,steel);
  }
  box(0,.045,.226,.198,.024,.02,rubber);
  box(0,.049,.232,.136,.019,.014,steel);
  const mesh=makeMesh(new Float32Array(faces),Array.from({length:faces.length/42},(_,i)=>i*42));
  surfaces.push({mesh,matrix:()=>position,repairKit:true});
  return [body.finish(),lid.finish(texture)];
}

export function prepareSupplies(texture,position,surfaces) {
  return {
    kit:kit(texture,position,surfaces),
    valve:lathe([[0,.023],[.01,.023,rubber],[.014,.021,chrome],[.015,.018,steel],
      [.023,.018,red],[.026,.015,red],[.026,.007,red],[.025,.005,steel],[.025,0,rubber]]),
    syringe:lathe([[0,0],[0,.002,steel],[.032,.002,chrome],[.034,.008,steel],
      [.046,.009,chrome],[.052,.019,steel],[.059,.019,rubber],[.06,.02,chrome],
      [.088,.02,steel],[.089,.021,chrome],[.10,.021,red],[.105,.022,chrome],
      [.193,.022,steel],[.196,.024,chrome],[.207,.024,rubber],[.209,.026,steel],
      [.222,.026,chrome],[.225,.022,steel],[.225,0,rubber]]),
    plunger:lathe([[0,.009],[.039,.009,chrome],[.04,.024,steel],[.047,.024,rubber],
      [.049,.022,red],[.049,0,red]]),
  };
}
