// +X points to the valley, +Z toward the south end of the truck passage.
export const spawn = () => ({
  player: { x: 7.08, z: 24.75, vx: 0, vz: 0 },
  yaw: 0.09,
  pitch: -0.042,
});

export function zoneAt(x, z) {
  if (x >= 5.68) {
    if (z < 6) return 'Кухня и зона отдыха';
    if (x > 8.55 && z >= 7 && z <= 10) return 'Щиток';
    return 'Коридор КД-МО';
  }
  if (x > -5.68) return 'Проезд';
  if (z < 11.05) return 'Коридор КО-МО';
  if (z >= 20.45) return 'Склад запчастей';
  return z < 15.75 ? 'Бокс 01' : 'Бокс 02';
}

export const inBay = (x, z) => x < -5.5 && z >= 11.05 && z < 20.45;
export function roofHeight(x, z) {
  if (Math.abs(x) < 5.5) return 6;
  return inBay(x, z) ? 5 : 3.5;
}
