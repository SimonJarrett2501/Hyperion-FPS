// Both Black Box cues run for 1.2 real seconds. Integrate the speed curve
// between frames so a reversal retraces it even on a slow renderer.
export const transitionSeconds = 1.2;
const tail = Math.exp(-3);
function speedAt(p) {
  return (Math.exp(-3 * p) - tail) / (1 - tail);
}
function integral(p) {
  return (-Math.expm1(-3 * p) / 3 - tail * p) / (1 - tail);
}
export function stasis(phase, paused, elapsed) {
  const next = Math.min(1, Math.max(0, phase + (paused ? elapsed : -elapsed) / transitionSeconds));
  const travel = Math.abs(next - phase) * transitionSeconds;
  const seconds = Math.abs(integral(next) - integral(phase)) * transitionSeconds
    + (paused ? 0 : Math.max(0, elapsed - travel));
  return { phase: next, speed: speedAt(next), seconds };
}
