// Local +X points toward the grille. Heights are measured from the bay floor.
export const roof = 2.67;
export const windshield = 1.68;
export const roofWidth = 1.02; // half-width
export const hoodFront = 3.81;
export const bumper = 0.87;
export const fender = 1.465;
export const hoodHeight = (u) => 1.665 + 0.15 * (3.7242 - u);
export const bayClearance = 4.71;

// Allow some boot overhang at an edge, less than the radius of the body.
export function support(u, w) {
  if (u < -4.14 || u > 4.19 || w > 1.6) return 0;
  if (u > hoodFront + 0.06) return bumper;
  if (u < windshield + 0.1 && w < roofWidth + 0.06) return roof;
  if (u < windshield || w > 1.06) return fender;
  return Math.max(fender, hoodHeight(u) - Math.max(0, w - 0.6) * 0.534);
}
