import { Rng } from './rng';
import type { DecorKind } from './sprites';
import type { Vec } from './types';

export interface Decor {
  kind: DecorKind;
  x: number;
  y: number;
  variant: number;
  /** Shadow radius in world px; 0 disables. */
  shadow: number;
  flip: boolean;
}

export interface Campfire {
  x: number;
  y: number;
  phase: number;
}

export interface World {
  width: number;
  height: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  terrain: HTMLCanvasElement;
  minimap: HTMLCanvasElement;
  decor: Decor[];
  fires: Campfire[];
  start: Vec;
}

const PATH_POINTS: Vec[] = [
  { x: 120, y: 710 },
  { x: 380, y: 630 },
  { x: 640, y: 668 },
  { x: 900, y: 598 },
  { x: 1150, y: 660 },
  { x: 1400, y: 560 },
  { x: 1640, y: 612 },
];

function catmull(pts: Vec[], t: number): Vec {
  const clamped = Math.max(0, Math.min(0.9999, t));
  const seg = clamped * (pts.length - 1);
  const i = Math.floor(seg);
  const u = seg - i;
  const p0 = pts[Math.max(0, i - 1)];
  const p1 = pts[i];
  const p2 = pts[Math.min(pts.length - 1, i + 1)];
  const p3 = pts[Math.min(pts.length - 1, i + 2)];
  const u2 = u * u;
  const u3 = u2 * u;
  const f = (a: number, b: number, c: number, d: number) =>
    0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u2 + (-a + 3 * b - 3 * c + d) * u3);
  return { x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) };
}

function canvasOf(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function ground(ctx: CanvasRenderingContext2D, rng: Rng, w: number, h: number): void {
  ctx.fillStyle = '#4a733a';
  ctx.fillRect(0, 0, w, h);

  // Broad tonal patches.
  const patchColors = ['#456d36', '#507a3e', '#416934', '#547d41', '#4c7538', '#3d6331'];
  for (let i = 0; i < 150; i++) {
    ctx.globalAlpha = 0.18 + rng.float(0, 0.16);
    ctx.fillStyle = rng.pick(patchColors);
    ctx.beginPath();
    ctx.ellipse(rng.float(0, w), rng.float(0, h), rng.float(28, 130), rng.float(20, 70), rng.float(0, Math.PI), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Medium clumps give the field a hand-tufted feel.
  for (let i = 0; i < 900; i++) {
    ctx.globalAlpha = 0.1 + rng.float(0, 0.12);
    ctx.fillStyle = rng.pick(patchColors);
    ctx.beginPath();
    ctx.ellipse(rng.float(0, w), rng.float(0, h), rng.float(5, 18), rng.float(3, 10), 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Fine pixel noise.
  const noise = ['#527d3f', '#446e35', '#588543', '#4a7238', '#3f6733', '#5d8a48'];
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      if (rng.chance(0.28)) {
        ctx.globalAlpha = 0.1 + rng.float(0, 0.14);
        ctx.fillStyle = rng.pick(noise);
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }
  ctx.globalAlpha = 1;

  // Short grass strokes and blades.
  const strokes = ['#5d8c49', '#3a612f', '#6b9b53', '#456f37', '#33592b', '#78a45e'];
  for (let i = 0; i < 7600; i++) {
    const x = rng.int(0, w - 2);
    const y = rng.int(0, h - 2);
    ctx.fillStyle = rng.pick(strokes);
    ctx.globalAlpha = 0.45 + rng.float(0, 0.3);
    ctx.fillRect(x, y, rng.int(1, 3), 1);
    if (rng.chance(0.22)) ctx.fillRect(x + 1, y - 1, 1, 2);
    if (rng.chance(0.06)) ctx.fillRect(x, y - 2, 1, 3);
  }
  ctx.globalAlpha = 1;
}

function drawPath(ctx: CanvasRenderingContext2D, rng: Rng): void {
  // Worn dark edge.
  for (let i = 0; i <= 620; i++) {
    const p = catmull(PATH_POINTS, i / 620);
    const r = 20 + Math.sin(i * 0.15) * 2.5 + rng.float(-2, 2);
    ctx.fillStyle = '#6b5236';
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Dirt body.
  for (let i = 0; i <= 620; i++) {
    const p = catmull(PATH_POINTS, i / 620);
    const r = 17 + Math.sin(i * 0.15) * 2.5 + rng.float(-2, 2);
    ctx.fillStyle = rng.chance(0.5) ? '#8a6c47' : '#806241';
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Muddy patches and wheel ruts.
  for (let i = 0; i < 42; i++) {
    const p = catmull(PATH_POINTS, rng.float(0, 1));
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = rng.chance(0.5) ? '#6d5638' : '#96784f';
    ctx.beginPath();
    ctx.ellipse(p.x + rng.float(-8, 8), p.y + rng.float(-5, 5), rng.float(4, 13), rng.float(2, 5), 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const side of [-6.5, 6.5]) {
    for (let i = 0; i <= 480; i++) {
      if (i % 5 > 2) continue;
      const t = i / 480;
      const p = catmull(PATH_POINTS, t);
      const p2 = catmull(PATH_POINTS, Math.min(1, t + 0.004));
      const dx = p2.x - p.x;
      const dy = p2.y - p.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      ctx.fillStyle = 'rgba(84, 62, 40, 0.45)';
      ctx.fillRect(Math.round(p.x + nx * side), Math.round(p.y + ny * side), 2, 1);
    }
  }

  // Scattered grit and pebbles.
  for (let i = 0; i < 1700; i++) {
    const p = catmull(PATH_POINTS, rng.float(0, 1));
    const a = rng.float(0, Math.PI * 2);
    const d = Math.sqrt(rng.float(0, 1)) * 18;
    const x = Math.round(p.x + Math.cos(a) * d);
    const y = Math.round(p.y + Math.sin(a) * d);
    const c = rng.pick(['#96774f', '#755a3b', '#a3835a', '#6a5134', '#5c4a35', '#b09368']);
    ctx.fillStyle = c;
    ctx.fillRect(x, y, rng.int(1, 3), 1);
  }
  // Grass creeping over the edges.
  for (let i = 0; i < 1000; i++) {
    const p = catmull(PATH_POINTS, rng.float(0, 1));
    const a = rng.float(0, Math.PI * 2);
    const d = 15 + rng.float(0, 9);
    const x = Math.round(p.x + Math.cos(a) * d);
    const y = Math.round(p.y + Math.sin(a) * d);
    ctx.fillStyle = rng.chance(0.5) ? '#4f7b3c' : '#3f6633';
    ctx.fillRect(x, y, 3, 1);
    if (rng.chance(0.35)) ctx.fillRect(x + 1, y - 1, 1, 2);
    if (rng.chance(0.12)) ctx.fillRect(x, y - 2, 1, 3);
  }
  // Little clumps of wildflowers along the verge.
  for (let i = 0; i < 90; i++) {
    const p = catmull(PATH_POINTS, rng.float(0, 1));
    const a = rng.float(0, Math.PI * 2);
    const d = 22 + rng.float(0, 16);
    const x = p.x + Math.cos(a) * d;
    const y = p.y + Math.sin(a) * d;
    for (let j = 0; j < 3; j++) {
      ctx.fillStyle = rng.pick(['#e8d98f', '#e7e6cc', '#c7b0e2']);
      ctx.fillRect(Math.round(x + rng.float(-3, 3)), Math.round(y + rng.float(-2, 2)), 2, 2);
    }
  }
}

function drawCamps(ctx: CanvasRenderingContext2D, rng: Rng): void {
  const camps = [
    { x: 250, y: 660, rx: 105, ry: 80 },
    { x: 1630, y: 620, rx: 130, ry: 92 },
  ];
  for (const camp of camps) {
    for (let i = 0; i < 42; i++) {
      const a = rng.float(0, Math.PI * 2);
      const d = Math.sqrt(rng.float(0, 1));
      ctx.globalAlpha = 0.13 + rng.float(0, 0.1);
      ctx.fillStyle = rng.chance(0.5) ? '#7d6341' : '#8b7049';
      ctx.beginPath();
      ctx.ellipse(camp.x + Math.cos(a) * d * camp.rx, camp.y + Math.sin(a) * d * camp.ry, 24, 16, rng.float(0, 3), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Trampled centre.
    for (let i = 0; i < 500; i++) {
      const a = rng.float(0, Math.PI * 2);
      const d = Math.sqrt(rng.float(0, 1));
      const x = Math.round(camp.x + Math.cos(a) * d * camp.rx * 0.9);
      const y = Math.round(camp.y + Math.sin(a) * d * camp.ry * 0.9);
      ctx.fillStyle = rng.pick(['#846b47', '#745c3d', '#90764e', '#6d563a']);
      ctx.fillRect(x, y, rng.int(1, 3), 1);
    }
  }
}

function scatterDetails(ctx: CanvasRenderingContext2D, rng: Rng, w: number, h: number): void {
  // Grass tufts.
  for (let i = 0; i < 3400; i++) {
    const x = rng.int(20, w - 20);
    const y = rng.int(20, h - 20);
    const c = rng.pick(['#5d8c49', '#3a612f', '#6b9b53', '#456f37', '#335a2c', '#7aa860']);
    ctx.fillStyle = c;
    ctx.fillRect(x, y, 3, 1);
    ctx.fillRect(x + 1, y - 1, 1, 2);
    if (rng.chance(0.45)) ctx.fillRect(x + 2, y - 2, 1, 2);
    if (rng.chance(0.2)) ctx.fillRect(x, y - 2, 1, 2);
  }
  // Clover clusters.
  for (let i = 0; i < 240; i++) {
    const cx = rng.int(25, w - 25);
    const cy = rng.int(25, h - 25);
    for (let j = 0; j < 6; j++) {
      const x = cx + Math.round(rng.float(-7, 7));
      const y = cy + Math.round(rng.float(-4, 4));
      ctx.fillStyle = rng.pick(['#6c9b54', '#7cab60', '#5f8d4b']);
      ctx.fillRect(x, y, 1, 1);
      ctx.fillRect(x + 1, y + 1, 1, 1);
    }
  }
  // Wildflower dots: small, muted accents rather than bright confetti.
  for (let i = 0; i < 440; i++) {
    const x = rng.int(25, w - 25);
    const y = rng.int(25, h - 25);
    const c = rng.pick(['#cfd4a6', '#d8c283', '#b9accb', '#e0e2c2']);
    ctx.fillStyle = c;
    if (rng.chance(0.62)) {
      ctx.fillRect(x, y, 1, 1);
      if (rng.chance(0.4)) ctx.fillRect(x + 1, y, 1, 1);
    } else {
      ctx.fillRect(x, y, 2, 1);
    }
    if (rng.chance(0.5)) {
      ctx.fillStyle = 'rgba(70,92,48,0.55)';
      ctx.fillRect(x, y + 1, 1, 1);
    }
  }
  // Small stones.
  for (let i = 0; i < 210; i++) {
    const x = rng.int(20, w - 20);
    const y = rng.int(20, h - 20);
    ctx.fillStyle = '#8a8f94';
    ctx.fillRect(x, y, 2, 1);
    ctx.fillStyle = '#5c6268';
    ctx.fillRect(x, y + 1, 3, 1);
  }
}

function drawBorder(ctx: CanvasRenderingContext2D, rng: Rng, w: number, h: number): void {
  const band = 44;
  const edge = (x: number, y: number, ww: number, hh: number) => {
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = '#2f4a29';
    ctx.fillRect(x, y, ww, hh);
    ctx.globalAlpha = 1;
  };
  edge(0, 0, w, band);
  edge(0, h - band, w, band);
  edge(0, 0, band, h);
  edge(w - band, 0, band, h);
  // Rocky/earthy fringe.
  for (let i = 0; i < 800; i++) {
    let x = 0;
    let y = 0;
    const side = rng.int(0, 3);
    if (side === 0) {
      x = rng.int(0, w);
      y = rng.int(0, band);
    } else if (side === 1) {
      x = rng.int(0, w);
      y = h - rng.int(0, band);
    } else if (side === 2) {
      x = rng.int(0, band);
      y = rng.int(0, h);
    } else {
      x = w - rng.int(0, band);
      y = rng.int(0, h);
    }
    ctx.fillStyle = rng.pick(['#2a4224', '#3a5730', '#4a5a35', '#5b5f45', '#6b6a52']);
    ctx.fillRect(x, y, rng.int(2, 5), rng.int(1, 3));
  }
}

function addDecor(
  decor: Decor[],
  kind: DecorKind,
  x: number,
  y: number,
  variant = 0,
  shadow = 0,
  flip = false,
): void {
  decor.push({ kind, x, y, variant, shadow, flip });
}

function buildDecor(rng: Rng): { decor: Decor[]; fires: Campfire[] } {
  const decor: Decor[] = [];
  const fires: Campfire[] = [];

  // Forest border.
  const treeKinds: DecorKind[] = ['pine', 'pine', 'oak', 'pine', 'bush'];
  for (let x = 10; x < 1800; x += rng.int(34, 74)) {
    addDecor(decor, rng.pick(treeKinds), x + rng.int(-8, 8), rng.int(48, 108), rng.int(0, 2), 13, rng.chance(0.5));
  }
  for (let x = 0; x < 1800; x += rng.int(34, 78)) {
    addDecor(decor, rng.pick(treeKinds), x + rng.int(-8, 8), rng.int(1010, 1080), rng.int(0, 2), 13, rng.chance(0.5));
  }
  for (let y = 130; y < 1000; y += rng.int(46, 96)) {
    if (y > 520 && y < 810) continue; // keep the left camp approach open
    addDecor(decor, rng.pick(treeKinds), rng.int(14, 78), y, rng.int(0, 2), 13, rng.chance(0.5));
  }
  for (let y = 130; y < 1000; y += rng.int(46, 96)) {
    if (y > 450 && y < 760) continue; // enemy camp approach
    addDecor(decor, rng.pick(treeKinds), rng.int(1718, 1786), y, rng.int(0, 2), 13, rng.chance(0.5));
  }

  // Lone landmarks.
  addDecor(decor, 'oak', 742, 320, 0, 14, false);
  addDecor(decor, 'pine', 668, 376, 1, 11, true);
  addDecor(decor, 'oak', 690, 920, 1, 14, true);
  addDecor(decor, 'pine', 1230, 940, 0, 11, false);
  addDecor(decor, 'bush', 585, 486, 1, 0, false);
  addDecor(decor, 'bush', 1030, 905, 0, 0, false);
  addDecor(decor, 'bush', 430, 360, 2, 0, false);
  addDecor(decor, 'bush', 1490, 350, 1, 0, true);
  addDecor(decor, 'stump', 795, 355, 0, 0, false);
  addDecor(decor, 'stump', 1210, 900, 0, 0, false);

  // Rocks.
  const rocks: Array<[number, number]> = [
    [870, 382],
    [1320, 372],
    [1010, 970],
    [1440, 860],
    [470, 430],
    [330, 880],
    [1150, 300],
    [1550, 900],
    [600, 745],
  ];
  for (const [x, y] of rocks) addDecor(decor, 'rock', x, y, rng.int(0, 2), 6, rng.chance(0.5));

  // Ruined watchtower in the north field.
  addDecor(decor, 'ruin', 930, 292, 0, 18, false);
  addDecor(decor, 'rock', 888, 310, 0, 4, false);
  addDecor(decor, 'rock', 982, 322, 1, 4, true);

  // Blue camp.
  addDecor(decor, 'tentBlue', 205, 600, 0, 22, false);
  addDecor(decor, 'tentBlue', 312, 722, 0, 22, true);
  addDecor(decor, 'bannerBlue', 138, 654, 0, 4, false);
  addDecor(decor, 'bannerBlue', 348, 606, 0, 4, true);
  addDecor(decor, 'crate', 292, 646, 0, 3, false);
  addDecor(decor, 'barrel', 308, 658, 0, 3, false);
  addDecor(decor, 'barrel', 280, 676, 0, 3, false);
  addDecor(decor, 'crate', 176, 700, 0, 3, false);
  fires.push({ x: 250, y: 660, phase: 0.4 });

  // Red camp.
  addDecor(decor, 'tentRed', 1665, 520, 0, 22, false);
  addDecor(decor, 'tentRed', 1700, 702, 0, 22, true);
  addDecor(decor, 'tentRed', 1570, 470, 0, 20, false);
  addDecor(decor, 'bannerRed', 1730, 602, 0, 4, false);
  addDecor(decor, 'bannerRed', 1608, 760, 0, 4, true);
  addDecor(decor, 'crate', 1612, 672, 0, 3, false);
  addDecor(decor, 'barrel', 1628, 686, 0, 3, false);
  addDecor(decor, 'crate', 1704, 630, 0, 3, false);
  fires.push({ x: 1630, y: 620, phase: 1.7 });

  // Small forward picket for the red camp.
  addDecor(decor, 'bannerRed', 1480, 812, 0, 4, false);
  addDecor(decor, 'crate', 1500, 824, 0, 3, true);

  return { decor, fires };
}

export function buildWorld(): World {
  const width = 1800;
  const height = 1100;
  const terrain = canvasOf(width, height);
  const ctx = terrain.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const rng = new Rng(20240517);

  ground(ctx, rng, width, height);
  scatterDetails(ctx, rng, width, height);
  drawCamps(ctx, rng);
  drawPath(ctx, rng);
  drawBorder(ctx, rng, width, height);

  // A few fallen-spear scratches and old shield scuffs near the road.
  ctx.globalAlpha = 0.5;
  for (let i = 0; i < 16; i++) {
    const p = catmull(PATH_POINTS, rng.float(0.2, 0.8));
    const x = p.x + rng.float(-55, 55);
    const y = p.y + rng.float(-45, 45);
    ctx.fillStyle = '#6b5236';
    ctx.fillRect(x, y, rng.int(2, 5), 1);
  }
  ctx.globalAlpha = 1;

  const { decor, fires } = buildDecor(rng);

  const minimap = canvasOf(184, 112);
  const mctx = minimap.getContext('2d')!;
  mctx.imageSmoothingEnabled = true;
  mctx.drawImage(terrain, 0, 0, 184, 112);
  mctx.fillStyle = 'rgba(8, 12, 10, 0.18)';
  mctx.fillRect(0, 0, 184, 112);

  return {
    width,
    height,
    minX: 74,
    minY: 96,
    maxX: width - 74,
    maxY: height - 92,
    terrain,
    minimap,
    decor,
    fires,
    start: { x: 640, y: 646 },
  };
}
