// Calibrate the exponential at two exact endpoints. Keep fractional HP
// so short falls above the safe height still count.
export function fallDamage(metres) {
  if(metres<=6) return 0;
  if(metres>=25) return 100;
  return Math.expm1(Math.log(101)*(metres-6)/19);
}
export function land(state, floor) {
  const damage=fallDamage((state.apex ?? floor)-floor);
  state.apex=null;
  if(damage) {
    const v=state.vitals;
    v.health=Math.max(0,v.health-damage);
    v.flash=Math.max(v.flash,.24);
  }
  return damage;
}
