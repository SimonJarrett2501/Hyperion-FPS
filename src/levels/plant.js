// Plan in metres. Local elevation zero is the warehouse floor. All solid
// boxes below feed both the scene mesh and the broad phase for the suit.
import { datum, gates } from './gates.js';

export const blocks = [], solids = [], fixtures = [], flights = [], signs = [];
export const trucks = [[79,138],[79,145]];
export const foundryZ = 344;
export const endShutters = [-16.8,16.8].map(x=>[x,467.63]);
export const pit = -59.235;
const lowerDeck = -57.4609375; // top of the imported maintenance walkways
function box(x,y,z,w,h,d,finish='wall',solid=true) {
  const b=[x-w/2,datum+y,z-d/2,x+w/2,datum+y+h,z+d/2];
  if (finish) blocks.push({b,finish});
  if (solid) solids.push(b);
}
function lamp(x,y,z) {
  box(x,y-.11,z,2.5,.11,.52,'iron',false);
  box(x,y-.15,z,2.22,.04,.31,'lamp',false);
  fixtures.push([x,datum+y-.165,z,.95,.84,.6,.16]);
}
function label(x,y,z,dir,text,w=2.7) {
  box(x,y-.24,z,w,.48,.06,'dark',false);
  signs.push({x,y:y+datum,z:z+dir*.035,dir,text,w});
}
// Intervals include the full width of each opening. Fill only the lintel.
function partition(axis,pos,a,b,h,holes=[],thick=.24) {
  const segment=(lo,hi,y)=>{
    if(hi-lo<.001 || h<=y) return;
    const m=(lo+hi)/2;
    if(axis==='z') box(m,y,pos,hi-lo,h-y,thick);
    else box(pos,y,m,thick,h-y,hi-lo);
  };
  for(const [c,w,height] of holes) {
    segment(a,c-w/2,0);
    segment(c-w/2,c+w/2,height);
    a=c+w/2;
  }
  segment(a,b,0);
}
function rail(x,z,X,Z,y,high=1.08) {
  const n=Math.ceil(Math.hypot(X-x,Z-z)/2);
  for(let i=0;i<=n;i++) box(x+(X-x)*i/n,y,z+(Z-z)*i/n,.064,high,.064,'iron');
  for(const h of [high*.49,high])
    box((x+X)/2,y+h-.038,(z+Z)/2,Math.abs(x-X)+.076,.076,Math.abs(z-Z)+.076,'yellow');
}
// Open steel treads with two handrails. Walkers use the line through the
// nosings. Bullets and camera rays resolve the gaps between individual steps.
function stairs(x,z,dir,height,length,width,base=0) {
  const n=Math.ceil(height/.195), run=length/n, rise=height/n;
  flights.push({x,z,dir,height,length,width,base});
  for(let i=0;i<n;i++) {
    const cz=z+dir*(i+.5)*run, y=base+(i+1)*rise;
    box(x,y-.07,cz,width,.07,run-.012,'deck',false);
    box(x,y-.068,cz-dir*(run/2-.009),width+.01,.065,.009,'yellow',false);
    for(const s of [-1,1]) {
      const edge=x+s*width/2;
      box(edge,y-.26,cz,.085,.26,run,null);
      if(i%4===0||i===n-1) box(edge,y,cz,.055,1,.055,'iron');
      box(edge,y+1,cz,.077,.075,run+.01,null);
    }
  }
}
function road(x,z0,z1) {
  const c=(z0+z1)/2, d=z1-z0;
  box(x,-.36,c,8,.36,d,'floor');
  box(x,4.25,c,8,.27,d);
  for(const s of [-1,1]) {
    box(x+s*3.56,.008,c,.09,.006,d,'yellow',false);
    // Terminate the conduit inside the jamb, clear of the moving steel.
    const inset=z0===88 ? .64 : 0;
    box(x+s*3.77,3.69,c+inset/2,.16,.16,d-inset,'rust',false);
  }
  for(let z=z0+3;z<z1-1;z+=6) {
    lamp(x,4.25,z);
    box(x,.009,z,.11,.006,2.4,'white',false);
    for(const s of [-1,1]) {
      box(x+3.9*s,0,z,.16,4.24,.27,'iron');
      box(x+3.795*s,.03,z,.05,1.55,.28,'hazard',false);
    }
  }
}

const quartersOpenings = [104,114];
// Two vehicle lanes with the personnel block between them.
for(const s of [-1,1]) {
  const x=s*16.62;
  road(x,88,123.75);
  box(s*20.77,0,106.125,.3,4.25,35.25);
  partition('x',s*12.74,88.5,123.75,4.25,[[99,2.6,2.85],[119,2.6,2.85]]);
  for(const z of [99,119]) {
    box(s*11.37,-.3,z,2.74,.3,2.6,'floor');
    box(s*11.37,2.85,z,2.74,.2,2.6);
    for(const k of [-1,1]) box(s*11.37,0,z+k*1.4,2.74,2.85,.2);
  }
  partition('x',s*9.88,96.5,123.75,3.3,[[99,2.6,2.85],[119,2.6,2.85]]);
  partition('x',s*1.25,100.5,117.5,3.3,quartersOpenings.map(z=>[z,1.3,2.5]));
  for(const z of [100.5,109,117.5]) box(s*5.57,0,z,8.38,3.3,.24);
  for(const z of quartersOpenings) {
    lamp(s*5.6,3.3,z);
    for(const k of [-1,1]) box(s*1.25,0,z+k*.575,.27,2.25,.15,'iron');
    box(s*1.25,2.25,z,.27,.25,1.3,'iron');
  }
  for(const z of [99,119]) lamp(s*6,3.3,z);
  // End the second transverse hallway at the central passage.
  box(s*5.57,0,120.55,8.38,3.3,.24);
  box(s*1.25,0,122.1,.24,3.3,3.3);
}
box(0,-.3,110.25,20,.3,27.5,'floor');
box(0,3.3,110.125,20,.26,27.25);
for(const z of [99,104,109,114,119,122.5]) lamp(0,3.3,z);
const roomHeight=9.65, frontZ=88.5, rearZ=96.5, wall=.24, roomHalf=10-wall;
partition('z',rearZ,-10,10,roomHeight,[[0,2.2,2.65]],wall);
label(0,2.97,96.66,1,'ДИСПЕТЧЕРСКАЯ');
label(0,2.97,123.58,-1,'РЕМОНТНЫЙ ЦЕХ');
box(0,-.32,(frontZ+rearZ)/2,20,.32,rearZ-frontZ,'floor');
export const gallery = 4.225-datum;
const deckThickness=.22;
box(0,roomHeight,(frontZ+rearZ)/2,20,.3,rearZ-frontZ);
for(const s of [-1,1])
  box((roomHalf+wall/2)*s,0,(frontZ+rearZ)/2,wall,roomHeight,rearZ-frontZ);
// The balcony is at absolute +4.225, not 4.225 above the warehouse slab.
// End the concrete at the underside of the steel deck.
box(0,0,88.66,2*roomHalf,gallery-deckThickness,.25);
const stairStart=90.4, turnZ=94.81, landingEnd=rearZ-wall/2;
const stairEdge=-5.3, landingEdge=-5.95;
box((roomHalf+stairEdge)/2,gallery-deckThickness,90.6,roomHalf-stairEdge,deckThickness,4.8,'deck');
box((stairEdge-roomHalf)/2,gallery-deckThickness,89.2,roomHalf+stairEdge,deckThickness,2.4,'deck');
// One slab spans both flights all the way to the inside faces of the walls.
box((landingEdge-roomHalf)/2,gallery/2-.2,(turnZ+landingEnd)/2,
    roomHalf+landingEdge,.2,landingEnd-turnZ,'deck');
stairs(-8.76,stairStart,1,gallery/2,turnZ-stairStart,1.48);
stairs(-6.85,turnZ,-1,gallery/2,turnZ-stairStart,1.48,gallery/2);
rail(-5.29,92.98,9.66,92.98,gallery);
rail(-5.29,90.48,-5.29,92.98,gallery);
rail(-7.8,frontZ,-7.8,90.36,gallery);
rail(-5.98,94.94,-5.98,landingEnd-.04,gallery/2);
for(const x of [-3,1,6]) {
  lamp(x,roomHeight,91);
  lamp(x,gallery-deckThickness,91);
}
for(const x of [-5.5,5.5]) lamp(x,roomHeight,94.5);
// The left bank upstairs faces the warehouse through the projecting bay.
export const bay = {front:84.61, back:88, nose:2.34, half:4.26, floor:4.26, roof:7.8};
export const lookoutHalfWidth = z=>bay.nose+(bay.half-bay.nose)*(z-bay.front)/(bay.back-bay.front);
export function inLookout(x,z) {
  return z>=bay.front && z<=bay.back && Math.abs(x)<=lookoutHalfWidth(z);
}
const consoles = [[-3,0,89.43],[5.5,0,89.43],[5.5,gallery,89.43]];
for(const [x,y,z] of consoles) {
  box(x,y,z,3.4,1.08,.8,'iron');
  for(const offset of [-1,0,1]){
    box(x+offset,y+1.08,z-.14,.9,.65,.15,'dark');
    box(x+offset,y+1.12,z-.06,.81,.51,.02,'screen',false);
  }
}
// Leave the centre pane clear to look down at the container lids.
const boothY=bay.floor-datum;
box(-1.25,boothY,85.36,1.98,.94,.8,'iron');
box(-1.25,boothY+.94,85.36,2.02,.06,.84,'steel');
for(const x of [-1.73,-.77]) {
  box(x,boothY+1,85.2,.9,.61,.15,'dark');
  box(x,boothY+1.05,85.28,.8,.51,.02,'screen',false);
  box(x,boothY+1,85.57,.62,.035,.21,'dark',false);
  for(const k of [-1,0,1]) box(x,boothY+1.035,85.57+k*.06,.55,.009,.038,'steel',false);
}
lamp(0,bay.roof-datum,86.5);
// Connect both portals, preserving the imported steel balcony surround.
for(const [a,b] of [[-9.567,-7.53],[-6.54,-bay.half],[bay.half,4.877]])
  box((a+b)/2,gallery,88.09,b-a,3.61,.18);
box(-7.035,gallery+2.25,88.09,.99,1.36,.18);
// The inner jambs and lintel meet the side walls and roof on the same plane.
const jambZ=(88.2+frontZ)/2, jambDepth=frontZ-88.2;
for(const [a,b] of [[-roomHalf,-7.53],[-6.54,-bay.half],[bay.half,roomHalf]])
  box((a+b)/2,gallery,jambZ,b-a,roomHeight-gallery,jambDepth);
box(-7.035,gallery+2.25,jambZ,.99,roomHeight-gallery-2.25,jambDepth);
box(0,bay.roof-datum,(bay.back+frontZ)/2,2*bay.half,.41,frontZ-bay.back);
box(0,gallery-deckThickness,88.1,2*bay.half,deckThickness,.2,'deck');

box(-5.626,gallery-.19,87.31,5.088,.19,1.376,null);
box(-6.087,gallery,86.68,4.166,1.13,.08,null);

// Repair hall, 110.68 x 50 m. Leave room under the continuous gallery
// for raised shutters, lights and vehicle clearance.
box(29.94,-.5,149,110.68,.5,50,'floor');
box(29.94,15.5,149,110.68,.5,50);
for(const x of [-25.4,85.28]) box(x,0,149,.5,15.5,50);
partition('z',124,-25.4,85.28,15.5,[[-16.62,7.6,4.1],[0,2.2,2.72],[16.62,7.6,4.1]],.5);
function serviceWall(z,h,t) {
  // An elevated access passage flanks each roadway.
  partition('z',z,-25.4,25.4,h,[[-24,2,5],[-16.8,7.6,4.1],[16.8,7.6,4.1],[24,2,5]],t);
  for(const s of [-1,1]) box(s*24,0,z,2,2,t);
}
serviceWall(174,15.5,.5);
box(55.34,0,174,59.88,15.5,.5);
for(const s of [-1,1]) {
  const z=149+s*23.8,edge=149+s*22.9;
  box(30,4.78,z,110,.22,1.8,'deck');
  box(30,4.54,edge,110,.24,.13,'iron');
  rail(-21.45,edge,81.35,edge,5);
  for(let x=-18;x<84;x+=9) lamp(x,4.78,z);
  // Crane runway beams and rails are fastened to the long walls.
  box(30,12.6,z,110,.56,.69,'iron');
  box(30,13.16,z,110,.14,.16,'steel');
  for(let x=-20;x<85;x+=10) {
    box(x,5,z+s*.68,.46,10.5,.38,'iron');
    if(Math.abs(x)>21 || (Math.abs(x)>2 && Math.abs(x)<12)) {
      box(x,0,z+s*.68,.46,4.78,.38,'iron');
      box(x,4.36,z,.46,.42,1.66,'steel');
      box(x,.03,z+s*.47,.32,1.38,.08,'hazard',false);
    }
    box(x,12.32,z,.55,.28,1.35,'steel');
    box(x,5.04,z+s*.47,.32,1.38,.08,'hazard',false);
  }
}
for(const [x,dir] of [[-24.1,1],[84,-1]]) {
  box(x,4.78,149,1.8,.22,45.8,'deck');
  for(let z=131;z<170;z+=9) {
    box(x-dir*.77,0,z,.35,4.78,.47,'iron');
    box(x,4.39,z,1.78,.39,.47,'steel');
  }
  rail(x+dir*.88,126.25,x+dir*.88,171.75,5);
  for(const s of [-1,1]) {
    const cx=x+dir*1.77;
    // Land at a break in the inside rail beside the corner.
    stairs(cx,149+s*14.8,s,5,8.1,1.53);
    rail(cx+dir*.88,149+22.9*s,cx+dir*.88,149+22.15*s,5);
  }
}
for(const [x,z] of trucks) {
  box(x,0,z,8.18,1.45,2.96,null);
  box(x+1.2,1.45,z,5.64,1.22,2.04,null);
  box(x-2.72,1.45,z,2.04,.17,2.04,null);
  for(const s of [-1,1]) box(x,.012,z+2.2*s,10,.008,.095,'white',false);
}
// Twin-girder travelling bridge, bogies, trolley, reeved hook and cab.
for(const s of [-1,1]) {
  const x=33+s*1.23;
  box(x,13.65,149,.85,1.17,47.6,'yellow');
  for(const y of [13.55,14.82]) box(x,y,149,1.07,.12,47.6,'iron');
  box(33,13.3,149+s*23.8,5.7,.35,.88,'yellow');
  for(let z=127;z<=171;z+=3) box(x,13.64,z,.98,1.18,.095,'steel',false);
  for(const z of [145.5,146.5]) box(33+s*.49,7.1,z,.042,6.47,.042,'dark',false);
}
box(33,12.9,146,4.3,.66,3.1,'iron');
box(33,14.94,146,4,.45,3.1,'steel');
box(33,6.68,146,1.6,.62,1.35,'hazard');
for(const [x,y,w,h] of [[33,6.1,.21,.58],[33.34,5.89,.89,.22],[33.73,6.09,.16,.27]])
  box(x,y,146,w,h,.21,'iron');
box(31.8,10.8,129,2.8,2.76,3.4,'yellow');
box(31.8,11.63,129,2.86,1.48,3.46,'screen');
for(let x=-20;x<85;x+=10) {
  box(x,15,149,.31,.5,49.5,'iron');
  for(let z=130;z<=169;z+=9) lamp(x,15,z);
}
for(const z of [128,170]) box(30,.002,z,106,.003,.085,'yellow',false);
for(const s of [-1,1]) {
  const x=s*16.8;
  for(let z=126;z<174;z+=5) box(x,.008,z,.115,.01,2.1,'white',false);
  for(const k of [-1,1]) box(x+3.72*k,.012,149,.11,.008,49.4,'yellow',false);
  road(x,174.25,219);
  for(const dx of [-4.14,4.14]) box(x+dx,0,196.625,.28,4.25,44.75);
  stairs(s*24,170.38,1,2,3.37,1.52);
  box(s*24,1.64,197,2,.36,46,'deck');
  box(s*24,5,196.625,2,.25,44.75);
  for(const k of [-1,1]) box(s*24+k*1.12,2,196.625,.24,3,44.75);
  for(let z=177;z<219;z+=6) lamp(s*24,4.99,z);
  label(x,4.44,173.7,-1,'ЛИТЕЙНЫЙ ЦЕХ');
  label(x,4.44,124.3,1,'СКЛАД');
}

const crossings=[274,344,414];
// Leave the road junctions, footbridges and staircase landings open.
function spans(start,end,build) {
  for(const z of crossings) {
    build(start,z-1.08);
    start=z+1.08;
  }
  build(start,end);
}
function crashBarrier(x,a,b) {
  const mid=(a+b)/2, len=b-a;
  box(x,0,mid,.23,.26,len,'iron');
  box(x,.53,mid,.19,.29,len,'steel');
  box(x,.82,mid,.2,.06,len,'yellow');
  const n=Math.ceil(len/3.8);
  for(let i=0;i<=n;i++) {
    const z=a+.11+(len-.22)*i/n;
    box(x,.26,z,.125,.27,.15,'iron');
    for(const side of [-1,1]) box(x+side*.099,.57,z,.012,.21,.135,'yellow',false);
  }
  for(const z of [a+.12,b-.12]) box(x,.27,z,.22,.26,.21,'hazard');
}
for(const [x,z] of endShutters) {
  // Backed by the solid end wall. No switches or travel at this end.
  box(x,0,z,7.6,4,.22,null);
  for(const k of [-1,1]) box(x+k*3.76,0,z,.35,4,.63,'hazard');
  box(x,4,z,7.88,.36,.65,'iron');
  box(x,4.12,z-.34,5.5,.084,.028,'lamp',false);
}

// The original GLB has a continuous end wall. Rebuild it around the
// four openings, trim the overshooting 400 m placeholder decks at each end.
serviceWall(219.5,28.76,1);
box(0,pit,219.5,100,-pit,1);
for(const s of [-1,1]) {
  box(37.7*s,0,219.5,24.6,28.76,1);
  box(16.8*s,-.508,344,8,.508,248,'deck');
  box(24*s,1.492,344,2,.508,248,'deck');
  for(let z=224;z<467;z+=10) {
    box(16.8*s,.007,z,.14,.007,4,'white',false);
    for(const k of [-1,1]) box(16.8*s+3.87*k,.01,z,.1,.008,9.94,'yellow',false);
  }
  for(const edge of [12.93,20.67])
    spans(220.1,467.29,(a,b)=>crashBarrier(s*edge,a,b));
  rail(s*24.94,220.06,s*24.94,467.7,2);
  spans(220.06,467.7,(a,b)=>rail(s*23.06,a,s*23.06,b,2));
  // The maintenance decks just above the runners are part of the GLB.
  rail(s*12.94,220.12,s*12.94,467.88,lowerDeck);
  spans(220.12,467.88,(a,b)=>rail(s*5.06,a,s*5.06,b,lowerDeck));
  // Keep the far end portals sealed.
  box(24*s,2,467.87,2,3,.25,'iron');
  for(const z of crossings) {
    flights.push({x:20.8*s,z,dir:s,base:0,height:2,length:2.2,width:1.94,across:true});
    for(let i=0;i<11;i++) {
      const cx=(20.8+(i+.5)*.2)*s;
      const h=(i+1)*2/11;
      box(cx,h-.14,z,.2,.14,1.94,'deck',false);
      for(const edge of [z-.97,z+.97]) {
        if(i%5===0) box(cx,h,edge,.065,1.02,.065,'iron');
        box(cx,h-.17,edge,.2,1.24,.076,null);
      }
    }
  }
}
for(const z of crossings) {
  box(0,-.508,z,25.6,.508,2,'deck');
  for(const edge of [z-.95,z+.95]) {
    rail(-12.8,edge,12.8,edge,0);
    rail(-5,edge,5,edge,lowerDeck);
  }
}

// Cast-in recessed gate posts. Each post holds a switch on both faces.
for(const g of gates) {
  const {post:x,half}=g;
  box(x,0,g.z,.53,4,2*half,'iron');
  box(g.x+g.sign*3.735,0,g.z,.17,4,2*half-.016,'iron');
  for(const k of [-1,1]) {
    box(x,1.9,g.z+k*(half+.012),.49,1.98,.02,'hazard',false);
    if(g.z===88.25 && k<0) continue; // original warehouse lights
    box(g.x,4.13,g.z+k*(half+.014),5.5,.07,.022,'lamp',false);
  }
  // The warehouse model already includes the front section of this lintel.
  if(g.z===88.25) box(g.x,4,88.556,7.6,.33,.288,'iron');
  else box(g.x,4,g.z,7.6,.33,2*half,'iron');
}
for(const s of [-1,1]) {
  box(16.62*s,-.32,123.875,8,.32,.25,'floor');
  box(16.8*s,-.32,174.125,8,.32,.25,'floor');
}
// The imported mesh supplies the side walls and casting floor. Close the far end here.
box(0,pit-1,344,100,1,250,null);
box(0,28.765,344,100,1,250,null);
box(0,pit,468.5,100,89,1,'foundryWall');
for(const s of [-1,1]) box(s*49.5,pit,344,1,89,250,null);
for(const g of gates) solids.push(g.bounds);

// Reuse the first SG-1 leaf, lever and glazing ranges. Keep all transparent
// draws after the opaque batches and leave the original airlock IDs intact.
export function addQuartersDoors(map) {
  const template=map.batches.filter(([id])=>id===1 || id===2);
  for(const side of [-1,1]) for(const z of quartersOpenings) {
    const offset=map.doors.length*2;
    map.doors.push({x:side*1.25,y:datum,z,a:-side*Math.PI/2,lock:false});
    for(const [id,glass,start,count] of template)
      map.batches.push([offset+id,glass,start,count]);
  }
  map.batches.sort((a,b)=>Number(a[1])-Number(b[1]));
}
