// Canvas renderer: a pseudo-3D coastal road projected segment by segment,
// vector-drawn karts and roadside scenery, item crates, boost pads, the
// start gantry, and the full race HUD (lap counter, position, minimap,
// speedometer, held item, drift meter, messages, title and results).

import { SEG_LEN, TOTAL_LAPS, segmentAt, minimapPoint } from './track.js';
import { ITEMS } from './items.js';
import { standings } from './racers.js';

const DRAW_SEGMENTS = 66;
const CAM_DEPTH = 0.86;
const CAM_HEIGHT = 7.2;
const CAM_BACK = 17;
const ROAD_HALF_M = 11;

function poly(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
  ctx.closePath(); ctx.fill();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, alpha = 0.62) {
  ctx.fillStyle = `rgba(6,42,64,${alpha})`;
  roundRect(ctx, x, y, w, h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2; ctx.stroke();
}

function text(ctx, str, x, y, size, color = '#ffffff', align = 'left', weight = 800) {
  ctx.font = `${weight} ${size}px "Trebuchet MS", Verdana, sans-serif`;
  ctx.textAlign = align;
  ctx.lineWidth = Math.max(3, size / 9);
  ctx.strokeStyle = 'rgba(4,32,48,0.75)';
  ctx.strokeText(str, x, y);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

export function formatTime(seconds) {
  if (!isFinite(seconds)) return '--:--.-';
  const m = Math.floor(seconds / 60), s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

// ---------------------------------------------------------------- sky & sea
function drawBackdrop(ctx, W, H, state) {
  const sky = ctx.createLinearGradient(0, 0, 0, H * 0.52);
  sky.addColorStop(0, '#2a9dD8'.toLowerCase());
  sky.addColorStop(0.55, '#7fd4f2');
  sky.addColorStop(1, '#fdf0c0');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H * 0.54);
  // Sun with a warm halo.
  const sunX = W * 0.82, sunY = H * 0.15;
  const halo = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 150);
  halo.addColorStop(0, 'rgba(255,236,160,0.95)');
  halo.addColorStop(1, 'rgba(255,236,160,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(sunX - 160, sunY - 160, 320, 320);
  ctx.fillStyle = '#fff3b0';
  ctx.beginPath(); ctx.arc(sunX, sunY, 40, 0, Math.PI * 2); ctx.fill();
  // Drifting clouds (parallax with race distance).
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  for (let i = 0; i < 7; i++) {
    const cx = ((i * 263 - state.racers[0].dist * (2 + i % 3)) % (W + 320) + W + 320) % (W + 320) - 160;
    const cy = 42 + (i % 3) * 46;
    const s = 0.8 + (i % 4) * 0.22;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 58 * s, 20 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 38 * s, cy + 6, 44 * s, 16 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - 42 * s, cy + 8, 40 * s, 15 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Sea band and two hazy islands on the horizon.
  const sea = ctx.createLinearGradient(0, H * 0.40, 0, H * 0.54);
  sea.addColorStop(0, '#1b8fb8'); sea.addColorStop(1, '#37c2c9');
  ctx.fillStyle = sea;
  ctx.fillRect(0, H * 0.425, W, H * 0.115);
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 9; i++) {
    const wy = H * (0.44 + i * 0.011);
    const off = (state.time * 22 + i * 97) % 180;
    ctx.beginPath();
    for (let x = -180 + off; x < W; x += 180) { ctx.moveTo(x, wy); ctx.lineTo(x + 62, wy); }
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(46,120,110,0.75)';
  ctx.beginPath(); ctx.ellipse(W * 0.16, H * 0.43, 150, 22, 0, Math.PI, 0); ctx.fill();
  ctx.beginPath(); ctx.ellipse(W * 0.66, H * 0.432, 105, 16, 0, Math.PI, 0); ctx.fill();
  // Sandy foreground base under the road bands.
  ctx.fillStyle = '#f2d492';
  ctx.fillRect(0, H * 0.54, W, H * 0.46);
}

// ------------------------------------------------------------------- karts
export function drawKart(ctx, x, y, size, racer, opts = {}) {
  const tilt = opts.tilt || 0;
  const spin = opts.spinAngle || 0;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt + spin);
  const w = size, h = size * 0.78;
  // Shadow
  ctx.fillStyle = 'rgba(20,40,50,0.35)';
  ctx.beginPath(); ctx.ellipse(0, 0, w * 0.52, h * 0.13, 0, 0, Math.PI * 2); ctx.fill();
  // Boost flames
  if (opts.flame) {
    for (const fx of [-0.20, 0.20]) {
      const fl = h * (0.34 + 0.12 * Math.sin(opts.time * 34 + fx * 9));
      const grad = ctx.createLinearGradient(0, -h * 0.16, 0, fl);
      grad.addColorStop(0, '#fff3b0'); grad.addColorStop(0.45, '#ff9e2c'); grad.addColorStop(1, 'rgba(231,57,70,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(fx * w - w * 0.07, -h * 0.16);
      ctx.lineTo(fx * w + w * 0.07, -h * 0.16);
      ctx.lineTo(fx * w, fl);
      ctx.closePath(); ctx.fill();
    }
  }
  // Rear wheels
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#1c2430';
    roundRect(ctx, side * w * 0.40 - w * 0.11, -h * 0.46, w * 0.22, h * 0.46, w * 0.06); ctx.fill();
    ctx.fillStyle = '#39465a';
    roundRect(ctx, side * w * 0.40 - w * 0.065, -h * 0.40, w * 0.13, h * 0.34, w * 0.04); ctx.fill();
    ctx.fillStyle = '#cfd8e3';
    ctx.beginPath(); ctx.arc(side * w * 0.40, -h * 0.23, w * 0.045, 0, Math.PI * 2); ctx.fill();
  }
  // Body shell
  const bodyGrad = ctx.createLinearGradient(0, -h * 0.85, 0, 0);
  bodyGrad.addColorStop(0, racer.body); bodyGrad.addColorStop(1, racer.trim);
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(-w * 0.40, -h * 0.08);
  ctx.quadraticCurveTo(-w * 0.44, -h * 0.52, -w * 0.26, -h * 0.60);
  ctx.lineTo(w * 0.26, -h * 0.60);
  ctx.quadraticCurveTo(w * 0.44, -h * 0.52, w * 0.40, -h * 0.08);
  ctx.quadraticCurveTo(0, h * 0.03, -w * 0.40, -h * 0.08);
  ctx.fill();
  ctx.strokeStyle = 'rgba(10,30,45,0.45)'; ctx.lineWidth = Math.max(1.5, w * 0.012); ctx.stroke();
  // Spoiler on struts
  ctx.fillStyle = racer.trim;
  ctx.fillRect(-w * 0.30, -h * 0.86, w * 0.07, h * 0.28);
  ctx.fillRect(w * 0.23, -h * 0.86, w * 0.07, h * 0.28);
  roundRect(ctx, -w * 0.47, -h * 1.0, w * 0.94, h * 0.17, h * 0.06); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(-w * 0.47, -h * 0.925, w * 0.94, h * 0.045);
  // Seat, driver torso, arms
  ctx.fillStyle = '#243447';
  roundRect(ctx, -w * 0.20, -h * 0.78, w * 0.40, h * 0.34, w * 0.07); ctx.fill();
  ctx.fillStyle = racer.trim;
  roundRect(ctx, -w * 0.16, -h * 0.86, w * 0.32, h * 0.36, w * 0.09); ctx.fill();
  ctx.strokeStyle = racer.trim;
  ctx.lineWidth = w * 0.085; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-w * 0.14, -h * 0.74); ctx.lineTo(-w * 0.27, -h * 0.58); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(w * 0.14, -h * 0.74); ctx.lineTo(w * 0.27, -h * 0.58); ctx.stroke();
  // Helmet with stripe and visor glint
  ctx.fillStyle = racer.helmet;
  ctx.beginPath(); ctx.arc(0, -h * 1.00, w * 0.152, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(10,30,45,0.4)'; ctx.lineWidth = Math.max(1.5, w * 0.01); ctx.stroke();
  ctx.fillStyle = racer.body;
  ctx.beginPath(); ctx.ellipse(0, -h * 1.07, w * 0.045, h * 0.11, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath(); ctx.ellipse(-w * 0.058, -h * 1.07, w * 0.038, h * 0.05, -0.6, 0, Math.PI * 2); ctx.fill();
  // Exhausts and number plate
  ctx.fillStyle = '#8b98a8';
  for (const fx of [-0.20, 0.20]) { ctx.beginPath(); ctx.arc(fx * w, -h * 0.17, w * 0.052, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = '#12283c';
  for (const fx of [-0.20, 0.20]) { ctx.beginPath(); ctx.arc(fx * w, -h * 0.17, w * 0.032, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, -w * 0.11, -h * 0.42, w * 0.22, h * 0.20, w * 0.03); ctx.fill();
  if (w > 46) text(ctx, String(opts.number || ''), 0, -h * 0.265, h * 0.17, '#173f5f', 'center', 900);
  ctx.restore();
  // Kite shield bubble + name tag (unrotated)
  if (opts.shield) {
    ctx.strokeStyle = 'rgba(94,234,255,0.9)';
    ctx.fillStyle = 'rgba(94,234,255,0.16)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.ellipse(x, y - size * 0.42, size * 0.62, size * 0.55, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
  if (opts.label && size > 34) text(ctx, racer.name, x, y - size * 0.92, Math.min(21, size * 0.2), '#ffffff', 'center', 800);
}

// ----------------------------------------------------------------- scenery
function drawScenery(ctx, kind, x, y, s, time) {
  ctx.save();
  ctx.translate(x, y);
  if (kind === 'palm') {
    ctx.strokeStyle = '#8a5a33'; ctx.lineWidth = s * 0.07; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(s * 0.10, -s * 0.55, s * 0.24, -s * 0.95); ctx.stroke();
    ctx.strokeStyle = '#1f9d63'; ctx.lineWidth = s * 0.055;
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI * (0.08 + i * 0.17);
      ctx.beginPath();
      ctx.moveTo(s * 0.24, -s * 0.95);
      ctx.quadraticCurveTo(s * 0.24 + Math.cos(a) * s * 0.42, -s * 0.95 + Math.sin(a) * s * 0.42 - s * 0.14,
        s * 0.24 + Math.cos(a) * s * 0.66, -s * 0.95 + Math.sin(a) * s * 0.55 + s * 0.16);
      ctx.stroke();
    }
    ctx.fillStyle = '#6b4423';
    ctx.beginPath(); ctx.arc(s * 0.18, -s * 0.90, s * 0.07, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(s * 0.30, -s * 0.88, s * 0.06, 0, Math.PI * 2); ctx.fill();
  } else if (kind === 'lighthouse') {
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 ? '#e4572e' : '#ffffff';
      const wTop = s * (0.30 - i * 0.022), wBot = s * (0.33 - i * 0.022);
      ctx.beginPath();
      ctx.moveTo(-wBot, -i * s * 0.34); ctx.lineTo(wBot, -i * s * 0.34);
      ctx.lineTo(wTop, -(i + 1) * s * 0.34); ctx.lineTo(-wTop, -(i + 1) * s * 0.34);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#173f5f';
    ctx.fillRect(-s * 0.24, -s * 1.92, s * 0.48, s * 0.24);
    ctx.fillStyle = '#ffe66d';
    ctx.beginPath(); ctx.arc(0, -s * 1.80, s * 0.13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,230,109,0.30)';
    ctx.beginPath(); ctx.moveTo(0, -s * 1.80); ctx.lineTo(-s * 1.7, -s * 2.15); ctx.lineTo(-s * 1.7, -s * 1.45); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e4572e';
    ctx.beginPath(); ctx.moveTo(-s * 0.30, -s * 1.92); ctx.lineTo(0, -s * 2.24); ctx.lineTo(s * 0.30, -s * 1.92); ctx.closePath(); ctx.fill();
  } else if (kind === 'grandstand') {
    ctx.fillStyle = '#2a6f97';
    ctx.fillRect(-s * 0.85, -s * 0.72, s * 1.7, s * 0.72);
    ctx.fillStyle = '#e4572e';
    ctx.beginPath(); ctx.moveTo(-s * 0.98, -s * 0.72); ctx.lineTo(s * 0.98, -s * 0.72); ctx.lineTo(s * 0.78, -s * 1.0); ctx.lineTo(-s * 0.78, -s * 1.0); ctx.closePath(); ctx.fill();
    const crowd = ['#ffd166', '#ef476f', '#06d6a0', '#f4f1de', '#4cc9f0'];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 11; c++) {
      ctx.fillStyle = crowd[(r * 11 + c) % crowd.length];
      ctx.beginPath(); ctx.arc(-s * 0.72 + c * s * 0.145, -s * (0.58 - r * 0.19) + Math.sin(time * 6 + c) * s * 0.012, s * 0.05, 0, Math.PI * 2); ctx.fill();
    }
  } else if (kind === 'ferris') {
    ctx.strokeStyle = '#7b61c9'; ctx.lineWidth = s * 0.045;
    ctx.beginPath(); ctx.moveTo(-s * 0.4, 0); ctx.lineTo(0, -s * 0.95); ctx.lineTo(s * 0.4, 0); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -s * 0.95, s * 0.72, 0, Math.PI * 2); ctx.stroke();
    const cols = ['#ef476f', '#ffd166', '#06d6a0', '#4cc9f0'];
    for (let i = 0; i < 8; i++) {
      const a = time * 0.25 + i * Math.PI / 4;
      ctx.fillStyle = cols[i % 4];
      roundRect(ctx, Math.cos(a) * s * 0.72 - s * 0.09, -s * 0.95 + Math.sin(a) * s * 0.72, s * 0.18, s * 0.15, s * 0.04); ctx.fill();
    }
  } else if (kind === 'hut') {
    ctx.fillStyle = '#c98d5e'; ctx.fillRect(-s * 0.42, -s * 0.5, s * 0.84, s * 0.5);
    ctx.fillStyle = '#8a5a33';
    ctx.beginPath(); ctx.moveTo(-s * 0.58, -s * 0.5); ctx.lineTo(0, -s * 0.95); ctx.lineTo(s * 0.58, -s * 0.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#173f5f'; ctx.fillRect(-s * 0.13, -s * 0.38, s * 0.26, s * 0.38);
    ctx.fillStyle = '#ffd166'; ctx.fillRect(-s * 0.36, -s * 0.42, s * 0.16, s * 0.16);
  } else if (kind === 'flag') {
    ctx.strokeStyle = '#f4f1de'; ctx.lineWidth = s * 0.035;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -s * 1.05); ctx.stroke();
    ctx.fillStyle = '#ef476f';
    ctx.beginPath();
    ctx.moveTo(0, -s * 1.05);
    ctx.quadraticCurveTo(s * 0.3, -s * 0.98 + Math.sin(time * 7) * s * 0.03, s * 0.52, -s * 0.88);
    ctx.quadraticCurveTo(s * 0.28, -s * 0.80, 0, -s * 0.74);
    ctx.closePath(); ctx.fill();
  } else if (kind === 'buoy') {
    ctx.fillStyle = '#e4572e';
    ctx.beginPath(); ctx.moveTo(-s * 0.26, 0); ctx.lineTo(s * 0.26, 0); ctx.lineTo(s * 0.12, -s * 0.62); ctx.lineTo(-s * 0.12, -s * 0.62); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.fillRect(-s * 0.185, -s * 0.38, s * 0.37, s * 0.13);
    ctx.fillStyle = '#ffe66d'; ctx.beginPath(); ctx.arc(0, -s * 0.72, s * 0.09, 0, Math.PI * 2); ctx.fill();
  } else if (kind === 'crab') {
    ctx.fillStyle = '#e4572e';
    ctx.beginPath(); ctx.ellipse(0, -s * 0.16, s * 0.30, s * 0.18, 0, 0, Math.PI * 2); ctx.fill();
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.arc(side * s * 0.42, -s * 0.38, s * 0.16, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#e4572e'; ctx.lineWidth = s * 0.05;
      for (let l = 0; l < 3; l++) {
        ctx.beginPath(); ctx.moveTo(side * s * 0.24, -s * 0.10);
        ctx.lineTo(side * s * (0.42 + l * 0.08), s * 0.02); ctx.stroke();
      }
    }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(-s * 0.10, -s * 0.34, s * 0.06, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(s * 0.10, -s * 0.34, s * 0.06, 0, Math.PI * 2); ctx.fill();
  } else { // rock
    ctx.fillStyle = '#7d8a99';
    ctx.beginPath();
    ctx.moveTo(-s * 0.45, 0); ctx.lineTo(-s * 0.28, -s * 0.42); ctx.lineTo(s * 0.05, -s * 0.62);
    ctx.lineTo(s * 0.42, -s * 0.30); ctx.lineTo(s * 0.48, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.moveTo(-s * 0.28, -s * 0.42); ctx.lineTo(s * 0.05, -s * 0.62); ctx.lineTo(s * 0.10, -s * 0.30); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function drawCrate(ctx, x, y, s, time, lane) {
  const bob = Math.sin(time * 3.4 + lane * 5) * s * 0.08;
  ctx.save(); ctx.translate(x, y + bob);
  ctx.fillStyle = 'rgba(20,40,50,0.28)';
  ctx.beginPath(); ctx.ellipse(0, s * 0.62 - bob, s * 0.42, s * 0.11, 0, 0, Math.PI * 2); ctx.fill();
  const grad = ctx.createLinearGradient(0, -s * 0.5, 0, s * 0.5);
  grad.addColorStop(0, '#3ee6c4'); grad.addColorStop(1, '#0b7f8c');
  ctx.fillStyle = grad;
  roundRect(ctx, -s * 0.46, -s * 0.46, s * 0.92, s * 0.92, s * 0.16); ctx.fill();
  ctx.strokeStyle = '#eafffa'; ctx.lineWidth = Math.max(2, s * 0.06); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = Math.max(1.5, s * 0.04);
  ctx.beginPath(); ctx.moveTo(-s * 0.46, 0); ctx.lineTo(s * 0.46, 0);
  ctx.moveTo(0, -s * 0.46); ctx.lineTo(0, s * 0.46); ctx.stroke();
  text(ctx, '★', 0, s * 0.20, s * 0.55, '#fff3b0', 'center', 900);
  ctx.restore();
}

function drawDurian(ctx, x, y, s) {
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = 'rgba(20,40,50,0.3)';
  ctx.beginPath(); ctx.ellipse(0, s * 0.1, s * 0.5, s * 0.14, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#5a8f3c';
  ctx.beginPath(); ctx.arc(0, -s * 0.28, s * 0.42, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#3f6b28'; ctx.lineWidth = Math.max(2, s * 0.07); ctx.lineCap = 'round';
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * s * 0.34, -s * 0.28 + Math.sin(a) * s * 0.34);
    ctx.lineTo(Math.cos(a) * s * 0.58, -s * 0.28 + Math.sin(a) * s * 0.58);
    ctx.stroke();
  }
  ctx.restore();
}

function drawConch(ctx, x, y, s, time) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(Math.sin(time * 18) * 0.35);
  ctx.fillStyle = '#ffb3c7';
  ctx.beginPath(); ctx.arc(0, 0, s * 0.42, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#e4577e'; ctx.lineWidth = Math.max(2, s * 0.09);
  ctx.beginPath(); ctx.arc(0, 0, s * 0.27, 0.4, Math.PI * 1.7); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, s * 0.14, 0.4, Math.PI * 1.7); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath(); ctx.ellipse(-s * 0.55, s * 0.1, s * 0.4, s * 0.12, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// -------------------------------------------------------------------- road
function projectSegments(ctx, W, H, state) {
  const circuit = state.circuit;
  const player = state.racers[0];
  const camDist = player.dist - CAM_BACK;
  const baseIndex = Math.floor(camDist / SEG_LEN);
  const baseSeg = circuit.segments[((baseIndex % circuit.count) + circuit.count) % circuit.count];
  const percent = ((camDist % SEG_LEN) + SEG_LEN) % SEG_LEN / SEG_LEN;
  const camY = baseSeg.y1 + (baseSeg.y2 - baseSeg.y1) * percent + CAM_HEIGHT;
  const camX = player.x * ROAD_HALF_M * 0.66;
  let x = 0, dx = -(baseSeg.curve * percent);
  let maxY = H;
  const drawn = [];
  for (let n = 0; n < DRAW_SEGMENTS; n++) {
    const seg = circuit.segments[(((baseIndex + n) % circuit.count) + circuit.count) % circuit.count];
    const looped = baseIndex + n >= circuit.count;
    const z1 = (baseIndex + n) * SEG_LEN - camDist;
    const z2 = z1 + SEG_LEN;
    const p1 = project(W, H, x, seg.y1, z1, camX, camY);
    const p2 = project(W, H, x + dx, seg.y2, z2, camX, camY);
    x += dx; dx += seg.curve * 0.62;
    seg.screen = { ...p1, x2: p2.x, y2: p2.y, w2: p2.w, clip: maxY, z: z1, looped };
    if (z1 > 2 && p2.y < maxY) { drawn.push(seg); maxY = Math.min(maxY, p1.y); }
  }
  return drawn;
}

function project(W, H, worldX, worldY, relZ, camX, camY) {
  const scale = CAM_DEPTH / Math.max(1.5, relZ);
  return {
    x: W / 2 + scale * (worldX - camX) * W / 2,
    y: H / 2 - scale * (worldY - camY) * H / 2,
    w: scale * ROAD_HALF_M * W / 2,
    scale,
  };
}

function drawRoad(ctx, W, H, state, drawn) {
  for (let i = drawn.length - 1; i >= 0; i--) {
    const seg = drawn[i];
    const s = seg.screen;
    const band = Math.floor(seg.index / 3) % 2 === 0;
    const y1 = Math.min(s.y, s.clip), y2 = Math.min(s.y2, s.clip);
    if (y1 <= y2) continue;
    // Ground: alternating sand / tidepool grass, sea glint on the far side.
    poly(ctx, 0, y1, W, y1, W, y2, 0, y2, band ? '#f2d492' : '#e9c87e');
    // Rumble strips then asphalt.
    const r1 = s.w * 1.14, r2 = s.w2 * 1.14;
    poly(ctx, s.x - r1, y1, s.x + r1, y1, s.x2 + r2, y2, s.x2 - r2, y2, band ? '#e4572e' : '#ffffff');
    poly(ctx, s.x - s.w, y1, s.x + s.w, y1, s.x2 + s.w2, y2, s.x2 - s.w2, y2, band ? '#4a5568' : '#525f73');
    // Lane dashes.
    if (seg.index % 2 === 0) {
      for (const lane of [-0.36, 0.36]) {
        const lw1 = s.w * 0.022, lw2 = s.w2 * 0.022;
        poly(ctx, s.x + lane * s.w - lw1, y1, s.x + lane * s.w + lw1, y1,
          s.x2 + lane * s.w2 + lw2, y2, s.x2 + lane * s.w2 - lw2, y2, 'rgba(255,243,176,0.9)');
      }
    }
    // Boost pad chevrons.
    if (seg.boostPad) {
      poly(ctx, s.x - s.w * 0.55, y1, s.x + s.w * 0.55, y1, s.x2 + s.w2 * 0.55, y2, s.x2 - s.w2 * 0.55, y2, '#19b8d6');
      poly(ctx, s.x - s.w * 0.30, y1, s.x, y2, s.x + s.w * 0.30, y1, s.x, y1, '#d9fbff');
    }
    // Start/finish checker line.
    if (seg.index === 0) {
      const cells = 8;
      for (let c = 0; c < cells; c++) {
        const fx1 = s.x - s.w + (2 * s.w * c) / cells, fx2 = s.x - s.w + (2 * s.w * (c + 1)) / cells;
        const gx1 = s.x2 - s.w2 + (2 * s.w2 * c) / cells, gx2 = s.x2 - s.w2 + (2 * s.w2 * (c + 1)) / cells;
        poly(ctx, fx1, y1, fx2, y1, gx2, y2, gx1, y2, c % 2 ? '#12283c' : '#ffffff');
      }
    }
    // Fog toward the horizon.
    const fog = Math.max(0, (i / drawn.length - 0.55)) * 0.55;
    if (fog > 0.02) { ctx.fillStyle = `rgba(190,232,245,${fog})`; ctx.fillRect(0, y2, W, y1 - y2); }
  }
}

function screenAt(state, dist, lateral) {
  const circuit = state.circuit;
  const rel = dist - state.racers[0].dist;
  const seg = segmentAt(circuit, dist);
  const s = seg.screen;
  if (!s || rel < -14 || rel > DRAW_SEGMENTS * SEG_LEN) return null;
  const frac = (((dist % SEG_LEN) + SEG_LEN) % SEG_LEN) / SEG_LEN;
  const cx = s.x + (s.x2 - s.x) * frac;
  const cy = s.y + (s.y2 - s.y) * frac;
  const w = s.w + (s.w2 - s.w) * frac;
  const scale = s.scale;
  return { x: cx + lateral * w, y: cy, w, scale, clip: s.clip };
}

function drawSpritesAndRacers(ctx, W, H, state, drawn) {
  // Far to near so nearer karts overlap farther ones.
  for (let i = drawn.length - 1; i >= 0; i--) {
    const seg = drawn[i];
    const s = seg.screen;
    if (seg.sprite) {
      const kindScale = { lighthouse: 3.1, grandstand: 4.4, ferris: 4.2, palm: 5.0, hut: 3.4 }[seg.sprite] || 2.7;
      const size = Math.min(330, s.scale * W * kindScale);
      const sx = s.x + seg.spriteSide * (s.w * 1.55 + size * 0.4);
      if (size > 6 && s.z > 16 && s.y <= s.clip + 4) drawScenery(ctx, seg.sprite, sx, s.y, size, state.time);
    }
    if (seg.gantry && s.w > 30) drawGantry(ctx, s);
    if (seg.crateLanes) {
      for (const lane of seg.crateLanes) {
        const crateDist = (Math.floor(state.racers[0].dist / state.circuit.length) * state.circuit.length)
          + seg.index * SEG_LEN + 5;
        const taken = state.takenCrates.has(`${Math.floor(state.racers[0].dist / state.circuit.length)}:${seg.index}:${lane}`);
        if (taken) continue;
        const at = screenAt(state, crateDist + (crateDist < state.racers[0].dist - 60 ? state.circuit.length : 0), lane);
        if (at && at.y <= at.clip + 6) drawCrate(ctx, at.x, at.y - at.w * 0.34, Math.min(96, Math.max(12, at.w * 0.44)), state.time, lane);
      }
    }
  }
  const sprites = [];
  for (const hazard of state.hazards) {
    const at = screenAt(state, hazard.dist, hazard.x);
    if (at) sprites.push({ dist: hazard.dist, draw: () => drawDurian(ctx, at.x, at.y, Math.max(12, at.w * 0.30)) });
  }
  for (const shell of state.projectiles) {
    const at = screenAt(state, shell.dist, shell.x);
    if (at) sprites.push({ dist: shell.dist, draw: () => drawConch(ctx, at.x, at.y - at.w * 0.34, Math.max(14, at.w * 0.30), state.time) });
  }
  state.racers.slice(1).forEach((rival, idx) => {
    const at = screenAt(state, rival.dist, rival.x);
    if (!at || at.y > at.clip + 30) return;
    const size = Math.max(16, at.w * 0.62);
    sprites.push({
      dist: rival.dist,
      draw: () => drawKart(ctx, at.x, at.y, size, rival, {
        number: idx + 2, label: true, shield: rival.shield > 0,
        flame: rival.boost > 0, time: state.time,
        spinAngle: rival.spin > 0 ? (1.35 - rival.spin) * 9 : 0,
        tilt: Math.sin(state.time * 2 + rival.wobble) * 0.03,
      }),
    });
  });
  sprites.sort((a, b) => b.dist - a.dist).forEach(s => s.draw());
}

function drawGantry(ctx, s) {
  const postW = Math.max(4, s.w * 0.07);
  const topY = s.y - s.w * 1.28;
  ctx.fillStyle = '#173f5f';
  ctx.fillRect(s.x - s.w * 1.22 - postW / 2, topY, postW, s.y - topY);
  ctx.fillRect(s.x + s.w * 1.22 - postW / 2, topY, postW, s.y - topY);
  ctx.fillStyle = '#e4572e';
  roundRect(ctx, s.x - s.w * 1.30, topY - s.w * 0.30, s.w * 2.60, s.w * 0.34, s.w * 0.06); ctx.fill();
  // Checker trim under the banner.
  const cells = 16;
  for (let c = 0; c < cells; c++) {
    ctx.fillStyle = c % 2 ? '#12283c' : '#ffffff';
    ctx.fillRect(s.x - s.w * 1.30 + (s.w * 2.60 * c) / cells, topY + s.w * 0.04, s.w * 2.60 / cells, s.w * 0.09);
  }
  if (s.w > 90) text(ctx, '🏁 TIDEPOOL TURBO GP 🏁', s.x, topY - s.w * 0.055, Math.min(40, s.w * 0.21), '#ffffff', 'center', 900);
}

// --------------------------------------------------------------------- HUD
function drawHud(ctx, W, H, state) {
  const player = state.racers[0];
  // Lap counter + zone (top left)
  panel(ctx, 22, 20, 252, 104);
  text(ctx, `LAP ${state.lap}/${TOTAL_LAPS}`, 40, 72, 44, '#ffd166');
  text(ctx, state.zone, 40, 106, 20, '#bfe9f5', 'left', 700);
  // Position + race time (top centre-right)
  panel(ctx, W - 294, 20, 272, 104);
  const suffix = ['st', 'nd', 'rd'][state.position - 1] || 'th';
  text(ctx, `${state.position}${suffix}`, W - 276, 78, 52, '#ffffff');
  text(ctx, `of ${state.racers.length} · ${formatTime(state.raceTime)}`, W - 168, 78, 23, '#bfe9f5', 'left', 700);
  text(ctx, state.bestLap ? `best lap ${formatTime(state.bestLap)}` : '3 laps · cross first!', W - 276, 108, 19, '#8fd8ef', 'left', 700);
  drawMinimap(ctx, W - 196, 140, 174, state);
  // Held item slot (bottom left)
  panel(ctx, 22, H - 148, 238, 126);
  text(ctx, 'ITEM  [E]', 40, H - 112, 19, '#8fd8ef', 'left', 800);
  if (player.item) {
    text(ctx, ITEMS[player.item].icon, 72, H - 52, 54, '#ffffff', 'center');
    text(ctx, ITEMS[player.item].label, 122, H - 66, 19, '#ffd166', 'left', 800);
    text(ctx, ITEMS[player.item].blurb, 122, H - 40, 14, '#d8f3fa', 'left', 600);
  } else {
    text(ctx, '— empty —', 141, H - 62, 22, 'rgba(255,255,255,0.65)', 'center', 700);
    text(ctx, 'grab a ★ crate', 141, H - 36, 16, '#8fd8ef', 'center', 600);
  }
  // Drift meter above the item slot
  if (state.driftCharge > 0.02 || player.boost > 0) {
    panel(ctx, 22, H - 196, 238, 36, 0.5);
    ctx.fillStyle = player.boost > 0 ? '#ff9e2c' : state.driftCharge > 0.75 ? '#3ee6c4' : '#ffd166';
    roundRect(ctx, 30, H - 186, 222 * Math.min(1, player.boost > 0 ? player.boost / 2.5 : state.driftCharge), 16, 8); ctx.fill();
    text(ctx, player.boost > 0 ? 'BOOST!' : 'DRIFT', 141, H - 172, 15, '#ffffff', 'center', 900);
  }
  drawSpeedometer(ctx, W - 128, H - 104, 86, state);
  // Centre message + countdown + final-lap banner
  if (state.message && state.time < state.messageUntil) {
    const a = Math.min(1, (state.messageUntil - state.time) / 0.5);
    ctx.globalAlpha = a;
    text(ctx, state.message, W / 2, 152, 31, '#ffd166', 'center', 900);
    ctx.globalAlpha = 1;
  }
  if (state.phase === 'countdown') {
    const n = Math.ceil(state.countdown);
    text(ctx, state.countdown > 0.15 ? String(Math.max(1, n)) : 'GO!', W / 2, H * 0.42, 150, state.countdown > 0.15 ? '#ffffff' : '#3ee6c4', 'center', 900);
    text(ctx, 'Hold ↑ to launch · steer ← → · drift SHIFT', W / 2, H - 44, 25, '#ffffff', 'center', 800);
  }
  // Controls footer
  text(ctx, '←→ steer · ↑ gas · ↓ brake · SHIFT drift · E item · P pause · M mute · R restart · mouse steers too',
    W / 2, H - 12, 17, 'rgba(255,255,255,0.88)', 'center', 600);
}

function drawMinimap(ctx, x, y, size, state) {
  panel(ctx, x, y, size, size, 0.5);
  const pad = 16, inner = size - pad * 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 7; ctx.lineJoin = 'round';
  ctx.beginPath();
  state.outline.forEach((p, i) => {
    const px = x + pad + p.x * inner, py = y + pad + p.y * inner;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath(); ctx.stroke();
  for (const racer of state.racers.slice(1)) {
    const p = minimapPoint(state.outline, state.circuit, racer.dist);
    ctx.fillStyle = racer.body;
    ctx.beginPath(); ctx.arc(x + pad + p.x * inner, y + pad + p.y * inner, 5, 0, Math.PI * 2); ctx.fill();
  }
  const me = minimapPoint(state.outline, state.circuit, state.racers[0].dist);
  ctx.fillStyle = '#ffd166';
  ctx.strokeStyle = '#173f5f'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(x + pad + me.x * inner, y + pad + me.y * inner, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  text(ctx, 'MANGROVE COAST', x + size / 2, y + size - 6, 13, '#bfe9f5', 'center', 800);
}

function drawSpeedometer(ctx, cx, cy, r, state) {
  const speed01 = Math.min(1, state.racers[0].speed / 66);
  panel(ctx, cx - r - 8, cy - r - 8, (r + 8) * 2, (r + 8) * 2, 0.45);
  ctx.strokeStyle = 'rgba(255,255,255,0.30)';
  ctx.lineWidth = 13; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(cx, cy, r - 12, Math.PI * 0.78, Math.PI * 2.22); ctx.stroke();
  ctx.strokeStyle = state.racers[0].boost > 0 ? '#ff9e2c' : '#3ee6c4';
  ctx.beginPath(); ctx.arc(cx, cy, r - 12, Math.PI * 0.78, Math.PI * (0.78 + 1.44 * speed01)); ctx.stroke();
  text(ctx, String(Math.round(state.racers[0].speed * 3.6)), cx, cy + 16, 46, '#ffffff', 'center', 900);
  text(ctx, 'km/h', cx, cy + 44, 18, '#8fd8ef', 'center', 700);
}

// ------------------------------------------------------------- title/final
function drawTitle(ctx, W, H, state) {
  ctx.fillStyle = 'rgba(5,38,58,0.42)';
  ctx.fillRect(0, 0, W, H);
  text(ctx, '🌊 TIDEPOOL TURBO GP 🏎️', W / 2, 128, 66, '#ffd166', 'center', 900);
  text(ctx, 'Eight karts. Three laps of the Mangrove Coast. One very smug crab.', W / 2, 172, 27, '#ffffff', 'center', 700);
  panel(ctx, W / 2 - 360, 204, 720, 252, 0.72);
  const lines = [
    '🏁  Race the grid: Lighthouse Sweep, Mangrove Hairpin, Coral Cliff Climb',
    '★  Grab item crates — Sambal Surge, Homing Conch, Kite Shield, Durian Drop',
    '🌀  Hold SHIFT in corners to drift; release for a boost',
    '⚡  Cyan boost pads on the Tideflat Dash reward the brave line',
    '🎮  Arrows / WASD drive · E uses item · mouse steers · touch pedals work',
  ];
  lines.forEach((line, i) => text(ctx, line, W / 2 - 332, 252 + i * 42, 23, '#eaf7fb', 'left', 600));
  const pulse = 1 + Math.sin(state.time * 4) * 0.04;
  ctx.save(); ctx.translate(W / 2, 540); ctx.scale(pulse, pulse);
  text(ctx, '▶  PRESS ENTER OR CLICK TO RACE', 0, 0, 38, '#3ee6c4', 'center', 900);
  ctx.restore();
}

function drawResults(ctx, W, H, state) {
  ctx.fillStyle = 'rgba(5,38,58,0.55)';
  ctx.fillRect(0, 0, W, H);
  const order = standings(state.racers);
  const place = order.indexOf(state.racers[0]) + 1;
  const suffix = ['st', 'nd', 'rd'][place - 1] || 'th';
  text(ctx, place === 1 ? '🏆 YOU WIN THE TIDEPOOL TURBO GP!' : `🏁 FINISHED ${place}${suffix} OF ${order.length}`,
    W / 2, 108, 50, '#ffd166', 'center', 900);
  panel(ctx, W / 2 - 300, 140, 600, 392, 0.78);
  order.forEach((racer, i) => {
    const y = 196 + i * 44;
    if (racer.player) { ctx.fillStyle = 'rgba(255,209,102,0.25)'; roundRect(ctx, W / 2 - 282, y - 32, 564, 40, 10); ctx.fill(); }
    ctx.fillStyle = racer.body;
    roundRect(ctx, W / 2 - 262, y - 26, 34, 24, 6); ctx.fill();
    text(ctx, `${i + 1}.  ${racer.name}`, W / 2 - 212, y, 27, racer.player ? '#ffd166' : '#ffffff', 'left', 800);
    text(ctx, racer.finished ? formatTime(racer.finished) : 'still racing…', W / 2 + 262, y, 24, '#bfe9f5', 'right', 700);
  });
  text(ctx, `Your best lap ${formatTime(state.bestLap)} · press R or click to race again`, W / 2, 580, 26, '#3ee6c4', 'center', 800);
}

// -------------------------------------------------------------------- scene
export function drawScene(ctx, W, H, state) {
  drawBackdrop(ctx, W, H, state);
  const drawn = projectSegments(ctx, W, H, state);
  drawRoad(ctx, W, H, state, drawn);
  drawSpritesAndRacers(ctx, W, H, state, drawn);
  // Particles (drift smoke, boost sparks, confetti at the finish).
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // The player's kart, big at the bottom of the frame.
  const player = state.racers[0];
  const bounce = Math.sin(state.time * 22) * Math.min(4, player.speed * 0.06);
  drawKart(ctx, W / 2 + state.steerVisual * 46, H - 58 + bounce, 238, player, {
    number: 1, shield: player.shield > 0, flame: player.boost > 0, time: state.time,
    tilt: state.steerVisual * 0.10 + (state.drifting ? state.driftDir * 0.20 : 0),
    spinAngle: player.spin > 0 ? (1.35 - player.spin) * 9 : 0,
  });
  if (state.phase === 'title') drawTitle(ctx, W, H, state);
  else if (state.phase === 'finished') drawResults(ctx, W, H, state);
  else drawHud(ctx, W, H, state);
  if (state.paused) {
    ctx.fillStyle = 'rgba(5,38,58,0.55)'; ctx.fillRect(0, 0, W, H);
    text(ctx, '⏸ PAUSED — press P to resume', W / 2, H / 2, 44, '#ffffff', 'center', 900);
  }
  if (state.flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${state.flash * 0.35})`;
    ctx.fillRect(0, 0, W, H);
  }
}
