import { cross,diff,mul,norm,rot,tr,trans,vadd } from '../core/math.js';
import { fitPanels } from './truck-panels.js';
import { makeMesh } from '../physics/surfaces.js';
import { wheelCenter } from '../vehicles/drive.js';

// The authored SG-1 is in the first bay of the baked level. Keep its paint,
// tyres, rims, mirrors and lamp housings. Split only the moving rigid islands.
const wheelRuns=[1761,2185,2609,3030,3453,3874,4299,4724,5146];
const black=[.075,.081,.083], iron=[.21,.23,.24], silver=[.54,.56,.54];
const pad=[.215,.209,.18], seam=[.38,.35,.26], ochre=[.82,.46,.09];
const dial=[.88,.84,.64,54], green=[.35,.93,.53,54], red=[1,.18,.056,54];
function tri(out,a,b,c,paint) {
  const n=norm(cross(diff(b,a),diff(c,a)));
  for(const p of [a,b,c])out.push(...p,...n,0,0,paint[3]??3,...paint.slice(0,3),-1,-1);
}
function quad(out,a,b,c,d,paint) {
  tri(out,a,b,c,paint);
  tri(out,a,c,d,paint);
}
function box(out,x,y,z,w,h,d,color,m) {
  const pts=[];
  for(let i=0;i<8;i++) {
    const p=[x+(i&1?w:-w)/2,y+(i&2?h:-h)/2,z+(i&4?d:-d)/2];
    pts.push(m?trans(m,p):p);
  }
  for(const [a,b,c,d] of [[0,4,6,2],[1,3,7,5],[0,1,5,4],[2,6,7,3],[0,2,3,1],[4,5,7,6]])
    quad(out,pts[a],pts[b],pts[c],pts[d],color);
}
function rod(out,a,b,r,color,n=10) {
  const f=norm(diff(b,a));
  const u=norm(cross(f,Math.abs(f[1])>.8?[1,0,0]:[0,1,0])),v=cross(f,u);
  const p=(c,i)=>vadd(vadd(c,u,r*Math.cos(i*Math.PI*2/n)),v,r*Math.sin(i*Math.PI*2/n));
  for(let i=0;i<n;i++) {
    const A=p(a,i),B=p(b,i),C=p(b,i+1),D=p(a,i+1);
    quad(out,A,D,C,B,color);
    tri(out,a,D,A,color);tri(out,b,B,C,color);
  }
}
// Bake planar detail UVs once in the unposed mesh. Use one projection per
// triangle so smooth normals cannot switch axes as the part rotates.
function bakeDetailUV(data) {
  for(let i=0;i<data.length;i+=42) {
    const a=data.subarray(i,i+3);
    const ab=diff(data.subarray(i+14,i+17),a);
    const ac=diff(data.subarray(i+28,i+31),a);
    const [x,y,z]=cross(ab,ac).map(Math.abs);
    const top=y>Math.max(x,z);
    const u=!top && x>z ? 2:0, v=top ? 2:1;
    for(let j=i;j<i+42;j+=14) {
      data[j+6]=data[j+u];
      data[j+7]=data[j+v];
      data[j+12]=-2; // local detail, no static lightmap
    }
  }
}
// Shear the reveals with the rake of the glass. The inner frames have their
// own faces and close the full depth of the aperture up to the rubber seal.
function frame(out,front,s,offset,width,bottom,top,depth,paint) {
  const m=tr(0,0,0);
  const tilt=front?-.286:-.3*s;
  m[front?4:6]=tilt;
  m[front?12:14]=-tilt*1.97;
  const y=(bottom+top)/2;
  if(front)box(out,1.601,y,offset,depth,top-bottom,width,paint,m);
  else box(out,offset,y,.991*s,width,top-bottom,depth,paint,m);
}
function cab(out,doors,rim) {
  const B=(...args)=>box(out,...args);
  B(.82,.84,0,1.74,.08,1.91,iron);
  B(.02,1.66,0,.09,1.77,1.77,black);
  B(.77,2.537,0,1.56,.064,1.775,iron);
  B(.58,2.484,0,.54,.047,.38,black);
  B(.58,2.459,0,.32,.008,.19,dial);
  frame(out,true,0,0,1.78,1.954,2.02,.17,black);
  frame(out,true,0,0,1.78,2.377,2.528,.169,black);
  frame(out,true,0,-.005,.134,2.018,2.38,.188,iron);
  for(const s of [-1,1]) {
    const z=.47*s;
    // Pillars run all the way from the sill to the headlining.
    B(.9,1.146,.969*s,1.72,.545,.09,iron);
    B(.292,1.671,.891*s,.457,.556,.22,iron);
    B(.293,2.195,.837*s,.456,.637,.141,iron);
    B(.478,1.94,.838*s,.079,1.004,.155,black);
    B(1.549,1.675,.901*s,.087,.604,.195,iron);
    B(.776,2.469,.818*s,1.51,.113,.097,black);
    frame(out,true,0,.853*s,.17,1.966,2.423,.197,iron);
    frame(out,false,s,1.535,.065,1.968,2.428,.156,black);
    frame(out,false,s,1.012,1.02,2.392,2.533,.113,black);
    const door=doors[(s+1)/2];
    box(door,1.018,1.694,1.002*s,.99,.55,.092,iron);
    frame(door,false,s,1.014,.984,1.937,1.989,.12,black);
    frame(door,false,s,1.015,.983,2.367,2.408,.116,black);
    frame(door,false,s,.576,.103,1.988,2.37,.12,iron);
    frame(door,false,s,1.415,.162,1.988,2.37,.133,iron);
    box(door,1.02,1.477,.96*s,.984,.052,.068,black);
    box(door,1.05,1.765,.94*s,.68,.27,.04,pad);
    box(door,1.02,1.654,.905*s,.59,.06,.097,black);
    rod(door,[.85,1.81,.895*s],[1.1,1.81,.895*s],.02,silver);
    for(const x of [.85,1.1])rod(door,[x,1.81,.895*s],[x,1.81,.956*s],.02,silver);
    // Seats are set back to leave room for the pack. The central slot clears the RPK.
    B(.565,1.08,z,.38,.38,.43,black);
    B(.627,1.25,z,.78,.10,.56,iron);
    B(.627,1.315,z,.76,.092,.54,pad);
    B(.157,1.623,z,.14,.86,.55,pad);
    B(.157,2.13,z,.17,.235,.42,pad);
    for(let j=0;j<5;j++) {
      B(.235,1.48+j*.106,z,.022,.071,.45,[.27,.254,.215]);
      B(.414+j*.115,1.365,z,.084,.014,.44,seam);
    }
    for(const side of [-1,1]){
      B(.612,1.368,z+.265*side,.68,.09,.054,black);
      B(.225,1.66,z+.255*side,.065,.67,.055,black);
    }
    B(1.44,.978,z,.3,.09,.64,black);
    // Non-slip steps and vertical entry rails.
    for(const h of [.51,.79]) {
      B(1.094,h,1.28*s,.69,.056,.37,iron);
      for(let i=0;i<7;i++)B(.824+i*.09,h+.031,1.31*s,.032,.012,.26,black);
      B(1.094,h,1.472*s,.68,.035,.015,ochre);
    }
    for(const x of [.78,1.408])B(x,.69,1.164*s,.056,.442,.079,black);
    rod(out,[.435,1.36,1.206*s],[.435,1.96,1.09*s],.023,ochre);
    for(const [x,y,w] of [[.435,1.36,1.206],[.435,1.96,1.09]])
      rod(out,[x,y,w*s],[x,y,.98*s],.023,iron);
  }
  B(1.584,1.434,0,.146,1.068,1.80,iron);
  B(1.512,1.784,0,.159,.38,1.842,black);
  B(1.469,1.961,0,.296,.061,1.859,iron);
  B(1.501,1.996,0,.23,.02,1.73,black);
  B(1.419,1.763,.509,.05,.274,.655,iron);
  B(1.386,1.84,.509,.04,.04,.18,black);
  for(let i=0;i<6;i++)B(1.39,1.858,.026+i*.041,.084,.124,.028,black);
  // Recessed instrument binnacle, luminous scales, switch bank and heater vents.
  B(1.432,1.854,-.469,.159,.325,.79,iron);
  B(1.343,1.851,-.469,.028,.293,.756,black);
  B(1.413,2.013,-.469,.182,.026,.82,black);
  for(const [z,r] of [[-.469,.115],[-.704,.078],[-.234,.078]]) {
    const y=1.859;
    rod(out,[1.319,y,z],[1.337,y,z],r+.009,silver,28);
    rod(out,[1.312,y,z],[1.324,y,z],r,black,28);
    for(let j=0;j<=20;j++) {
      const a=(j/20-.5)*4.6;
      const m=mul(tr(1.308,y,z),rot(0,a));
      B(0,.86*r,0,.006,j%5 ? .009:.019,.004,j>17?red:dial,m);
    }
    if(z!==-.469)B(0,r*.33,0,.007,r*.75,.006,red,mul(tr(1.305,y,z),rot(0,z<-.5?-.82:.64)));
  }
  for(let j=0;j<5;j++) {
    B(1.393,1.674,.009+.067*j,.093,.072,.049,iron);
    B(1.34,1.704,.009+.067*j,.018,.013,.025,j%2?green:red);
  }
  for(let i=0;i<2;i++){
    const z=-.63+i*.31;
    B(1.37,1.07,z,.14,.045,.12,iron);
    for(let j=-1;j<=1;j++) B(1.33,1.099,z+j*.032,.117,.014,.015,black);
  }
  rod(out,[1.49,1.553,-.47],wheelCenter,.058,black);
  const point=i=>[0,.218*Math.cos(i*Math.PI/16),.218*Math.sin(i*Math.PI/16)];
  for(let i=0;i<32;i++) rod(rim,point(i),point(i+1),.018,i===0||i===31?ochre:black,10);
  for(const a of [Math.PI/2,-Math.PI/2,Math.PI])
    box(rim,0,.121,0,.027,.17,.041,iron,rot(0,a));
  rod(rim,[-.028,0,0],[.038,0,0],.068,black,20);
  box(rim,-.032,0,0,.011,.037,.084,ochre);
  rod(out,[1.02,.89,.012],[.93,1.478,.012],.018,iron);
  rod(out,[.93,1.44,.012],[.91,1.522,.012],.037,black);
}

// Clip each beam at the first obstruction on its axis. This keeps closed
// shutters opaque to the headlights even when the driver steps outside.
export function lampReach(game) {
  const t=game.truck;
  function pair(on,x,y,z,range) {
    if(!on)return [0,0];
    const dir=trans(t.body,[1,0,0],0);
    return [-z,z].map(w=>game.shotRay(trans(t.body,[x,y,w]),dir,range).t+.22);
  }
  return [...pair(t.low,3.89,1.32,.97,26),...pair(t.high,1.74,2.665,.45,65)];
}

export function prepareTruck(source,buffer,objects,game) {
  const t=()=>game.truck;
  const parts=[];
  function part(matrix,glass=false) {
    const data=[];
    parts.push({data,matrix,glass});
    return data;
  }
  const body=part(()=>t().body);
  const wheels=Array.from({length:8},(_,i)=>part(()=>t().wheels[i].matrix));
  const doors=[0,1].map(i=>part(()=>t().leaves[i]));
  const rim=part(()=>t().rim);
  const needle=part(()=>mul(t().body,mul(tr(1.304,1.859,-.469),rot(0,-2.3+4.6*Math.abs(t().speed)*3.6/40))));
  box(needle,0,.041,0,.007,.09,.006,red);
  const screens=[part(()=>t().body,true),...doors.map((_,i)=>part(()=>t().leaves[i],true))];
  for(let i=0;i<source.length;i+=42) {
    const j=i/42, kind=source[i+8];
    let out=body, material=kind;
    if(j>=wheelRuns[0] && j<wheelRuns[8]) out=wheels[wheelRuns.findIndex(n=>n>j)-1];
    else if(j>=261 && j<1393) {
      const side=+(j>=823);
      if(kind===6){out=screens[side+1];material=53;}
      else out=doors[side];
    } else if(kind===6) {
      if(source[i]<1.72 && source[i+1]<2.51){out=screens[0];material=53;}
      else material=source[i]>3?51:52;
    }
    for(let k=i;k<i+42;k+=14) {
      out.push(...source.subarray(k,k+14));
      out[out.length-6]=material;
    }
  }
  cab(body,doors,rim);
  for(const p of parts) {
    const data=fitPanels(new Float32Array(p.data));
    bakeDetailUV(data);
    p.vao=buffer(data);
    p.count=data.length/14;
    objects.push({mesh:makeMesh(data,Array.from({length:p.count/3},(_,i)=>i*42)),matrix:p.matrix,truck:true});
    delete p.data;
  }
  return (gl,eye,world,draw,glass)=>{
    if(Math.hypot(t().x-eye[0],t().z-eye[2])>200)return;
    for(const p of parts)if(p.glass===glass) {
      gl.bindVertexArray(p.vao);
      world(p.matrix());
      draw(0,p.count);
    }
  };
}
