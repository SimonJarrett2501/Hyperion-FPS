// +X points to the valley, +Z toward the south end of the truck passage.
export const spawn = () => ({
  player: { x: 7.08, z: 24.75, vx: 0, vz: 0 },
  yaw: 0.09,
  pitch: -0.042,
});

export function zoneAt(x, z) {
  if (z < -10.7) return Math.abs(x) <= 5.9 ? 'Мост' : 'Секция обслуживания';
  if (z < -5.4) return 'Секция обслуживания';
  if (inChamber(z)) return 'Шлюз';
  if (z >= 58) return 'Склад контейнеров';
  if (z > 26.7 && x < 5.65) return 'Подъём к проезду';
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
  if (z < -10.7) return Infinity;
  if (z >= 58) return rampHeight(z) + 6.25 + 3.75 * Math.sqrt(Math.max(0, 1 - (x / 25) ** 2));
  if (z > 26.9 && x < 5.65) return 6 + rampHeight(z);
  if (Math.abs(x) < 5.5) return 6;
  return inBay(x, z) ? 5 : 3.5;
}

export const rampGrade = -Math.tan((4 * Math.PI) / 180);
export const rampHeight = (z) => (z <= 30.5 ? 0 : Math.min(z - 30.5, 26) * rampGrade);
export const inChamber = (z) => z <= -0.2 && z >= -5.4;

// Road, two halves of the maintenance deck and the crosswalk are separate
// surfaces. A foot already below the edge cannot snap back onto the deck.
export function groundHeight(x, z, deck, feet = 0) {
  if (z < 26.5 && feet < -0.12) return -Infinity;
  if (z >= -10.7) return z <= 30.55 && x >= 5.45 ? 0 : rampHeight(z);
  if (feet >= -0.12 && deck.some(([a, b, c, d]) => x >= a && x <= c && z >= b && z <= d)) return 0;
  return -Infinity;
}
