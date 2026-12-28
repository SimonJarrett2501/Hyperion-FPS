// A boot can hook the upper rim from a 1.99 m jump. Collision only:
// shots and camera probes still see the original square-edged hulls.
export const bodyRadius = 0.214;
const drop = 0.72;
const run = 0.42;

export function exposedTops(hulls) {
  // Stacks share a footprint. The seam under another crate isn't a ledge.
  return hulls.filter(({origin: [x,y,z]}) => !hulls.some(
    ({origin: [cx,cy,cz]}) => cx === x && cz === z && cy > y
  ));
}

export const lip = hull => hull.origin[1] + hull.bounds[4] - drop;

// Signed distance from the oriented rectangle, including rounded outer corners.
function gap(hull, x, z) {
  const [a, , b] = hull.axes;
  x -= hull.origin[0];
  z -= hull.origin[2];
  const u = Math.abs(x*a[0] + z*a[2]) - hull.bounds[3];
  const v = Math.abs(x*b[0] + z*b[2]) - hull.bounds[5];
  return u > 0 && v > 0 ? Math.hypot(u,v) : Math.max(u,v);
}

export function cargoSupport(tops, x, z, feet) {
  let floor = -Infinity;
  for (const hull of tops) {
    if (feet < lip(hull)) continue;
    const inset = bodyRadius - gap(hull, x, z);
    if (inset < .00001) continue;
    const top = hull.origin[1] + hull.bounds[4];
    // A planted boot stays level walking off the roof.
    const h = feet >= top ? top : lip(hull) + drop * Math.min(1, inset / run);
    floor = Math.max(floor, h);
  }
  return floor;
}

export function facingLip(tops, x, z, feet, dx, dz) {
  return tops.some(hull => {
    if (feet < lip(hull) || feet > lip(hull) + drop) return false;
    const d = gap(hull, x, z);
    return d > 0 && d <= bodyRadius + .055 && gap(hull, x + dx*.05, z + dz*.05) < d - .01;
  });
}
