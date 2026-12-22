// The eight racers of the Tidepool Turbo GP: the player plus seven rivals,
// each with a name, kart colours, a driving temperament, and a grid slot.

export const RACER_DEFS = [
  { name: 'YOU',      body: '#ffcf3f', trim: '#e4572e', helmet: '#173f5f', skill: 1.00, player: true },
  { name: 'Marina',   body: '#2ec4b6', trim: '#0b5563', helmet: '#f4f1de', skill: 0.985 },
  { name: 'Baskoro',  body: '#ef476f', trim: '#7b1e3b', helmet: '#ffd166', skill: 0.972 },
  { name: 'Pippa',    body: '#7b61c9', trim: '#3d2c6e', helmet: '#ffcf3f', skill: 0.965 },
  { name: 'Old Salty',body: '#f4f1de', trim: '#2a9d8f', helmet: '#e4572e', skill: 0.958 },
  { name: 'Kiko',     body: '#06d6a0', trim: '#05664c', helmet: '#ef476f', skill: 0.950 },
  { name: 'Tania',    body: '#ff8fa3', trim: '#9d2c4a', helmet: '#173f5f', skill: 0.942 },
  { name: 'Bram',     body: '#4cc9f0', trim: '#1d4e89', helmet: '#f4f1de', skill: 0.934 },
];

export function makeGrid() {
  // Two columns on the gantry straight; the player starts last and hunts.
  return RACER_DEFS.map((def, i) => {
    const slot = def.player ? 7 : i - 1;   // the player starts last, hunting
    const row = Math.floor(slot / 2), col = slot % 2;
    return {
      ...def,
      dist: 52 - row * 15,
      x: col === 0 ? -0.38 : 0.38,
      speed: 0,
      laneBias: (i % 3 - 1) * 0.3,
      wobble: i * 1.7,
      spin: 0, shield: 0, boost: 0, finished: 0,
      lapTimes: [],
    };
  });
}

export function standings(racers) {
  return [...racers].sort((a, b) => {
    if (a.finished && b.finished) return a.finished - b.finished;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.dist - a.dist;
  });
}

export function playerPosition(racers) {
  const me = racers[0];
  return 1 + racers.filter(r => r !== me && (r.finished ? !me.finished || r.finished < me.finished : r.dist > me.dist)).length;
}

// Rival driving: chase a target speed shaped by skill, the corner ahead,
// gentle rubber-banding toward the player, and avoiding hazards and karts.
export function driveRival(rival, dt, ctx) {
  const { curveAhead, playerDist, hazards, racers, time } = ctx;
  if (rival.spin > 0) {
    rival.spin -= dt;
    rival.speed = Math.max(0, rival.speed - 26 * dt);
    rival.dist += rival.speed * dt;
    return;
  }
  const cornerCap = 52 - Math.min(20, Math.abs(curveAhead) * 4.4);
  const gap = rival.dist - playerDist;
  const rubber = gap > 160 ? 0.94 : gap < -160 ? 1.045 : 1;
  const boostCap = rival.boost > 0 ? 66 : 52;
  const target = Math.min(boostCap, cornerCap * rival.skill * rubber + (rival.boost > 0 ? 12 : 0));
  rival.speed += Math.sign(target - rival.speed) * Math.min(Math.abs(target - rival.speed), 13 * dt);
  rival.boost = Math.max(0, rival.boost - dt);
  rival.shield = Math.max(0, rival.shield - dt);
  // Steering: drift toward a preferred lane, dodge hazards and neighbours.
  let wantX = rival.laneBias + Math.sin(time * 0.35 + rival.wobble) * 0.34 - curveAhead * 0.05;
  for (const h of hazards) {
    const ahead = h.dist - rival.dist;
    if (ahead > 0 && ahead < 26 && Math.abs(h.x - rival.x) < 0.4) wantX = h.x + (rival.x <= h.x ? -0.75 : 0.75);
  }
  for (const other of racers) {
    if (other === rival) continue;
    const ahead = other.dist - rival.dist;
    if (ahead > 0 && ahead < 9 && Math.abs(other.x - rival.x) < 0.42) wantX = other.x + (rival.x <= other.x ? -0.7 : 0.7);
  }
  wantX = Math.max(-0.82, Math.min(0.82, wantX));
  rival.x += Math.sign(wantX - rival.x) * Math.min(Math.abs(wantX - rival.x), 1.15 * dt);
  rival.dist += rival.speed * dt;
}
