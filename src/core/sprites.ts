import { Rng } from './rng';
import { TEAM_PALETTE, type Team, type UnitKind } from './types';

export const SPRITE_W = 28;
export const SPRITE_H = 28;
export const SPRITE_CX = 14;
export const SPRITE_FEET = 25;

const OUTLINE = '#181322';
const SKIN = '#e3a86f';
const SKIN_SH = '#b2764a';
const STEEL = '#b9c3d6';
const STEEL_L = '#eef3fb';
const STEEL_D = '#707d94';
const STEEL_XD = '#4b5568';
const WOOD = '#7b4c2a';
const WOOD_D = '#4c2d19';
const WOOD_L = '#a06b3d';
const LEATHER = '#5a3b26';
const BOOT = '#392a23';
const GOLD = '#e8c45c';
const GOLD_D = '#a67c2b';
const CLOTH = '#3c4a63';
const CLOTH_L = '#4e5e7a';

type Ctx = CanvasRenderingContext2D;

function canvasOf(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function rect(ctx: Ctx, x: number, y: number, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function px(ctx: Ctx, x: number, y: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
}

/** Chunky Bresenham line, perfect for pixel weapons. */
function line(
  ctx: Ctx,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: string,
  thickness = 1,
): void {
  x0 = Math.round(x0);
  y0 = Math.round(y0);
  x1 = Math.round(x1);
  y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  for (let guard = 0; guard < 200; guard++) {
    rect(ctx, x0, y0, thickness, thickness, color);
    if (x0 === x1 && y0 === y1) break;
    const e2 = err * 2;
    if (e2 > -dy) {
      err -= dy;
      x0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      y0 += sy;
    }
  }
}

function addOutline(src: HTMLCanvasElement, color = OUTLINE): HTMLCanvasElement {
  const w = src.width;
  const h = src.height;
  const out = canvasOf(w, h);
  const ctx = out.getContext('2d')!;
  ctx.drawImage(src, 0, 0);
  const img = ctx.getImageData(0, 0, w, h);
  const data = img.data;
  const copy = new Uint8ClampedArray(data);
  const rgb = [parseInt(color.slice(1, 3), 16), parseInt(color.slice(3, 5), 16), parseInt(color.slice(5, 7), 16)];
  const at = (x: number, y: number) => (y * w + x) * 4;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = at(x, y);
      if (copy[i + 3] > 40) continue;
      let touches = false;
      if (x > 0 && copy[at(x - 1, y) + 3] > 120) touches = true;
      if (!touches && x < w - 1 && copy[at(x + 1, y) + 3] > 120) touches = true;
      if (!touches && y > 0 && copy[at(x, y - 1) + 3] > 120) touches = true;
      if (!touches && y < h - 1 && copy[at(x, y + 1) + 3] > 120) touches = true;
      if (!touches) continue;
      data[i] = rgb[0];
      data[i + 1] = rgb[1];
      data[i + 2] = rgb[2];
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

function makeFlash(src: HTMLCanvasElement): HTMLCanvasElement {
  const c = canvasOf(src.width, src.height);
  const ctx = c.getContext('2d')!;
  ctx.drawImage(src, 0, 0);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = '#fff8ec';
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}

/* ------------------------------------------------------------------ */
/* Unit art                                                            */
/* ------------------------------------------------------------------ */

function roundShield(ctx: Ctx, cx: number, cy: number, team: Team): void {
  const pal = TEAM_PALETTE[team];
  const rows = [
    [-4, 3],
    [-3, 5],
    [-2, 7],
    [-1, 7],
    [0, 7],
    [1, 7],
    [2, 5],
    [3, 3],
  ];
  for (const [dy, w] of rows) {
    rect(ctx, cx - Math.floor(w / 2), cy + dy, w, 1, pal.dark);
  }
  for (const [dy, w] of rows.slice(1, 7)) {
    rect(ctx, cx - Math.floor(w / 2) + 1, cy + dy, w - 2, 1, pal.main);
  }
  rect(ctx, cx - 2, cy - 2, 3, 1, pal.light);
  rect(ctx, cx - 1, cy - 1, 2, 2, STEEL_D);
  rect(ctx, cx, cy - 1, 1, 1, STEEL_L);
  rect(ctx, cx - 2, cy + 2, 4, 1, pal.dark);
}

function kiteShield(ctx: Ctx, x: number, y: number, team: Team, big = false): void {
  const pal = TEAM_PALETTE[team];
  const h = big ? 9 : 8;
  for (let i = 0; i < h; i++) {
    const shrink = i > h - 4 ? h - i - 1 : 0;
    const w = (big ? 7 : 6) - shrink;
    rect(ctx, x + Math.floor((big ? 7 : 6) / 2) - Math.floor(w / 2), y + i, w, 1, pal.dark);
    if (w > 2) {
      rect(ctx, x + Math.floor((big ? 7 : 6) / 2) - Math.floor(w / 2) + 1, y + i, w - 2, 1, pal.main);
    }
  }
  // Cross emblem.
  rect(ctx, x + (big ? 3 : 2), y + 2, 1, 4, GOLD);
  rect(ctx, x + (big ? 1 : 1), y + 3, big ? 5 : 4, 1, GOLD);
  rect(ctx, x, y, 1, 2, STEEL_L);
}

function sword(
  ctx: Ctx,
  handX: number,
  handY: number,
  stage: number,
  big: boolean,
  bob: number,
): void {
  const len = big ? 10 : 8;
  const hx = handX;
  const hy = handY + bob;
  if (stage === 0) {
    // Raised, angled back over the shoulder.
    line(ctx, hx, hy, hx + 3, hy - len + 3, STEEL_D, 2);
    line(ctx, hx + 1, hy - 1, hx + 4, hy - len + 3, STEEL_L, 1);
    rect(ctx, hx - 1, hy - 1, 3, 2, GOLD);
    rect(ctx, hx + 1, hy - 2, 1, 1, GOLD_D);
    rect(ctx, hx - 1, hy + 1, 2, 3, LEATHER);
  } else if (stage === 1) {
    // Overhead windup.
    line(ctx, hx, hy, hx - 2, hy - len, STEEL_D, 2);
    line(ctx, hx - 1, hy - 1, hx - 3, hy - len, STEEL_L, 1);
    rect(ctx, hx - 3, hy - 2, 4, 2, GOLD);
    rect(ctx, hx, hy + 1, 2, 3, LEATHER);
  } else if (stage === 2) {
    // Horizontal strike.
    line(ctx, hx + 1, hy - 1, hx + len + 2, hy - 2, STEEL_D, 2);
    line(ctx, hx + 2, hy - 2, hx + len + 2, hy - 3, STEEL_L, 1);
    rect(ctx, hx - 1, hy - 2, 2, 4, GOLD);
    rect(ctx, hx + 1, hy + 1, 2, 2, LEATHER);
  } else {
    // Recover, blade down.
    line(ctx, hx, hy, hx + len - 2, hy + 4, STEEL_D, 2);
    line(ctx, hx + 1, hy + 1, hx + len - 2, hy + 4, STEEL_L, 1);
    rect(ctx, hx - 1, hy - 1, 3, 2, GOLD);
    rect(ctx, hx + 1, hy + 1, 2, 2, LEATHER);
  }
}

function militiaFrame(ctx: Ctx, team: Team, frame: number): void {
  const pal = TEAM_PALETTE[team];
  const walk = frame >= 1 && frame <= 4 ? frame : 0;
  const legShift = [0, 1, 0, -1, 0][walk];
  const bob = walk === 2 || walk === 4 ? -1 : 0;
  const atk = frame >= 5 ? frame - 5 : -1;
  const lean = atk === 2 ? 1 : 0;
  const t = frame >= 5 ? (atk === 0 ? 1 : atk === 1 ? 2 : 3) : 0;

  // Back leg + boot.
  rect(ctx, 9 + legShift, 18 + bob, 3, 5, CLOTH);
  rect(ctx, 8 + legShift, 23 + bob, 4, 2, BOOT);
  // Front leg.
  rect(ctx, 13 - legShift, 18 + bob, 3, 5, CLOTH_L);
  rect(ctx, 12 - legShift, 23 + bob, 4, 2, BOOT);

  // Torso.
  rect(ctx, 9 + lean, 11 + bob, 7, 7, pal.main);
  rect(ctx, 9 + lean, 11 + bob, 2, 7, pal.dark);
  rect(ctx, 15 + lean, 11 + bob, 1, 6, pal.light);
  rect(ctx, 9 + lean, 12 + bob, 7, 1, pal.light);
  // Belt.
  rect(ctx, 9 + lean, 16 + bob, 7, 2, LEATHER);
  rect(ctx, 12 + lean, 16 + bob, 2, 2, GOLD);
  // Back arm.
  rect(ctx, 8 + lean, 12 + bob, 2, 4, pal.dark);
  rect(ctx, 8 + lean, 16 + bob, 2, 1, SKIN_SH);

  // Head + kettle helm.
  rect(ctx, 11 + lean, 6 + bob, 5, 5, SKIN);
  rect(ctx, 11 + lean, 10 + bob, 4, 1, SKIN_SH);
  px(ctx, 15 + lean, 8 + bob, OUTLINE);
  px(ctx, 11 + lean, 9 + bob, SKIN_SH);
  rect(ctx, 10 + lean, 4 + bob, 7, 2, STEEL);
  rect(ctx, 11 + lean, 3 + bob, 5, 1, STEEL_L);
  rect(ctx, 10 + lean, 6 + bob, 8, 1, STEEL_D);
  rect(ctx, 15 + lean, 7 + bob, 1, 2, STEEL_D);
  rect(ctx, 10 + lean, 11 + bob, 6, 1, pal.light);

  // Shield on the leading arm.
  roundShield(ctx, 7 + lean, 14 + bob, team);

  // Sword arm + weapon.
  rect(ctx, 16 + lean, 12 + bob, 2, 3, SKIN);
  rect(ctx, 16 + lean, 12 + bob, 2, 1, pal.light);
  sword(ctx, 18 + lean, 13, t, false, bob);
}

function spearFrame(ctx: Ctx, team: Team, frame: number): void {
  const pal = TEAM_PALETTE[team];
  const walk = frame >= 1 && frame <= 4 ? frame : 0;
  const legShift = [0, 1, 0, -1, 0][walk];
  const bob = walk === 2 || walk === 4 ? -1 : 0;
  const atk = frame >= 5 ? frame - 5 : -1;
  const lean = atk === 1 ? 1 : 0;

  // Spear shaft behind the body.
  if (atk === 0) {
    line(ctx, 3, 16, 17, 13, WOOD, 1);
    line(ctx, 1, 16, 5, 16, STEEL, 2);
    rect(ctx, 16, 12, 2, 2, pal.main);
  } else if (atk === 1) {
    line(ctx, 5, 12, 24, 11, WOOD, 1);
    line(ctx, 22, 10, 26, 11, STEEL_L, 1);
    line(ctx, 23, 11, 26, 11, STEEL, 1);
    rect(ctx, 22, 12, 2, 2, pal.main);
  } else if (atk === 2) {
    line(ctx, 8, 20, 21, 8, WOOD, 1);
    line(ctx, 20, 5, 22, 9, STEEL, 1);
    rect(ctx, 19, 8, 2, 2, pal.main);
  } else {
    line(ctx, 8, 23, 20, 5, WOOD, 1);
    line(ctx, 9, 22, 19, 6, WOOD_L, 1);
    line(ctx, 19, 2, 21, 7, STEEL, 2);
    rect(ctx, 20, 1, 1, 1, STEEL_L);
    rect(ctx, 17, 7, 2, 2, pal.main);
    rect(ctx, 16, 8, 2, 1, pal.dark);
  }

  // Legs.
  rect(ctx, 10 + legShift, 18 + bob, 3, 5, CLOTH);
  rect(ctx, 9 + legShift, 23 + bob, 4, 2, BOOT);
  rect(ctx, 13 - legShift, 18 + bob, 2, 5, CLOTH_L);
  rect(ctx, 12 - legShift, 23 + bob, 4, 2, BOOT);

  // Torso (slimmer, padded jacket).
  rect(ctx, 10 + lean, 11 + bob, 6, 7, pal.main);
  rect(ctx, 10 + lean, 11 + bob, 2, 7, pal.dark);
  rect(ctx, 15 + lean, 11 + bob, 1, 6, pal.light);
  rect(ctx, 10 + lean, 16 + bob, 6, 1, LEATHER);
  rect(ctx, 12 + lean, 16 + bob, 2, 1, GOLD);
  // Shoulder cape.
  rect(ctx, 9 + lean, 11 + bob, 2, 3, pal.dark);
  rect(ctx, 15 + lean, 11 + bob, 2, 2, pal.light);

  // Head + leather cap.
  rect(ctx, 11 + lean, 6 + bob, 5, 5, SKIN);
  rect(ctx, 11 + lean, 10 + bob, 4, 1, SKIN_SH);
  px(ctx, 15 + lean, 8 + bob, OUTLINE);
  rect(ctx, 10 + lean, 4 + bob, 7, 2, LEATHER);
  rect(ctx, 11 + lean, 3 + bob, 5, 1, '#77512f');
  rect(ctx, 10 + lean, 6 + bob, 7, 1, pal.dark);
  rect(ctx, 14 + lean, 7 + bob, 1, 2, LEATHER);

  // Small shield.
  kiteShield(ctx, 6 + lean, 11 + bob, team);

  // Grip hand on shaft.
  rect(ctx, 14 + lean, 13 + bob, 2, 2, SKIN);
  rect(ctx, 14 + lean, 15 + bob, 2, 1, SKIN_SH);
}

function knightFrame(ctx: Ctx, team: Team, frame: number): void {
  const pal = TEAM_PALETTE[team];
  const walk = frame >= 1 && frame <= 4 ? frame : 0;
  const legShift = [0, 1, 0, -1, 0][walk];
  const bob = walk === 2 || walk === 4 ? -1 : 0;
  const atk = frame >= 5 ? frame - 5 : -1;
  const lean = atk === 2 ? 1 : 0;
  const stage = atk === -1 ? 0 : atk === 0 ? 1 : atk === 1 ? 2 : 3;

  // Cape behind.
  for (let i = 0; i < 12; i++) {
    const w = i < 3 ? 3 : 4;
    rect(ctx, 7 - Math.floor(i / 5) + lean, 10 + i + bob, w, 1, i % 3 === 2 ? pal.dark : '#4a1c22');
  }
  rect(ctx, 6 + lean, 21 + bob, 3, 1, pal.dark);

  // Legs (armoured).
  rect(ctx, 9 + legShift, 17 + bob, 4, 6, STEEL_D);
  rect(ctx, 9 + legShift, 18 + bob, 2, 4, STEEL);
  rect(ctx, 8 + legShift, 23 + bob, 5, 2, STEEL_XD);
  rect(ctx, 13 - legShift, 17 + bob, 4, 6, STEEL_D);
  rect(ctx, 13 - legShift, 18 + bob, 2, 4, STEEL);
  rect(ctx, 12 - legShift, 23 + bob, 5, 2, STEEL_XD);

  // Breastplate.
  rect(ctx, 8 + lean, 10 + bob, 9, 8, STEEL);
  rect(ctx, 8 + lean, 10 + bob, 2, 8, STEEL_D);
  rect(ctx, 16 + lean, 10 + bob, 1, 7, STEEL_L);
  rect(ctx, 11 + lean, 10 + bob, 3, 8, pal.main);
  rect(ctx, 11 + lean, 10 + bob, 3, 1, pal.light);
  rect(ctx, 8 + lean, 17 + bob, 9, 2, STEEL_D);
  rect(ctx, 11 + lean, 17 + bob, 3, 2, GOLD_D);
  // Pauldrons.
  rect(ctx, 6 + lean, 9 + bob, 4, 3, pal.main);
  rect(ctx, 6 + lean, 9 + bob, 4, 1, pal.light);
  rect(ctx, 6 + lean, 11 + bob, 4, 1, pal.dark);
  rect(ctx, 15 + lean, 9 + bob, 4, 3, pal.main);
  rect(ctx, 15 + lean, 9 + bob, 4, 1, pal.light);
  rect(ctx, 15 + lean, 11 + bob, 4, 1, pal.dark);

  // Great helm.
  rect(ctx, 10 + lean, 3 + bob, 7, 7, STEEL);
  rect(ctx, 10 + lean, 3 + bob, 7, 1, STEEL_L);
  rect(ctx, 10 + lean, 9 + bob, 7, 1, STEEL_D);
  rect(ctx, 12 + lean, 6 + bob, 5, 1, STEEL_XD);
  rect(ctx, 12 + lean, 7 + bob, 4, 1, '#1d2430');
  rect(ctx, 13 + lean, 4 + bob, 1, 1, STEEL_L);
  // Plume.
  rect(ctx, 14 + lean, 1 + bob, 3, 2, pal.main);
  rect(ctx, 16 + lean, 0 + bob, 2, 2, pal.light);
  rect(ctx, 17 + lean, 2 + bob, 1, 2, pal.dark);

  // Kite shield.
  kiteShield(ctx, 3 + lean, 10 + bob, team, true);
  rect(ctx, 4 + lean, 12 + bob, 1, 1, GOLD);
  rect(ctx, 6 + lean, 12 + bob, 1, 1, GOLD);

  // Sword arm.
  rect(ctx, 17 + lean, 12 + bob, 2, 3, STEEL_D);
  rect(ctx, 17 + lean, 12 + bob, 2, 1, pal.light);
  rect(ctx, 18 + lean, 14 + bob, 1, 2, SKIN_SH);
  sword(ctx, 19 + lean, 13, stage, true, bob);
}

function renderUnitFrame(kind: UnitKind, team: Team, frame: number): HTMLCanvasElement {
  const c = canvasOf(SPRITE_W, SPRITE_H);
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  if (kind === 'militia') militiaFrame(ctx, team, frame);
  else if (kind === 'spear') spearFrame(ctx, team, frame);
  else knightFrame(ctx, team, frame);
  return addOutline(c);
}

/* ------------------------------------------------------------------ */
/* Decor art                                                           */
/* ------------------------------------------------------------------ */

function pineTree(rng: Rng): HTMLCanvasElement {
  const w = 32;
  const h = 44;
  const c = canvasOf(w, h);
  const ctx = c.getContext('2d')!;
  // Trunk.
  rect(ctx, 14, 32, 4, 10, WOOD_D);
  rect(ctx, 15, 32, 2, 9, WOOD);
  rect(ctx, 14, 39, 5, 2, WOOD_D);
  // Foliage: three stacked triangular tiers with jagged edges.
  const greens = ['#2c5b33', '#356b3b', '#417b43', '#4d8b4c'];
  const tiers = [
    { top: 2, bottom: 18, half: 14 },
    { top: 10, bottom: 28, half: 15 },
    { top: 19, bottom: 35, half: 16 },
  ];
  for (const tier of tiers) {
    for (let y = tier.top; y <= tier.bottom; y++) {
      const t = (y - tier.top) / (tier.bottom - tier.top);
      const half = Math.max(2, Math.round(1 + t * tier.half));
      const jitter = rng.chance(0.14) ? 1 : 0;
      rect(ctx, 16 - half, y, half * 2, 1, greens[y < tier.top + 4 ? 2 : 1]);
      if (half > 4) {
        rect(ctx, 16 - half + 1, y, 2, 1, greens[3]);
        rect(ctx, 16 + half - 2, y, 2, 1, greens[0]);
      }
      if (jitter) px(ctx, 16 + half + 1, y, greens[0]);
    }
  }
  // Highlights.
  for (let i = 0; i < 12; i++) {
    const x = 7 + rng.int(0, 8);
    const y = 5 + rng.int(0, 24);
    px(ctx, x, y, '#6aa15c');
  }
  rect(ctx, 15, 36, 3, 2, WOOD_D);
  return addOutline(c);
}

function oakTree(rng: Rng): HTMLCanvasElement {
  const w = 40;
  const h = 38;
  const c = canvasOf(w, h);
  const ctx = c.getContext('2d')!;
  rect(ctx, 17, 24, 5, 12, WOOD_D);
  rect(ctx, 18, 24, 3, 11, WOOD);
  rect(ctx, 17, 32, 6, 2, WOOD_D);
  rect(ctx, 15, 34, 4, 2, WOOD_D);
  rect(ctx, 23, 34, 3, 2, WOOD_D);
  const blobs = [
    [20, 14, 12, 10],
    [12, 17, 9, 8],
    [29, 17, 9, 8],
    [20, 8, 9, 6],
    [14, 11, 7, 6],
    [27, 11, 7, 6],
  ];
  for (const [bx, by, bw, bh] of blobs) {
    for (let y = 0; y < bh; y++) {
      const inset = Math.round(Math.sin((y / bh) * Math.PI) * 2);
      rect(ctx, bx - bw / 2 + inset, by - bh / 2 + y, bw - inset * 2, 1, y < bh / 2 ? '#3f7b42' : '#356b3b');
    }
  }
  for (let i = 0; i < 30; i++) {
    const x = 8 + rng.int(0, 24);
    const y = 4 + rng.int(0, 18);
    px(ctx, x, y, rng.chance(0.5) ? '#5d9a52' : '#2b5a30');
  }
  rect(ctx, 18, 25, 3, 1, '#5d9a52');
  return addOutline(c);
}

function bush(rng: Rng): HTMLCanvasElement {
  const c = canvasOf(24, 17);
  const ctx = c.getContext('2d')!;
  const clumps = [
    { x: 8, base: 14, w: 10, h: 8, dark: '#2f5a30', mid: '#3d703b', light: '#568c49' },
    { x: 14, base: 13, w: 12, h: 10, dark: '#2c542c', mid: '#396938', light: '#4f8444' },
    { x: 19, base: 14, w: 8, h: 7, dark: '#315c31', mid: '#40733d', light: '#5a914b' },
  ];
  for (const b of clumps) {
    for (let y = 0; y < b.h; y++) {
      const t = (y + 1) / (b.h + 1);
      const half = Math.max(1, Math.round(Math.sin(t * Math.PI) * (b.w / 2)));
      const yy = b.base - b.h + y;
      ctx.fillStyle = b.dark;
      ctx.fillRect(b.x - half, yy, half * 2, 1);
      if (half > 1) {
        ctx.fillStyle = b.mid;
        ctx.fillRect(b.x - half + 1, yy, half * 2 - 2, 1);
      }
      if (half > 2 && y < b.h - 2) {
        ctx.fillStyle = b.light;
        ctx.fillRect(b.x - half + 2, yy, Math.max(1, Math.floor(half * 0.7)), 1);
      }
    }
  }
  ctx.fillStyle = '#223f24';
  ctx.fillRect(4, 14, 17, 2);
  for (let i = 0; i < 8; i++) {
    const x = 4 + rng.int(0, 16);
    const y = 6 + rng.int(0, 7);
    ctx.fillStyle = rng.chance(0.5) ? '#6aa258' : '#335f32';
    ctx.fillRect(x, y, 1, 1);
  }
  ctx.fillStyle = '#d9c45c';
  ctx.fillRect(12, 9, 1, 1);
  ctx.fillRect(18, 11, 1, 1);
  return addOutline(c);
}

function rock(rng: Rng): HTMLCanvasElement {
  const c = canvasOf(20, 15);
  const ctx = c.getContext('2d')!;
  const cx = 10 + rng.int(-1, 1);
  // Irregular stacked silhouette keeps rocks from reading as boxes.
  const rows: Array<[number, number, number, string]> = [
    [4, -2, 2, '#a6adb7'],
    [5, -3, 3, '#98a0ab'],
    [6, -4, 4, '#868e9a'],
    [7, -5, 5, '#79818d'],
    [8, -6, 6, '#6f7783'],
    [9, -6, 6, '#6a727e'],
    [10, -5, 6, '#626a76'],
    [11, -4, 5, '#59616d'],
    [12, -3, 4, '#4d5460'],
  ];
  for (const [y, l, r, color] of rows) {
    const jitterL = rng.chance(0.3) ? 1 : 0;
    const jitterR = rng.chance(0.3) ? 1 : 0;
    rect(ctx, cx + l + jitterL, y, r - l - jitterL - jitterR + 1, 1, color);
  }
  // Lit top-left facet and shaded right face.
  rect(ctx, cx - 4, 6, 3, 1, '#b4bbc4');
  rect(ctx, cx - 5, 7, 3, 2, '#9aa2ad');
  rect(ctx, cx - 5, 9, 2, 1, '#8b939e');
  rect(ctx, cx + 3, 8, 3, 1, '#5b626e');
  rect(ctx, cx + 2, 9, 3, 2, '#545b67');
  // Chips and a hairline crack.
  px(ctx, cx - 2, 6, '#c2c9d1');
  px(ctx, cx + 1, 7, '#6d7480');
  line(ctx, cx + 1, 7, cx - 1, 10, '#4c525d', 1);
  px(ctx, cx - 4, 11, '#8a929c');
  // Moss at the base.
  if (rng.chance(0.7)) px(ctx, cx - 5, 11, '#567a43');
  if (rng.chance(0.5)) px(ctx, cx + 4, 10, '#4c6b3c');
  return addOutline(c);
}

function tent(team: Team): HTMLCanvasElement {
  const w = 56;
  const h = 42;
  const c = canvasOf(w, h);
  const ctx = c.getContext('2d')!;
  const pal = TEAM_PALETTE[team];
  const apex = 27;
  // Ground cloth.
  rect(ctx, 5, 35, 46, 3, '#6b5233');
  // Main triangle.
  for (let y = 6; y <= 36; y++) {
    const t = (y - 6) / 30;
    const half = Math.round(2 + t * 24);
    rect(ctx, apex - half, y, half * 2, 1, y < 18 ? '#d9cfb8' : '#c2b699');
    // Team stripes.
    if (y > 13 && y < 30) {
      rect(ctx, apex - half + 3, y, 4, 1, pal.main);
      rect(ctx, apex + half - 7, y, 4, 1, pal.main);
    }
  }
  // Shaded right side.
  for (let y = 8; y <= 35; y++) {
    const t = (y - 6) / 30;
    const half = Math.round(2 + t * 24);
    rect(ctx, apex + Math.floor(half * 0.35), y, half - Math.floor(half * 0.35), 1, 'rgba(50,40,25,0.18)');
  }
  // Entrance.
  rect(ctx, apex - 7, 22, 14, 14, '#2b241b');
  rect(ctx, apex - 5, 25, 10, 11, '#171410');
  rect(ctx, apex - 8, 21, 16, 2, pal.dark);
  rect(ctx, apex - 2, 24, 4, 12, '#3a3126');
  // Poles and rope.
  rect(ctx, apex - 1, 1, 2, 6, WOOD_D);
  rect(ctx, apex - 3, 2, 6, 2, pal.main);
  rect(ctx, 5, 34, 3, 5, WOOD_D);
  rect(ctx, 48, 34, 3, 5, WOOD_D);
  line(ctx, 7, 7, 7, 35, '#8c7a58', 1);
  line(ctx, 49, 7, 49, 35, '#8c7a58', 1);
  return addOutline(c);
}

function banner(team: Team): HTMLCanvasElement {
  const w = 18;
  const h = 48;
  const c = canvasOf(w, h);
  const ctx = c.getContext('2d')!;
  const pal = TEAM_PALETTE[team];
  rect(ctx, 8, 4, 2, 41, WOOD_D);
  rect(ctx, 9, 4, 1, 41, WOOD);
  rect(ctx, 7, 44, 4, 2, WOOD_D);
  rect(ctx, 8, 1, 2, 3, GOLD);
  rect(ctx, 7, 0, 4, 1, GOLD_D);
  // Flag with a swallowtail.
  for (let y = 4; y < 24; y++) {
    const wdt = y < 20 ? 9 : 9 - (y - 20);
    rect(ctx, 10, y, wdt, 1, y < 6 ? pal.light : pal.main);
  }
  rect(ctx, 10, 8, 6, 2, pal.dark);
  rect(ctx, 10, 12, 7, 1, pal.light);
  rect(ctx, 10, 16, 5, 2, GOLD_D);
  rect(ctx, 13, 14, 3, 2, GOLD);
  return addOutline(c);
}

function ruin(rng: Rng): HTMLCanvasElement {
  const w = 56;
  const h = 46;
  const c = canvasOf(w, h);
  const ctx = c.getContext('2d')!;
  // Broken arch.
  rect(ctx, 6, 24, 14, 18, '#7d828c');
  rect(ctx, 8, 26, 10, 14, '#8f949d');
  rect(ctx, 10, 28, 3, 3, '#6a6f79');
  rect(ctx, 14, 32, 3, 2, '#6a6f79');
  rect(ctx, 36, 14, 13, 28, '#7d828c');
  rect(ctx, 38, 16, 9, 24, '#8f949d');
  rect(ctx, 40, 20, 3, 4, '#6a6f79');
  rect(ctx, 18, 20, 20, 5, '#767b85');
  rect(ctx, 18, 20, 20, 2, '#949aa3');
  // Crumbled top.
  for (let i = 0; i < 4; i++) rect(ctx, 18 + i * 5, 16 - rng.int(0, 3), 4, 5, '#7d828c');
  rect(ctx, 4, 40, 18, 3, '#5d626c');
  rect(ctx, 34, 40, 18, 3, '#5d626c');
  // Moss.
  for (let i = 0; i < 12; i++) px(ctx, 6 + rng.int(0, 44), 30 + rng.int(0, 10), '#567a43');
  return addOutline(c);
}

function crate(): HTMLCanvasElement {
  const c = canvasOf(16, 16);
  const ctx = c.getContext('2d')!;
  rect(ctx, 2, 5, 12, 10, WOOD);
  rect(ctx, 2, 5, 12, 1, WOOD_L);
  rect(ctx, 2, 14, 12, 1, WOOD_D);
  line(ctx, 3, 6, 12, 14, WOOD_D, 1);
  line(ctx, 12, 6, 3, 14, WOOD_D, 1);
  rect(ctx, 2, 8, 12, 1, WOOD_D);
  return addOutline(c);
}

function barrel(): HTMLCanvasElement {
  const c = canvasOf(14, 18);
  const ctx = c.getContext('2d')!;
  rect(ctx, 3, 4, 8, 12, WOOD);
  rect(ctx, 4, 4, 6, 1, WOOD_L);
  rect(ctx, 2, 6, 10, 2, STEEL_D);
  rect(ctx, 2, 12, 10, 2, STEEL_D);
  rect(ctx, 4, 4, 1, 12, WOOD_L);
  rect(ctx, 9, 4, 1, 12, WOOD_D);
  rect(ctx, 3, 15, 8, 1, WOOD_D);
  return addOutline(c);
}

function stump(): HTMLCanvasElement {
  const c = canvasOf(18, 16);
  const ctx = c.getContext('2d')!;
  // Roots.
  rect(ctx, 2, 12, 4, 2, WOOD_D);
  rect(ctx, 12, 12, 4, 2, WOOD_D);
  rect(ctx, 1, 13, 3, 1, '#3a2313');
  rect(ctx, 14, 13, 3, 1, '#3a2313');
  // Trunk body.
  rect(ctx, 5, 6, 8, 7, WOOD);
  rect(ctx, 6, 6, 2, 7, WOOD_L);
  rect(ctx, 10, 6, 2, 7, WOOD_D);
  rect(ctx, 5, 11, 8, 2, '#5c3820');
  // Cut top with growth rings.
  rect(ctx, 5, 4, 8, 3, '#b98f59');
  rect(ctx, 6, 5, 6, 1, '#8a653b');
  rect(ctx, 7, 5, 4, 1, '#cfa872');
  // Moss.
  px(ctx, 5, 10, '#567a43');
  px(ctx, 12, 9, '#567a43');
  return addOutline(c);
}

function signpost(): HTMLCanvasElement {
  const c = canvasOf(26, 32);
  const ctx = c.getContext('2d')!;
  // Post.
  rect(ctx, 12, 8, 3, 20, WOOD);
  rect(ctx, 13, 8, 1, 20, WOOD_L);
  rect(ctx, 12, 28, 3, 1, WOOD_D);
  rect(ctx, 10, 27, 7, 2, '#5b5f45');
  // Left-pointing board.
  rect(ctx, 2, 10, 10, 6, '#9a7446');
  rect(ctx, 2, 10, 10, 1, '#b98f59');
  rect(ctx, 1, 11, 1, 4, '#8a653b');
  rect(ctx, 4, 12, 6, 1, '#5c4227');
  rect(ctx, 4, 14, 4, 1, '#6b4e2e');
  // Right-pointing board.
  rect(ctx, 14, 18, 11, 6, '#8a653b');
  rect(ctx, 14, 18, 11, 1, '#a87f4a');
  rect(ctx, 24, 19, 1, 4, '#6f502e');
  rect(ctx, 16, 20, 6, 1, '#523a22');
  rect(ctx, 16, 22, 4, 1, '#5c4227');
  // Nails.
  rect(ctx, 12, 12, 1, 1, GOLD_D);
  rect(ctx, 13, 20, 1, 1, GOLD_D);
  return addOutline(c);
}

function cart(): HTMLCanvasElement {
  const c = canvasOf(44, 34);
  const ctx = c.getContext('2d')!;
  // Bed.
  rect(ctx, 7, 14, 28, 9, WOOD);
  rect(ctx, 7, 14, 28, 2, WOOD_L);
  rect(ctx, 7, 21, 28, 2, WOOD_D);
  for (let x = 10; x < 34; x += 6) rect(ctx, x, 16, 1, 5, WOOD_D);
  rect(ctx, 6, 12, 30, 3, '#93653b');
  rect(ctx, 6, 12, 30, 1, '#b98f59');
  // Shaft.
  line(ctx, 7, 18, 1, 24, WOOD_D, 2);
  line(ctx, 7, 17, 2, 23, WOOD, 1);
  // Wheels.
  for (const cx of [15, 31]) {
    const cy = 26;
    for (let y = -5; y <= 5; y++) {
      const half = Math.round(Math.sqrt(Math.max(0, 25 - y * y)));
      rect(ctx, cx - half, cy + y, half * 2, 1, '#5a3a22');
    }
    for (let y = -3; y <= 3; y++) {
      const half = Math.round(Math.sqrt(Math.max(0, 9 - y * y)));
      rect(ctx, cx - half, cy + y, half * 2, 1, '#7a4c2a');
    }
    rect(ctx, cx - 1, cy - 4, 2, 8, '#4c2d19');
    rect(ctx, cx - 4, cy - 1, 8, 2, '#4c2d19');
    rect(ctx, cx - 1, cy - 1, 2, 2, STEEL_D);
  }
  // Cargo.
  rect(ctx, 24, 6, 10, 8, '#8a653b');
  rect(ctx, 24, 6, 10, 1, '#a87f4a');
  rect(ctx, 24, 13, 10, 1, '#5c4227');
  line(ctx, 25, 7, 32, 13, '#6b4e2e', 1);
  rect(ctx, 30, 8, 2, 2, '#c9b07a');
  return addOutline(c);
}


export type DecorKind =
  | 'pine'
  | 'oak'
  | 'bush'
  | 'rock'
  | 'tentBlue'
  | 'tentRed'
  | 'bannerBlue'
  | 'bannerRed'
  | 'ruin'
  | 'crate'
  | 'barrel'
  | 'stump';

export interface SpriteAssets {
  units: Record<Team, Record<UnitKind, { frames: HTMLCanvasElement[]; flash: HTMLCanvasElement[] }>>;
  decor: Record<DecorKind, HTMLCanvasElement[]>;
  width: number;
  height: number;
  feet: number;
}

export function buildSpriteAssets(): SpriteAssets {
  const rng = new Rng(4217);
  const teams: Team[] = ['blue', 'red'];
  const kinds: UnitKind[] = ['militia', 'spear', 'knight'];
  const units = {} as SpriteAssets['units'];
  for (const team of teams) {
    units[team] = {} as SpriteAssets['units'][Team];
    for (const kind of kinds) {
      const frames: HTMLCanvasElement[] = [];
      const flash: HTMLCanvasElement[] = [];
      for (let f = 0; f < 8; f++) {
        const sprite = renderUnitFrame(kind, team, f);
        frames.push(sprite);
        flash.push(makeFlash(sprite));
      }
      units[team][kind] = { frames, flash };
    }
  }

  const decor: SpriteAssets['decor'] = {
    pine: [pineTree(rng), pineTree(rng), pineTree(rng)],
    oak: [oakTree(rng), oakTree(rng), oakTree(rng)],
    bush: [bush(rng), bush(rng), bush(rng)],
    rock: [rock(rng), rock(rng), rock(rng)],
    tentBlue: [tent('blue')],
    tentRed: [tent('red')],
    bannerBlue: [banner('blue')],
    bannerRed: [banner('red')],
    ruin: [ruin(rng)],
    crate: [crate()],
    barrel: [barrel()],
    stump: [stump()],
  };

  return { units, decor, width: SPRITE_W, height: SPRITE_H, feet: SPRITE_FEET };
}
