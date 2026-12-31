// Keep the six patrol AI slots separate from the sentries' local orders.
export const combatants = g => g.guards ? g.enemies.concat(g.guards) : g.enemies;
