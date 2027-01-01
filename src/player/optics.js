import { step, cross, dot, diff, mixv, norm, trans, vadd } from '../core/math.js';

// Sample from input timestamps. The simulation's catch-up cap must not stretch the lens travel.
export const travelMs = 1200;
export function resetZoom(s) {
  s.zoomHeld = false;
  s.zoomFrom = s.zoomStart = 0;
  s.magnification = 1;
}
function travel(s, now) {
  const elapsed = Math.max(0, now - s.zoomStart) / travelMs;
  return Math.min(1, Math.max(0, s.zoomFrom + (s.zoomHeld ? elapsed : -elapsed)));
}
export function setZoom(s, down, now) {
  if (s.open || s.zoomHeld === down) return false;
  s.zoomFrom = s.third ? 0 : travel(s, now);
  s.zoomStart = now;
  s.zoomHeld = down;
  return true;
}
export function sampleZoom(s, now) {
  const f = s.open || s.third ? 0 : travel(s, now);
  return 1 + 3 * f * f * (3 - 2 * f);
}
export function lensFov(degrees, magnification) {
  // Scale the focal length so the image scale is exact, including when aiming.
  return Math.atan(Math.tan(degrees * Math.PI / 360) / magnification) * 360 / Math.PI;
}

export function aimBlend(game) {
  return game.mode === 'Aim'
    ? step(0, 0.55, game.clock)
    : game.mode === 'Lower'
      ? 1 - step(0, 0.55, game.clock)
      : +(game.mode === 'Single' || game.mode === 'Aimed');
}

// Keep the projected lock radius, moving eye and rendered lens in sync.
export function sightView(game,live,eyeHeight,motion,ad = aimBlend(game)) {
  const fovShift =
    game.air.vision * (4.69 * Math.sin(1.95 * live.life) + 2.08 * Math.sin(2.72 * live.life));
  const eyeY = eyeHeight - 0.318 * live.crouch + game.altitude,
    groundMove = live.move * (1 - live.air),
    bob =
      -0.045 * live.compression +
      groundMove *
        (0.016 + 0.015 * live.run) *
        (1 - ad * 0.86) *
        Math.sin(live.phase * 4 * Math.PI);
  const eye = [game.player.x, eyeY + bob - (motion?.drop || 0), game.player.z];
  const pitchOffset = game.kick*.016 + (motion?.pitch || 0);
  const fov = lensFov((game.third ? 66 : 68 - 21*ad) + fovShift,game.magnification);
  return {eye, pitchOffset, fov, eyeY, bob, groundMove, fovShift};
}

// Rendering and launch use the same first-person weapon camera, including
// the raised crouch stance, optic offset and the moving socket.
export function weaponView(game,live,av,view,motion,ad,roll=0,lean=0,tools=null) {
  const {groundMove,bob,fovShift}=view, crouch=live.crouch, down=motion?.weight || 0;
  let hstep =
    crouch *
    ({
      Hip: 1,
      Auto: 1,
      Draw: step(1.42, 1.8, game.clock),
      Stow: 1 - step(0, 0.38, game.clock),
      Aim: 1 - step(0, 0.51, game.clock),
      Lower: step(0.04, 0.55, game.clock),
      Reload: 1 - step(0, 0.33, game.clock) + step(2.86, 3.2, game.clock),
    }[game.mode] || 0);
  const sway = 0.012 * groundMove * Math.sin(live.phase * 2 * Math.PI);
  const optical = av.world[game.model.ix.Optic],
    sight = trans(optical, [-0.00014, 0.12081, 0]),
    front = norm(trans(optical, [0, 0, 1], 0));
  const track =
    game.mode === 'Aim'
      ? step(0.16, 0.54, game.clock)
      : game.mode === 'Lower'
        ? 1 - step(0, 0.39, game.clock)
        : ad;
  let socket = mixv(
    [-0.082 + sway, 1.56 - 0.302 * crouch + 0.288 * hstep + bob, -0.071 - 0.097 * crouch],
    vadd(sight, front, -0.327),
    track,
  );
  let aimdir = norm(mixv([0.028, -0.056, 1], front, track));
  // Move past the chest plate before looking down, keeping the right
  // axis continuous as the view crosses straight down toward the port.
  const dip = 2.36 * lean;
  if (lean) {
    const port = tools.valve;
    const close = vadd(port,[.13,.335,.34]);
    socket = mixv(socket,close,lean);
    socket[2] += (close[2] - socket[2])*step(0,.58,lean);
    aimdir = norm([.028*(1-lean),-Math.sin(dip)-.056*(1-lean),Math.cos(dip)]);
  }
  let viewDip = dip;
  if (motion && !lean) {
    // Keep the rifle and boots in the same frame as the moving helmet.
    if (down) socket = mixv(socket,trans(av.world[game.model.ix.Head],[0,.095,.17]),down);
    viewDip = -motion.pitch;
    const lookWeight = motion.dip == null ? down : Math.max(motion.dip,motion.catchStep);
    aimdir = norm(mixv(aimdir,[0,-Math.sin(viewDip),Math.cos(viewDip)],lookWeight));
  }
  if (motion?.wall && down && game.mode !== 'Carry')
    socket = vadd(socket, aimdir, .11*down);
  let wr = norm(cross(aimdir, [0, Math.cos(viewDip), Math.sin(viewDip)])),
    wu = cross(wr, aimdir);
  if (roll) wr = norm(vadd(wr,wu,roll));
  const fov=lensFov(66-21*ad+fovShift,game.magnification);
  return {socket,aimdir,wr,wu,hstep,fov};
}

// Convert the animated muzzle from the gun projection back to world metres.
// Only the transverse coordinates depend on the two lenses' different FOVs.
export function worldMuzzle(muzzle,gun,view,right,forward) {
  const delta=diff(muzzle,gun.socket);
  const scale=Math.tan(view.fov*Math.PI/360)/Math.tan(gun.fov*Math.PI/360);
  const at=vadd(view.eye,forward,dot(delta,gun.aimdir));
  const across=vadd(at,right,dot(delta,gun.wr)*scale);
  return vadd(across,cross(right,forward),dot(delta,gun.wu)*scale);
}
