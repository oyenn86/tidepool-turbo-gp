// Item crates and what comes out of them. Four original tidepool tools:
// a chilli surge, a homing conch, a kite shield, and a spiky durian drop.
// Trailing racers draw stronger items, so races stay alive to the line.

export const ITEMS = {
  surge:  { label: 'Sambal Surge', icon: '🌶', blurb: 'Fiery boost for 2.5s' },
  conch:  { label: 'Homing Conch', icon: '🐚', blurb: 'Spins the kart ahead' },
  kite:   { label: 'Kite Shield',  icon: '🪁', blurb: 'Blocks one hit, 8s' },
  durian: { label: 'Durian Drop',  icon: '🍈', blurb: 'Spiky trap behind you' },
};

export function rollItem(position, rng = Math.random) {
  const r = rng();
  if (position <= 2) return r < 0.34 ? 'kite' : r < 0.67 ? 'durian' : 'surge';
  if (position <= 5) return r < 0.3 ? 'surge' : r < 0.58 ? 'conch' : r < 0.8 ? 'kite' : 'durian';
  return r < 0.42 ? 'surge' : r < 0.78 ? 'conch' : 'kite';
}

export function useItem(state, racer) {
  const item = racer.item;
  if (!item) return null;
  racer.item = null;
  if (item === 'surge') {
    racer.boost = Math.max(racer.boost, 2.5);
    return `${racer.name} fires a Sambal Surge!`;
  }
  if (item === 'kite') {
    racer.shield = 8;
    return `${racer.name} raises a Kite Shield!`;
  }
  if (item === 'durian') {
    state.hazards.push({ dist: racer.dist - 7, x: racer.x, born: state.time, owner: racer.name });
    return `${racer.name} drops a spiky durian!`;
  }
  if (item === 'conch') {
    const ahead = state.racers
      .filter(r => r !== racer && !r.finished && r.dist > racer.dist)
      .sort((a, b) => a.dist - b.dist)[0];
    if (!ahead) { racer.boost = Math.max(racer.boost, 1.4); return `${racer.name}'s conch finds no target — boost instead!`; }
    state.projectiles.push({ dist: racer.dist + 4, x: racer.x, target: ahead, speed: 78, owner: racer.name });
    return `${racer.name} launches a Homing Conch at ${ahead.name}!`;
  }
  return null;
}

export function hitRacer(state, victim, sourceLabel) {
  if (victim.shield > 0) {
    victim.shield = 0;
    return `${victim.name}'s Kite Shield blocks the ${sourceLabel}!`;
  }
  if (victim.spin <= 0) {
    victim.spin = 1.35;
    victim.speed *= 0.32;
    return `${victim.name} spins out on the ${sourceLabel}!`;
  }
  return null;
}

export function updateProjectiles(state, dt) {
  const messages = [];
  for (const shell of state.projectiles) {
    shell.dist += shell.speed * dt;
    shell.x += Math.sign(shell.target.x - shell.x) * Math.min(Math.abs(shell.target.x - shell.x), 2.4 * dt);
    if (shell.dist >= shell.target.dist - 2) {
      shell.done = true;
      const msg = hitRacer(state, shell.target, 'Homing Conch');
      if (msg) messages.push(msg);
    }
    if (shell.dist - state.racers[0].dist > 420) shell.done = true;
  }
  state.projectiles = state.projectiles.filter(s => !s.done);
  return messages;
}

export function updateHazards(state, dt) {
  const messages = [];
  for (const hazard of state.hazards) {
    hazard.age = (hazard.age || 0) + dt;
    for (const racer of state.racers) {
      if (racer.spin > 0 || racer.finished) continue;
      if (Math.abs(racer.dist - hazard.dist) < 3.2 && Math.abs(racer.x - hazard.x) < 0.34) {
        hazard.done = true;
        const msg = hitRacer(state, racer, 'durian');
        if (msg) messages.push(msg);
        break;
      }
    }
    if (hazard.age > 26) hazard.done = true;
  }
  state.hazards = state.hazards.filter(h => !h.done);
  return messages;
}
