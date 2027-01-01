// +X points to the valley, +Z toward the south end of the truck passage.
// Looking down +Z from the station, the left foundry road is on +X.
export const truckStart = { x: 16.8, z: 457 };
export const spawn = () => ({
  player: { x: truckStart.x+2.75, z: truckStart.z-.25, vx: 0, vz: 0 },
  stationTime: 0,
  stationGoal: 0,
  altitude: rampHeight(88),
  yaw: -1.18,
  pitch: -.14,
});

// The rig's local +Z axis faces the threshold of the vestibule.
export const station = { x: 7.25, z: 31.1, y: 0.002, radius: 1.3, heights: [0.05016, 0.03, 0.04041] };
station.yaw = Math.atan2(7.1 - station.x, 26.7 - station.z);
export const vestibuleEnd = 32.55;
export function plinthHeight(x, z) {
  const d = Math.hypot(x - station.x, z - station.z);
  if (d > station.radius) return 0;
  return station.y + station.heights[d <= 0.775 ? 0 : d < 1.2 ? 1 : 2];
}

export function zoneAt(x, z) {
  if (z >= -10.7 && !hasFloorPlan(x, z)) return 'Марсианская долина';
  if (z < -10.7) return Math.abs(x) <= 5.9 ? 'Мост' : 'Секция обслуживания';
  if (z < 0 && !inTube(x)) return 'Проезд';
  if (z < -5.4) return 'Секция обслуживания';
  if (inChamber(x, z)) return 'Шлюз';
  if (z >= 219) return 'Литейный цех';
  if (z > 174) return Math.abs(x)>22 ? 'Технический коридор' : 'Проезд';
  if (z >= 124) return 'Ремонтный цех';
  if (z > 88) return Math.abs(x)>12.6 ? 'Проезд' : z<96.5 ? 'Диспетчерская' : 'Бытовка';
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

export const metalFloor = (x, z) =>
  z>=219 || (z>174 && Math.abs(x)>22) || inBay(x, z) || (z < -10.7 && x < -5.9) || plinthHeight(x, z) > 0;
export const inBay = (x, z) => x < -5.5 && z >= 11.05 && z < 20.45;
export function roofHeight(x, z) {
  if (z < -10.7 || !hasFloorPlan(x, z)) return Infinity;
  if (z>88) return Infinity; // multiple storeys use plantRoof
  if (z >= 58) return rampHeight(z) + 6.25 + 3.75 * Math.sqrt(Math.max(0, 1 - (x / 25) ** 2));
  if (z > 26.9 && x < 5.65) return 6 + rampHeight(z);
  if (Math.abs(x) < 5.5) return 6;
  return inBay(x, z) ? 5 : 3.5;
}

export const rampGrade = -Math.tan((4 * Math.PI) / 180);
export const rampHeight = (z) => (z <= 30.5 ? 0 : Math.min(z - 30.5, 26) * rampGrade);
const inTube = (x) => x >= -12.4375 && x <= -9.9375;
export const inChamber = (x, z) => inTube(x) && z <= -0.2 && z >= -5.4;

// Footprints include door thresholds. The two projecting portals have
// separate slabs, with open space between them and on both flanks.
export function hasFloorPlan(x, z) {
  if (z < -10.7 || z > 469) return false;
  if (z >= 219) return Math.abs(x)<=50;
  if (z > 174) return Math.abs(x)<=25.4;
  if (z >= 123.75) return x>=-25.4 && x<=85.28;
  if (z > 88) return Math.abs(x)<=21;
  if (z < 0) return inTube(x) || Math.abs(x) <= 6.08;
  if (z < 26.9) {
    if (x < -5.85 && z < 11.25) {
      return inTube(x) || (x >= -9.9375 && z >= 1.25 && z <= 2.75);
    }
    const west = z <= 20.25 ? -16.85 : z <= 26.525 ? -14.85 : -5.5;
    const east = z <= 6 ? 11.85 : z >= 7 && z <= 10 ? 11.8 : 8.35;
    // Include boundary vertices stored as Float32 in the mesh.
    return x >= Math.fround(west) && x <= Math.fround(east);
  }
  if (z < 56.5) return x >= -5 && x <= Math.fround(z <= vestibuleEnd ? 8.65 : 5.45);
  if (z < 58) return Math.abs(x) <= 6.5;
  return Math.abs(x) <= Math.min(25, 22.5 + Math.min(z - 58, 88 - z));
}

// Road, two halves of the maintenance deck and the crosswalk are separate
// surfaces. A foot already below the edge cannot snap back onto the deck.
export function groundHeight(x, z, deck, feet = 0) {
  if (z < -10.7) {
    // Allow for Float32 rounding where the crosswalk meets the road.
    const eps = 0.00001;
    const onDeck = deck.some(([a, b, c, d]) =>
      x >= a - eps && x <= c + eps && z >= b - eps && z <= d + eps);

    return onDeck && feet >= -0.12 ? 0 : -Infinity;
  }
  if (z>88 || !hasFloorPlan(x, z)) return -Infinity;
  const floor = z <= vestibuleEnd && x >= 5.45 ? plinthHeight(x, z) : rampHeight(z);
  return feet >= floor - 0.12 ? floor : -Infinity;
}
