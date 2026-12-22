// Tidepool Turbo GP — game state and race logic.
// Phases: title -> countdown -> racing -> finished. The player drives with
// keyboard/mouse/touch, drifts for boost, picks up item crates, bumps with
// rivals, and races seven AI karts over three laps of the Mangrove Coast.
// Deterministic ?shot= scenes stage the screenshots from the same code.

import { buildCircuit, segmentAt, minimapOutline, TOTAL_LAPS, SEG_LEN } from './track.js';
import { makeGrid, driveRival, playerPosition } from './racers.js';
import { rollItem, useItem, updateProjectiles, updateHazards } from './items.js';
import { makeInput, steerAxis, throttleAxis } from './input.js';
import { KartAudio } from './audio.js';
import { drawScene, formatTime } from './render.js';

const W = 1280, H = 720;
const MAX_SPEED = 52;          // m/s, about 187 km/h on the dial
const BOOST_SPEED = 66;
const OFFROAD_SPEED = 24;

const canvas = document.getElementById('game');
canvas.width = W;
canvas.height = H;
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const audio = new KartAudio();

function freshState() {
  const circuit = buildCircuit();
  return {
    circuit,
    outline: minimapOutline(circuit),
    racers: makeGrid(),
    hazards: [], projectiles: [], particles: [],
    takenCrates: new Set(),
    phase: 'title', paused: false,
    time: 0, raceTime: 0, countdown: 3.6, lastBeep: 4,
    lap: 1, position: 8, zone: 'Gantry Straight',
    lapStart: 0, bestLap: 0, lastLapDist: 0,
    steerVisual: 0, drifting: false, driftDir: 0, driftCharge: 0,
    message: '', messageUntil: 0, finalLapShown: false,
    flash: 0, rivalItemTimer: 6, finishOrder: 0,
  };
}

let state = freshState();

function say(message, seconds = 2.6) {
  state.message = message;
  state.messageUntil = state.time + seconds;
  statusEl.textContent = message;
}

function startRace() {
  const keepTime = state.time;
  state = freshState();
  state.time = keepTime;
  state.phase = 'countdown';
  say('On the grid — Mangrove Coast, 3 laps!', 3);
}

const input = makeInput(canvas, {
  onAnyInput: () => audio.ensure(),
  onConfirm: () => {
    if (state.phase === 'title') startRace();
    else if (state.phase === 'finished') startRace();
  },
  onItem: () => {
    if (state.phase !== 'racing' || state.paused) return;
    const player = state.racers[0];
    if (!player.item) return;
    const kind = player.item;
    const msg = useItem(state, player);
    if (kind === 'surge') audio.boost();
    else if (kind === 'conch') audio.launch();
    else audio.pickup();
    if (msg) say(msg);
  },
  onPause: () => { if (state.phase === 'racing') state.paused = !state.paused; },
  onMute: () => { audio.muted = !audio.muted; say(audio.muted ? 'Sound off' : 'Sound on', 1.2); },
  onRestart: () => startRace(),
});

function spawnParticles(x, y, count, color, spread = 90, up = -60) {
  for (let i = 0; i < count; i++) {
    state.particles.push({
      x: x + (Math.random() - 0.5) * 60, y,
      vx: (Math.random() - 0.5) * spread, vy: up * Math.random(),
      size: 3 + Math.random() * 7, life: 0.7 + Math.random() * 0.5, color,
    });
  }
}

function updatePlayer(dt) {
  const player = state.racers[0];
  const seg = segmentAt(state.circuit, player.dist);
  state.zone = seg.zone;
  const steer = steerAxis(input);
  const throttle = throttleAxis(input);
  state.steerVisual += (steer - state.steerVisual) * Math.min(1, dt * 9);

  if (player.spin > 0) {
    player.spin -= dt;
    player.speed = Math.max(0, player.speed - 30 * dt);
    state.drifting = false;
    state.driftCharge = 0;
  } else {
    const offroad = Math.abs(player.x) > 1;
    const cap = player.boost > 0 ? BOOST_SPEED : offroad ? OFFROAD_SPEED : MAX_SPEED;
    if (throttle > 0) player.speed += (player.boost > 0 ? 22 : 15) * throttle * dt * (1 - player.speed / (cap * 1.35));
    else if (throttle < 0) player.speed += 34 * throttle * dt;
    else player.speed -= 4.5 * dt;
    if (player.speed > cap) player.speed = Math.max(cap, player.speed - 16 * dt);
    player.speed = Math.max(0, player.speed);
    player.boost = Math.max(0, player.boost - dt);
    player.shield = Math.max(0, player.shield - dt);

    // Steering bites harder with speed; corners push the kart outward.
    const grip = 0.55 + Math.min(1, player.speed / MAX_SPEED) * 1.5;
    const wantDrift = input.drift && Math.abs(steer) > 0.25 && player.speed > 24;
    if (wantDrift && !state.drifting) { state.drifting = true; state.driftDir = Math.sign(steer); }
    if (state.drifting) {
      if (!input.drift || player.speed < 16) {
        // Release: a charged drift pays out as boost.
        if (state.driftCharge > 0.35) {
          player.boost = Math.max(player.boost, 0.8 + state.driftCharge * 1.7);
          audio.boost();
          say(state.driftCharge > 0.8 ? '🌀 MAX DRIFT BOOST!' : '🌀 Drift boost!', 1.4);
          spawnParticles(W / 2, H - 70, 22, '#3ee6c4');
        }
        state.drifting = false;
        state.driftCharge = 0;
      } else {
        state.driftCharge = Math.min(1, state.driftCharge + dt * 0.55);
        player.x += state.driftDir * grip * 1.25 * dt;
        player.speed = Math.max(20, player.speed - 2.2 * dt);
        if (Math.random() < 0.75) spawnParticles(W / 2 - state.driftDir * 95, H - 66, 2, 'rgba(240,248,255,0.9)', 40, -26);
      }
    } else {
      player.x += steer * grip * dt;
    }
    player.x -= seg.curve * (player.speed / MAX_SPEED) * 0.30 * dt;
    player.x = Math.max(-1.75, Math.min(1.75, player.x));
    if (offroad && player.speed > 18 && Math.random() < 0.5) {
      spawnParticles(W / 2 + (Math.random() - 0.5) * 150, H - 60, 2, '#e9c87e', 70, -40);
    }
  }
  const prevDist = player.dist;
  player.dist += player.speed * dt;

  // Boost pads.
  if (seg.boostPad && player.speed > 10 && player.boost < 0.9) {
    player.boost = 1.15;
    audio.boost();
    say('⚡ Tideflat boost pad!', 1.2);
  }
  // Item crates: crossing a crate row in a lane collects it.
  if (!player.item && seg.crateLanes) {
    const lapIndex = Math.floor(player.dist / state.circuit.length);
    for (const lane of seg.crateLanes) {
      const key = `${lapIndex}:${seg.index}:${lane}`;
      if (Math.abs(player.x - lane) < 0.24 && !state.takenCrates.has(key)) {
        state.takenCrates.add(key);
        player.item = rollItem(state.position);
        audio.pickup();
        say(`★ Item crate: press E for your prize!`, 2);
        spawnParticles(W / 2, H - 190, 16, '#3ee6c4');
        break;
      }
    }
  }
  // Lap line.
  const lapLine = state.lap * state.circuit.length;
  if (prevDist < lapLine && player.dist >= lapLine) {
    const lapTime = state.raceTime - state.lapStart;
    player.lapTimes.push(lapTime);
    if (!state.bestLap || lapTime < state.bestLap) state.bestLap = lapTime;
    state.lapStart = state.raceTime;
    if (state.lap >= TOTAL_LAPS) finishPlayer();
    else {
      state.lap++;
      audio.lap();
      state.flash = 0.7;
      say(state.lap === TOTAL_LAPS ? `🏁 FINAL LAP! Last lap ${formatTime(lapTime)}` : `Lap ${state.lap} — last lap ${formatTime(lapTime)}`, 3);
      if (state.lap === TOTAL_LAPS) setTimeout(() => { state.finalLapShown = true; }, 2600);
    }
  }
}

function finishPlayer() {
  const player = state.racers[0];
  player.finished = state.raceTime;
  state.phase = 'finished';
  audio.fanfare();
  for (const color of ['#ffd166', '#ef476f', '#3ee6c4', '#4cc9f0']) {
    spawnParticles(W / 2 + (Math.random() - 0.5) * 500, 240, 34, color, 260, 30);
  }
}

function updateRivals(dt) {
  const player = state.racers[0];
  for (const rival of state.racers.slice(1)) {
    if (rival.finished) { rival.dist += rival.speed * dt; continue; }
    const aheadSeg = segmentAt(state.circuit, rival.dist + 55);
    driveRival(rival, dt, {
      curveAhead: aheadSeg.curve, playerDist: player.dist,
      hazards: state.hazards, racers: state.racers, time: state.time,
    });
    if (rival.dist >= TOTAL_LAPS * state.circuit.length && !rival.finished) {
      rival.finished = state.raceTime;
    }
    // Kart-to-kart bumps with the player.
    const gap = rival.dist - player.dist;
    if (Math.abs(gap) < 4.4 && Math.abs(rival.x - player.x) < 0.40 && player.spin <= 0) {
      const push = player.x <= rival.x ? -1 : 1;
      player.x += push * 0.55 * dt * 4;
      rival.x -= push * 0.4 * dt * 4;
      if (player.speed > rival.speed + 6) {
        player.speed = rival.speed + 3;
        audio.bump();
        say(`💥 Bump with ${rival.name}!`, 1.3);
        spawnParticles(W / 2, H - 150, 10, '#ffd166');
      }
    }
  }
  // Rivals occasionally use items of their own, so comebacks cut both ways.
  state.rivalItemTimer -= dt;
  if (state.rivalItemTimer <= 0) {
    state.rivalItemTimer = 5 + Math.random() * 6;
    const candidates = state.racers.slice(1).filter(r => !r.finished && r.spin <= 0);
    const actor = candidates[Math.floor(Math.random() * candidates.length)];
    if (actor) {
      actor.item = rollItem(1 + state.racers.filter(r => r.dist > actor.dist).length);
      const msg = useItem(state, actor);
      if (msg && Math.abs(actor.dist - player.dist) < 260) say(msg, 2.2);
    }
  }
}

function update(dt) {
  state.time += dt;
  state.flash = Math.max(0, state.flash - dt * 1.6);
  for (const p of state.particles) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 130 * dt; p.life -= dt * 0.9;
  }
  state.particles = state.particles.filter(p => p.life > 0);
  if (state.paused) return;

  if (state.phase === 'countdown') {
    state.countdown -= dt;
    const n = Math.ceil(state.countdown);
    if (n !== state.lastBeep && n >= 1) { state.lastBeep = n; audio.beep(false); }
    if (state.countdown <= 0) {
      state.phase = 'racing';
      audio.beep(true);
      say('GO! 🏁', 1.4);
      // A held throttle at GO earns a small launch boost.
      if (throttleAxis(input) > 0) state.racers[0].boost = 0.9;
    }
    audio.setEngine(0.12, true);
    return;
  }
  if (state.phase !== 'racing') { audio.setEngine(0, false); return; }

  state.raceTime += dt;
  updatePlayer(dt);
  updateRivals(dt);
  for (const msg of updateProjectiles(state, dt)) { say(msg, 2.4); if (msg.includes('YOU')) audio.spinOut(); }
  for (const msg of updateHazards(state, dt)) { say(msg, 2.4); if (msg.includes('YOU')) audio.spinOut(); }
  state.position = playerPosition(state.racers);
  audio.setEngine(state.racers[0].speed / BOOST_SPEED, true);
  audio.musicTick(true);
}

// ------------------------------------------------------- screenshot staging
// ?shot=grid|race|item|finish freezes a representative moment, rendered by
// exactly the same code path as play. Used for the entry's screenshots.
function stageShot(kind) {
  state = freshState();
  state.time = 42;
  const player = state.racers[0];
  const L = state.circuit.length;
  if (kind === 'grid') {
    state.phase = 'countdown';
    state.countdown = 2.4;
    state.position = 8;
    say('On the grid — Mangrove Coast, 3 laps!', 99);
  } else if (kind === 'race') {
    state.phase = 'racing';
    player.dist = L + 1010;                // lap 2, Tideflat Dash boost pads
    player.x = -0.18; player.speed = 57; player.boost = 1.8;
    player.item = 'conch';
    state.lap = 2; state.raceTime = 74.3; state.bestLap = 41.8; state.position = 3;
    state.zone = 'Tideflat Dash';
    const offsets = [46, 24, -16, -38, -64, -95, -130];
    state.racers.slice(1).forEach((r, i) => {
      r.dist = player.dist + offsets[i];
      r.x = [-0.42, 0.30, 0.55, -0.62, 0.12, -0.30, 0.66][i];
      r.speed = 50;
    });
    state.racers[2].shield = 5;
    state.projectiles.push({ dist: player.dist + 34, x: 0.05, target: state.racers[2], speed: 78 });
    say('🐚 Homing Conch away — Marina is in your sights!', 99);
    state.driftCharge = 0.82;
  } else if (kind === 'item') {
    state.phase = 'racing';
    const crateSeg = state.circuit.segments.find(s => s.crateLanes && s.index === 12);
    player.dist = L + crateSeg.index * SEG_LEN - 27;
    player.x = 0.05; player.speed = 49;
    player.item = 'surge';
    state.lap = 2; state.raceTime = 47.9; state.bestLap = 43.2; state.position = 5;
    state.zone = segmentAt(state.circuit, player.dist).zone;
    state.drifting = true; state.driftDir = 1; state.driftCharge = 0.64; state.steerVisual = 0.8;
    const offsets = [64, 42, 24, 9, -22, -54, -88];
    state.racers.slice(1).forEach((r, i) => {
      r.dist = player.dist + offsets[i];
      r.x = [0.58, -0.60, 0.52, -0.56, 0.62, -0.66, 0.24][i];
      r.speed = 48;
    });
    state.hazards.push({ dist: player.dist + 66, x: -0.36, born: 0, owner: 'Pippa', age: 1 });
    say('★ Item crates ahead — drift charged, Sambal Surge ready!', 99);
  } else if (kind === 'finish') {
    state.phase = 'racing';
    player.dist = TOTAL_LAPS * L - 46;
    player.x = 0.10; player.speed = 61; player.boost = 2.2; player.item = 'kite';
    state.lap = TOTAL_LAPS; state.raceTime = 128.4; state.bestLap = 41.8; state.position = 1;
    state.zone = 'Gantry Straight';
    const offsets = [-13, -30, -52, -80, -112, -150, -190];
    state.racers.slice(1).forEach((r, i) => {
      r.dist = player.dist + offsets[i];
      r.x = [-0.45, 0.52, -0.15, 0.68, -0.70, 0.30, -0.38][i];
      r.speed = 52;
    });
    for (let i = 0; i < 46; i++) {
      state.particles.push({
        x: 180 + (i * 173) % 920, y: 120 + (i * 97) % 260,
        vx: 0, vy: 0, size: 4 + (i % 4) * 2, life: 0.95,
        color: ['#ffd166', '#ef476f', '#3ee6c4', '#4cc9f0'][i % 4],
      });
    }
    say('🏁 FINAL LAP — the gantry is yours to cross first!', 99);
  }
  drawScene(ctx, W, H, state);
}

const shot = new URLSearchParams(location.search).get('shot');
if (shot) {
  stageShot(shot);
} else {
  let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);
    drawScene(ctx, W, H, state);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
