// The Mangrove Coast circuit: a closed loop of road segments, each with a
// curve, a hill height, roadside scenery, and sometimes an item crate row,
// a boost pad, or the start/finish gantry. Everything is generated from a
// fixed recipe so every race (and every screenshot) sees the same track.

export const SEG_LEN = 10;          // metres per segment
export const ROAD_HALF = 1;         // lateral units: |x| <= 1 is on the road
export const TOTAL_LAPS = 3;

const SCENERY = ['palm', 'palm', 'buoy', 'flag', 'rock', 'palm', 'hut', 'flag', 'crab', 'palm'];

function addRun(segments, count, curve, hill) {
  const startY = segments.length ? segments[segments.length - 1].y2 : 0;
  for (let i = 0; i < count; i++) {
    const t = (i + 1) / count;
    const ease = t * t * (3 - 2 * t);
    segments.push({
      index: segments.length,
      curve: curve * Math.sin(Math.PI * Math.min(1, (i + 0.5) / count)),
      y1: startY + hill * (i / count) * (i / count) * (3 - 2 * (i / count)),
      y2: startY + hill * ease,
      sprite: null, spriteSide: 1, crateLanes: null, boostPad: false, gantry: false,
    });
  }
}

export function buildCircuit() {
  const segments = [];
  // Start straight under the gantry, then the named corners of the coast.
  addRun(segments, 14, 0, 0);        // Gantry Straight
  addRun(segments, 16, 2.6, 2);      // Lighthouse Sweep (right, climbing)
  addRun(segments, 10, 0, 3);        // Beacon Rise
  addRun(segments, 18, -3.4, -2);    // Mangrove Hairpin (left)
  addRun(segments, 12, 1.8, -3);     // Crab Shack esses, part one
  addRun(segments, 12, -1.8, 0);     // Crab Shack esses, part two
  addRun(segments, 20, 0, 1);        // Tideflat Dash (boost pads)
  addRun(segments, 16, 4.2, 4);      // Coral Cliff Climb (hard right)
  addRun(segments, 12, -2.2, -4);    // Pelican Drop
  addRun(segments, 18, -3.0, 1);     // Harbor Bend (left)
  addRun(segments, 12, 0, -1);       // Fishmarket Straight
  addRun(segments, 16, 2.4, 0);      // Final Tidepool Turn onto the straight
  const total = segments.length;
  segments[0].gantry = true;
  segments[1].gantry = false;
  for (let i = 0; i < total; i++) {
    const seg = segments[i];
    // Roadside dressing on a steady rhythm, alternating sides.
    if (i % 3 === 0) { seg.sprite = SCENERY[(i / 3) % SCENERY.length | 0]; seg.spriteSide = (i / 3) % 2 ? -1 : 1; }
    if (i % 7 === 3) { seg.sprite = 'palm'; seg.spriteSide = -seg.spriteSide; }
    // Item crate rows: five floating crates across the road.
    if (i % 26 === 12) seg.crateLanes = [-0.72, -0.36, 0, 0.36, 0.72];
    // Boost pads on the fast Tideflat Dash and after the hairpin.
    if ((i >= 84 && i <= 88) || i === 52) seg.boostPad = true;
    seg.zone = zoneName(i, total);
  }
  // The lighthouse watches the sweep; the grandstand lines the straight.
  segments[20].sprite = 'lighthouse'; segments[20].spriteSide = 1;
  segments[6].sprite = 'grandstand'; segments[6].spriteSide = -1;
  segments[8].sprite = 'grandstand'; segments[8].spriteSide = 1;
  segments[118].sprite = 'ferris'; segments[118].spriteSide = -1;
  return { segments, length: total * SEG_LEN, count: total };
}

export function zoneName(index, total) {
  const f = index / total;
  if (f < 0.08) return 'Gantry Straight';
  if (f < 0.20) return 'Lighthouse Sweep';
  if (f < 0.34) return 'Mangrove Hairpin';
  if (f < 0.47) return 'Crab Shack Esses';
  if (f < 0.58) return 'Tideflat Dash';
  if (f < 0.70) return 'Coral Cliff Climb';
  if (f < 0.82) return 'Pelican Drop';
  if (f < 0.93) return 'Harbor Bend';
  return 'Tidepool Turn';
}

export function segmentAt(circuit, distance) {
  const wrapped = ((distance % circuit.length) + circuit.length) % circuit.length;
  return circuit.segments[Math.floor(wrapped / SEG_LEN) % circuit.count];
}

// A closed-loop outline for the minimap: a hand-drawn coastal loop through
// the named corners, smoothed with a Catmull-Rom spline and sampled once
// per segment so race distance maps straight onto it.
export function minimapOutline(circuit) {
  const corners = [
    [0.46, 0.94], [0.78, 0.86], [0.95, 0.58], [0.82, 0.30], [0.58, 0.14],
    [0.40, 0.26], [0.16, 0.16], [0.08, 0.42], [0.22, 0.62], [0.20, 0.84],
  ];
  const points = [];
  const n = circuit.count;
  for (let i = 0; i < n; i++) {
    const t = (i / n) * corners.length;
    const k = Math.floor(t) % corners.length;
    const f = t - Math.floor(t);
    const p0 = corners[(k + corners.length - 1) % corners.length];
    const p1 = corners[k];
    const p2 = corners[(k + 1) % corners.length];
    const p3 = corners[(k + 2) % corners.length];
    const spline = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * f
      + (2 * a - 5 * b + 4 * c - d) * f * f + (-a + 3 * b - 3 * c + d) * f * f * f);
    points.push({ x: spline(p0[0], p1[0], p2[0], p3[0]), y: spline(p0[1], p1[1], p2[1], p3[1]) });
  }
  return points;
}

export function minimapPoint(outline, circuit, distance) {
  const wrapped = ((distance % circuit.length) + circuit.length) % circuit.length;
  const at = (wrapped / SEG_LEN) % outline.length;
  const a = outline[Math.floor(at)], b = outline[(Math.floor(at) + 1) % outline.length];
  const t = at - Math.floor(at);
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}
