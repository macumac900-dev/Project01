import type { Camera } from './camera';
import type { Decor, World } from './terrain';
import { SPRITE_CX, SPRITE_FEET, SPRITE_W, type SpriteAssets } from './sprites';
import { TEAM_PALETTE, type Team, type UnitKind, type Vec } from './types';
import type { Unit } from './units';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  gravity: number;
  drag: number;
}

export interface Corpse {
  x: number;
  y: number;
  facing: 1 | -1;
  team: Team;
  kind: UnitKind;
  age: number;
}

export interface BloodDecal {
  x: number;
  y: number;
  rx: number;
  ry: number;
  alpha: number;
  age: number;
  color: string;
}

export interface OrderMarker {
  kind: 'move' | 'attack';
  x: number;
  y: number;
  age: number;
  duration: number;
  slots?: Vec[];
  target?: Unit;
  /** Brief order lines from each responding soldier to the new objective. */
  paths?: Array<{ x1: number; y1: number; x2: number; y2: number }>;
}

export interface SelectionBox {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  active: boolean;
}

export interface RenderScene {
  camera: Camera;
  units: Unit[];
  particles: Particle[];
  corpses: Corpse[];
  decals: BloodDecal[];
  markers: OrderMarker[];
  time: number;
  hovered: Unit | null;
  selectionBox: SelectionBox | null;
  selectionCount: number;
}

const shadowCache = { width: 0, height: 0, canvas: null as HTMLCanvasElement | null };

function vignetteCanvas(w: number, h: number): HTMLCanvasElement {
  if (shadowCache.canvas && shadowCache.width === w && shadowCache.height === h) return shadowCache.canvas;
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.floor(w / 2));
  c.height = Math.max(2, Math.floor(h / 2));
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(c.width / 2, c.height / 2, Math.min(c.width, c.height) * 0.36, c.width / 2, c.height / 2, Math.max(c.width, c.height) * 0.72);
  g.addColorStop(0, 'rgba(3, 6, 4, 0)');
  g.addColorStop(1, 'rgba(3, 6, 4, 0.34)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, c.width, c.height);
  shadowCache.canvas = c;
  shadowCache.width = w;
  shadowCache.height = h;
  return c;
}

export class Renderer {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private assets: SpriteAssets;
  private world: World;
  private dpr = 1;
  private screenW = 1280;
  private screenH = 720;

  constructor(canvas: HTMLCanvasElement, assets: SpriteAssets, world: World) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D is unavailable');
    this.ctx = ctx;
    this.assets = assets;
    this.world = world;
  }

  resize(w: number, h: number, dpr: number): void {
    this.screenW = w;
    this.screenH = h;
    this.dpr = Math.min(2, dpr);
    this.canvas.width = Math.max(1, Math.floor(w * this.dpr));
    this.canvas.height = Math.max(1, Math.floor(h * this.dpr));
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
  }

  /** Small idle frame used by the mobile unit cards. */
  unitPortrait(team: Team, kind: UnitKind): HTMLCanvasElement {
    return this.assets.units[team][kind].frames[0];
  }

  render(scene: RenderScene): void {
    const ctx = this.ctx;
    const { camera } = scene;
    const scale = camera.zoom * this.dpr;
    const canvasW = this.canvas.width;
    const canvasH = this.canvas.height;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#141d12';
    ctx.fillRect(0, 0, canvasW, canvasH);

    // World transform.
    ctx.setTransform(
      scale,
      0,
      0,
      scale,
      canvasW / 2 - camera.renderX * scale,
      canvasH / 2 - camera.renderY * scale,
    );
    ctx.imageSmoothingEnabled = false;

    const viewW = this.screenW / camera.zoom;
    const viewH = this.screenH / camera.zoom;
    const left = camera.renderX - viewW / 2;
    const top = camera.renderY - viewH / 2;
    const right = left + viewW;
    const bottom = top + viewH;

    // Ground.
    const sx = Math.max(0, Math.floor(left) - 2);
    const sy = Math.max(0, Math.floor(top) - 2);
    const sw = Math.min(this.world.width - sx, Math.ceil(viewW) + 6);
    const sh = Math.min(this.world.height - sy, Math.ceil(viewH) + 6);
    if (sw > 0 && sh > 0) {
      ctx.drawImage(this.world.terrain, sx, sy, sw, sh, sx, sy, sw, sh);
    }

    this.drawBlood(scene);
    this.drawCorpses(scene);

    // Selection rings sit under the units.
    for (const u of scene.units) {
      if (!u.alive || !u.selected) continue;
      this.drawSelectionRing(u, scene.time);
    }

    // Y-sorted world objects.
    type Item = { y: number; draw: () => void };
    const items: Item[] = [];

    for (const d of this.world.decor) {
      if (d.x < left - 90 || d.x > right + 90 || d.y < top - 110 || d.y > bottom + 90) continue;
      items.push({ y: d.y, draw: () => this.drawDecor(d) });
    }
    for (const fire of this.world.fires) {
      if (fire.x < left - 80 || fire.x > right + 80 || fire.y < top - 80 || fire.y > bottom + 80) continue;
      items.push({ y: fire.y, draw: () => this.drawCampfire(fire.x, fire.y, fire.phase, scene.time) });
    }
    for (const u of scene.units) {
      if (!u.alive) continue;
      if (u.x < left - 50 || u.x > right + 50 || u.y < top - 60 || u.y > bottom + 50) continue;
      items.push({ y: u.y, draw: () => this.drawUnit(u, scene.time) });
    }
    items.sort((a, b) => a.y - b.y);
    for (const item of items) item.draw();

    this.drawParticles(scene);
    this.drawHealthBars(scene);
    this.drawAlerts(scene);
    this.drawHover(scene);
    this.drawMarkers(scene);
    this.drawSelectionBox(scene);

    // Screen-space vignette.
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const vig = vignetteCanvas(this.screenW, this.screenH);
    ctx.globalAlpha = 0.9;
    ctx.drawImage(vig, 0, 0, this.screenW, this.screenH);
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = false;
  }

  private drawDecor(d: Decor): void {
    const ctx = this.ctx;
    const list = this.assets.decor[d.kind];
    if (!list || !list.length) return;
    const sprite = list[d.variant % list.length];
    if (d.shadow > 0) {
      ctx.fillStyle = 'rgba(14, 22, 12, 0.3)';
      ctx.beginPath();
      ctx.ellipse(d.x + 2, d.y - 2, d.shadow, d.shadow * 0.34, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.save();
    ctx.translate(Math.round(d.x), Math.round(d.y));
    if (d.flip) ctx.scale(-1, 1);
    ctx.drawImage(sprite, -Math.floor(sprite.width / 2), -sprite.height + 3);
    ctx.restore();
  }

  private drawCampfire(x: number, y: number, phase: number, time: number): void {
    const ctx = this.ctx;
    const glow = ctx.createRadialGradient(x, y - 4, 3, x, y - 4, 46);
    glow.addColorStop(0, 'rgba(255, 158, 64, 0.16)');
    glow.addColorStop(0.55, 'rgba(255, 120, 35, 0.07)');
    glow.addColorStop(1, 'rgba(255, 100, 30, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - 50, y - 54, 100, 100);

    // Stones.
    ctx.fillStyle = '#565c66';
    ctx.fillRect(x - 10, y - 2, 4, 3);
    ctx.fillRect(x - 5, y + 1, 4, 3);
    ctx.fillRect(x + 2, y + 1, 4, 3);
    ctx.fillRect(x + 7, y - 2, 4, 3);
    ctx.fillStyle = '#7d838d';
    ctx.fillRect(x - 9, y - 2, 2, 1);
    ctx.fillRect(x + 3, y + 1, 2, 1);

    // Logs.
    ctx.fillStyle = '#4c2d19';
    ctx.fillRect(x - 7, y - 3, 14, 3);
    ctx.fillStyle = '#7a4a2a';
    ctx.fillRect(x - 6, y - 4, 9, 2);

    // Flames, three flickering tongues.
    const f = Math.sin(time * 10 + phase);
    const g = Math.sin(time * 13 + phase * 1.7);
    ctx.fillStyle = '#c44a1c';
    ctx.fillRect(x - 5, y - 10 - f, 10, 8);
    ctx.fillRect(x - 2, y - 14 - f * 2, 5, 10);
    ctx.fillStyle = '#ef8a2c';
    ctx.fillRect(x - 3, y - 13 - f * 1.5, 6, 9);
    ctx.fillRect(x + 1, y - 16 - g * 1.5, 3, 7);
    ctx.fillStyle = '#ffd46a';
    ctx.fillRect(x - 1, y - 13 - g, 3, 6);
    ctx.fillStyle = '#fff3c4';
    ctx.fillRect(x, y - 11 - g, 1, 3);

    // Embers.
    const ember = (Math.sin(time * 3 + phase) + 1) / 2;
    ctx.fillStyle = 'rgba(255, 190, 90, 0.75)';
    ctx.fillRect(x + 4 + Math.sin(time * 2.4 + phase) * 3, y - 18 - ember * 10, 1, 1);
    ctx.fillRect(x - 6 + Math.cos(time * 2.1 + phase) * 2, y - 22 - ember * 6, 1, 1);
  }

  private drawUnit(u: Unit, time: number): void {
    const ctx = this.ctx;
    const spriteSet = this.assets.units[u.team][u.kind];
    let frame = 0;
    if (u.attackT > 0) {
      const p = 1 - u.attackT / 0.34;
      frame = p < 0.28 ? 5 : p < 0.62 ? 6 : 7;
    } else if (u.moving) {
      frame = 1 + (Math.floor(u.walkPhase) % 4);
    }
    const sprite = spriteSet.frames[frame];
    const lunge = frame === 6 ? u.facing * 2.5 : 0;
    const breathe = !u.moving && u.attackT <= 0 ? Math.sin(time * 2.1 + u.idlePhase) * 0.4 : 0;
    const x = Math.round(u.x + lunge);
    const y = Math.round(u.y + breathe);

    // Shadow.
    ctx.fillStyle = 'rgba(12, 18, 10, 0.34)';
    ctx.beginPath();
    ctx.ellipse(x, y - 1, u.kind === 'knight' ? 8 : 6, u.kind === 'knight' ? 3 : 2.4, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(x, y);
    if (u.facing < 0) ctx.scale(-1, 1);
    ctx.drawImage(sprite, -SPRITE_CX, -SPRITE_FEET);
    if (u.hitTimer > 0.02) {
      ctx.globalAlpha = Math.min(1, u.hitTimer * 9) * 0.75;
      ctx.drawImage(spriteSet.flash[frame], -SPRITE_CX, -SPRITE_FEET);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  private drawSelectionRing(u: Unit, time: number): void {
    const ctx = this.ctx;
    const pulse = 0.62 + Math.sin(time * 4 + u.id) * 0.18;
    const rx = u.kind === 'knight' ? 9.8 : 7.8;
    const ry = rx * 0.42;
    ctx.save();
    // Soft glow under the feet makes selected troops obvious without hiding art.
    ctx.fillStyle = `rgba(132, 235, 96, ${0.09 + pulse * 0.06})`;
    ctx.beginPath();
    ctx.ellipse(u.x, u.y - 0.4, rx + 2.2, ry + 1.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(168, 255, 120, ${pulse * 0.34})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(u.x, u.y - 0.4, rx + 1.3, ry + 0.75, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = `rgba(228, 255, 196, ${Math.min(1, pulse + 0.1)})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(u.x, u.y - 0.5, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(30, 50, 22, 0.55)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.ellipse(u.x, u.y + 0.8, rx + 1.1, ry + 0.6, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Acknowledgement flash: a gold ripple confirms the order was accepted.
    if (u.ackT > 0) {
      const a = Math.min(1, u.ackT / 0.5);
      ctx.globalAlpha = a;
      ctx.strokeStyle = 'rgba(240, 208, 116, 0.95)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.ellipse(u.x, u.y - 0.4, rx + 2 + (1 - a) * 7, (rx + 2 + (1 - a) * 7) * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffe9ae';
      ctx.fillRect(Math.round(u.x) - 1, Math.round(u.y - (u.kind === 'knight' ? 31 : 28)) - 1, 2, 2);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  private drawHealthBars(scene: RenderScene): void {
    const ctx = this.ctx;
    const palette = TEAM_PALETTE;
    const showAllSelected = scene.selectionCount <= 8;
    for (const u of scene.units) {
      if (!u.alive) continue;
      const show = u.hp < u.maxHp || scene.hovered === u || (u.selected && showAllSelected);
      if (!show) continue;
      const knight = u.kind === 'knight';
      const w = knight ? 15 : 11;
      const h = 2;
      const x = Math.round(u.x - w / 2);
      const y = Math.round(u.y - (knight ? 26 : 24));
      const frac = u.hpFrac;
      const team = palette[u.team];

      ctx.fillStyle = 'rgba(5, 8, 11, 0.95)';
      ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
      ctx.fillStyle = '#222a36';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = team.main;
      ctx.fillRect(x, y, Math.max(0, Math.round(w * frac)), h);
      ctx.fillStyle = team.light;
      ctx.fillRect(x, y, Math.max(0, Math.round(w * frac)), 0.8);
      if (u.hp < u.maxHp * 0.32) {
        const blink = 0.5 + Math.sin(scene.time * 9 + u.id) * 0.3;
        ctx.fillStyle = `rgba(255, 235, 190, ${blink * 0.4})`;
        ctx.fillRect(x, y, Math.max(0, Math.round(w * frac)), h);
      }
      if (u.selected && showAllSelected) {
        ctx.strokeStyle = 'rgba(233, 197, 104, 0.8)';
        ctx.lineWidth = 0.5;
        ctx.strokeRect(x - 1.2, y - 1.2, w + 2.4, h + 2.4);
      }
    }
  }

  private drawAlerts(scene: RenderScene): void {
    const ctx = this.ctx;
    for (const u of scene.units) {
      if (!u.alive || u.alertT <= 0) continue;
      const x = Math.round(u.x);
      const y = Math.round(u.y - (u.kind === 'knight' ? 38 : 36));
      const a = Math.min(1, u.alertT * 4);
      ctx.globalAlpha = a;
      ctx.fillStyle = 'rgba(12, 15, 20, 0.9)';
      ctx.fillRect(x - 4, y - 1, 8, 9);
      ctx.fillRect(x - 3, y - 3, 6, 3);
      ctx.fillStyle = '#f0c75e';
      ctx.fillRect(x - 1, y, 2, 4);
      ctx.fillRect(x - 1, y + 5, 2, 1);
      ctx.globalAlpha = 1;
    }
  }

  private drawHover(scene: RenderScene): void {
    const u = scene.hovered;
    if (!u) return;
    const ctx = this.ctx;
    const knight = u.kind === 'knight';
    const w = knight ? 22 : 18;
    const h = knight ? 25 : 22;
    const x = Math.round(u.x - w / 2);
    const y = Math.round(u.y - h - 2);
    const c = u.team === 'blue' ? 'rgba(160, 200, 255, 0.85)' : 'rgba(255, 150, 140, 0.9)';
    ctx.strokeStyle = c;
    ctx.lineWidth = 1;
    const tick = 4;
    ctx.beginPath();
    ctx.moveTo(x, y + tick);
    ctx.lineTo(x, y);
    ctx.lineTo(x + tick, y);
    ctx.moveTo(x + w - tick, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + tick);
    ctx.moveTo(x + w, y + h - tick);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x + w - tick, y + h);
    ctx.moveTo(x + tick, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + h - tick);
    ctx.stroke();
  }

  private drawMarkers(scene: RenderScene): void {
    const ctx = this.ctx;
    for (const m of scene.markers) {
      const p = Math.min(1, m.age / m.duration);
      const fade = 1 - p;
      if (m.paths && m.age < 0.62) {
        const pathFade = 1 - m.age / 0.62;
        ctx.save();
        ctx.globalAlpha = pathFade * 0.68;
        ctx.strokeStyle = m.kind === 'attack' ? '#ff8b7e' : '#a8ef73';
        ctx.lineWidth = 0.9;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        for (const path of m.paths) {
          ctx.moveTo(path.x1, path.y1);
          ctx.lineTo(path.x2, path.y2);
        }
        ctx.stroke();
        ctx.setLineDash([]);
        for (const path of m.paths) {
          ctx.globalAlpha = pathFade * 0.9;
          ctx.fillStyle = m.kind === 'attack' ? '#ffb4aa' : '#dcffbc';
          ctx.fillRect(Math.round(path.x1) - 1, Math.round(path.y1) - 1, 2, 2);
        }
        ctx.restore();
      }
      if (m.kind === 'move') {
        if (m.slots && m.age < 0.45) {
          ctx.fillStyle = `rgba(168, 239, 115, ${0.55 * (1 - m.age / 0.45)})`;
          for (const s of m.slots) ctx.fillRect(Math.round(s.x) - 1, Math.round(s.y) - 1, 2, 2);
        }
        const r = 6 + p * 12;
        ctx.save();
        ctx.globalAlpha = fade * 0.8;
        ctx.strokeStyle = '#a8ef73';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(m.x, m.y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = fade;
        ctx.fillStyle = '#d7ffb0';
        ctx.fillRect(Math.round(m.x) - 1, Math.round(m.y) - 1, 2, 2);
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
          const bx = m.x + Math.cos(a) * r;
          const by = m.y + Math.sin(a) * r;
          ctx.fillRect(Math.round(bx), Math.round(by), 2, 2);
        }
        ctx.restore();
      } else {
        const t = m.target;
        if (t && (!t.alive || t.hp <= 0)) continue;
        const x = t ? t.x : m.x;
        const y = t ? t.y - (t.kind === 'knight' ? 16 : 13) : m.y;
        const r = 7 + Math.sin(p * Math.PI) * 5;
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.strokeStyle = '#ff6d5e';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x - r - 3, y);
        ctx.lineTo(x - r + 2, y);
        ctx.moveTo(x + r - 2, y);
        ctx.lineTo(x + r + 3, y);
        ctx.moveTo(x, y - r - 3);
        ctx.lineTo(x, y - r + 2);
        ctx.moveTo(x, y + r - 2);
        ctx.lineTo(x, y + r + 3);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  private drawParticles(scene: RenderScene): void {
    const ctx = this.ctx;
    for (const p of scene.particles) {
      const a = Math.max(0, Math.min(1, p.life / p.maxLife));
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  private drawCorpses(scene: RenderScene): void {
    const ctx = this.ctx;
    for (const c of scene.corpses) {
      const alpha = c.age > 16 ? Math.max(0, 1 - (c.age - 16) / 4) : 1;
      if (alpha <= 0) continue;
      const sprite = this.assets.units[c.team][c.kind].frames[0];
      const fall = Math.min(1, c.age / 0.5);
      const eased = 1 - (1 - fall) ** 3;
      ctx.save();
      ctx.globalAlpha = alpha * 0.95;
      ctx.translate(c.x, c.y);
      ctx.scale(c.facing, 1);
      ctx.rotate(eased * Math.PI * 0.52);
      ctx.drawImage(sprite, -SPRITE_CX, -SPRITE_FEET);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  private drawBlood(scene: RenderScene): void {
    const ctx = this.ctx;
    for (const d of scene.decals) {
      const fade = d.age > 24 ? Math.max(0, 1 - (d.age - 24) / 6) : 1;
      if (fade <= 0) continue;
      ctx.globalAlpha = d.alpha * fade;
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.ellipse(d.x, d.y, d.rx, d.ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawSelectionBox(scene: RenderScene): void {
    const box = scene.selectionBox;
    if (!box || !box.active) return;
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const x = Math.min(box.ax, box.bx);
    const y = Math.min(box.ay, box.by);
    const w = Math.abs(box.bx - box.ax);
    const h = Math.abs(box.by - box.ay);
    ctx.fillStyle = 'rgba(168, 239, 115, 0.09)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(190, 255, 145, 0.95)';
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(Math.round(x) + 0.5, Math.round(y) + 0.5, Math.round(w), Math.round(h));
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(168, 239, 115, 0.26)';
    ctx.strokeRect(Math.round(x) + 3.5, Math.round(y) + 3.5, Math.round(w) - 6, Math.round(h) - 6);

    // Bright corner brackets make the selection rectangle feel precise.
    const tick = Math.min(14, Math.max(6, Math.min(w, h) * 0.2));
    ctx.strokeStyle = 'rgba(224, 255, 190, 0.95)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y + tick); ctx.lineTo(x, y); ctx.lineTo(x + tick, y);
    ctx.moveTo(x + w - tick, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + tick);
    ctx.moveTo(x + w, y + h - tick); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w - tick, y + h);
    ctx.moveTo(x + tick, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + h - tick);
    ctx.stroke();
  }
}
