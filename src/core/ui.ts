import type { Camera } from './camera';
import type { World } from './terrain';
import { UNIT_STATS, type UnitKind } from './types';
import type { Unit } from './units';

export type GameState = 'playing' | 'won' | 'lost';

export interface HudModel {
  units: Unit[];
  camera: Camera;
  world: World;
  selection: Set<Unit>;
  hovered: Unit | null;
  pointerX: number;
  pointerY: number;
  time: number;
  state: GameState;
  totalEnemies: number;
  kills: number;
  muted: boolean;
}

export interface UiHandlers {
  onMute: () => void;
  onRestart: () => void;
  onMinimapJump: (wx: number, wy: number) => void;
}

function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

export class UI {
  private blueCount = byId('blueCount');
  private redCount = byId('redCount');
  private objFill = byId('objFill');
  private objText = byId('objText');
  private objPct = byId('objPct');
  private timer = byId('timer');
  private selText = byId('selText');
  private selectionPanel = byId('selectionPanel');
  private miniZoom = byId('miniZoom');
  private soundBtn = byId<HTMLButtonElement>('muteBtn');
  private tooltip = byId('tooltip');
  private ttName = byId('ttName');
  private ttMeta = byId('ttMeta');
  private ttFill = byId('ttFill');
  private toastEl = byId('toast');
  private overlay = byId('overlay');
  private overlayCard = this.overlay.querySelector('.overlay-card') as HTMLElement;
  private overlayKicker = byId('overlayKicker');
  private overlayTitle = byId('overlayTitle');
  private overlaySub = byId('overlaySub');
  private statTime = byId('statTime');
  private statSurvivors = byId('statSurvivors');
  private statKills = byId('statKills');
  private minimap: HTMLCanvasElement;
  private miniCtx: CanvasRenderingContext2D;
  private world: World;
  private toastTimer: number | null = null;
  private lastHud = '';

  constructor(minimap: HTMLCanvasElement, world: World, handlers: UiHandlers) {
    this.minimap = minimap;
    this.miniCtx = minimap.getContext('2d')!;
    this.miniCtx.imageSmoothingEnabled = false;
    this.world = world;
    this.soundBtn.addEventListener('click', () => handlers.onMute());
    byId<HTMLButtonElement>('restartBtn').addEventListener('click', () => handlers.onRestart());

    let dragging = false;
    const jump = (ev: PointerEvent) => {
      const rect = this.minimap.getBoundingClientRect();
      const px = (ev.clientX - rect.left) / rect.width;
      const py = (ev.clientY - rect.top) / rect.height;
      handlers.onMinimapJump(px * world.width, py * world.height);
    };
    this.minimap.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      dragging = true;
      this.minimap.setPointerCapture(ev.pointerId);
      jump(ev);
    });
    this.minimap.addEventListener('pointermove', (ev) => {
      if (dragging) jump(ev);
    });
    this.minimap.addEventListener('pointerup', () => {
      dragging = false;
    });
    this.minimap.addEventListener('pointercancel', () => {
      dragging = false;
    });
  }

  setMuted(muted: boolean): void {
    this.soundBtn.textContent = muted ? 'SOUND: OFF' : 'SOUND: ON';
    this.soundBtn.style.color = muted ? '#6f7b8e' : '';
  }

  sync(model: HudModel): void {
    let blue = 0;
    let red = 0;
    for (const u of model.units) {
      if (!u.alive) continue;
      if (u.team === 'blue') blue++;
      else red++;
    }
    const remaining = red;
    const done = model.totalEnemies - remaining;
    const pct = model.totalEnemies > 0 ? Math.round((done / model.totalEnemies) * 100) : 100;

    const hudKey = `${blue}|${red}|${pct}|${Math.floor(model.time)}|${model.selection.size}|${model.muted}|${model.camera.zoom.toFixed(2)}`;
    if (hudKey !== this.lastHud) {
      this.lastHud = hudKey;
      this.blueCount.textContent = String(blue);
      this.redCount.textContent = String(red);
      this.objFill.style.width = `${pct}%`;
      this.objText.textContent = remaining > 0 ? `${remaining} ${remaining === 1 ? 'enemy remains' : 'enemies remain'}` : 'FIELD SECURED';
      this.objPct.textContent = `${pct}%`;
      this.timer.textContent = formatTime(model.time);
      this.miniZoom.textContent = `${model.camera.zoom.toFixed(1)}x`;
      this.setMuted(model.muted);

      if (model.selection.size === 0) {
        this.selText.textContent = 'NO UNITS SELECTED';
        this.selectionPanel.classList.remove('has-selection');
      } else {
        const counts: Partial<Record<UnitKind, number>> = {};
        for (const u of model.selection) {
          if (!u.alive) continue;
          counts[u.kind] = (counts[u.kind] ?? 0) + 1;
        }
        const parts: string[] = [];
        for (const kind of ['knight', 'militia', 'spear'] as UnitKind[]) {
          const n = counts[kind];
          if (n) parts.push(`${n} ${UNIT_STATS[kind].name.toUpperCase()}`);
        }
        this.selText.textContent = `${model.selection.size} SELECTED · ${parts.join(' · ')}`;
        this.selectionPanel.classList.add('has-selection');
      }
    }

    this.syncTooltip(model);
    this.drawMinimap(model);
  }

  private syncTooltip(model: HudModel): void {
    const u = model.hovered;
    if (!u || !u.alive || model.state !== 'playing') {
      this.tooltip.hidden = true;
      return;
    }
    this.tooltip.hidden = false;
    const teamLabel = u.team === 'blue' ? 'BLUE COMPANY' : 'RED BANNER';
    this.ttName.textContent = UNIT_STATS[u.kind].name.toUpperCase();
    this.ttMeta.innerHTML = `<span class="tt-team-${u.team}">${teamLabel}</span> · ${Math.ceil(u.hp)}/${u.maxHp} HP`;
    this.ttFill.style.width = `${Math.round(u.hpFrac * 100)}%`;
    this.ttFill.style.background = u.team === 'blue' ? '#4e8dff' : '#ff5d52';

    const tipW = 152;
    const tipH = 58;
    let x = model.pointerX + 16;
    let y = model.pointerY + 16;
    if (x + tipW > window.innerWidth - 8) x = model.pointerX - tipW - 10;
    if (y + tipH > window.innerHeight - 8) y = model.pointerY - tipH - 10;
    this.tooltip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  private drawMinimap(model: HudModel): void {
    const ctx = this.miniCtx;
    const w = this.minimap.width;
    const h = this.minimap.height;
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.world.minimap, 0, 0, w, h);

    const sx = w / this.world.width;
    const sy = h / this.world.height;

    // Unit blips.
    for (const u of model.units) {
      if (!u.alive) continue;
      const x = Math.round(u.x * sx);
      const y = Math.round(u.y * sy);
      if (u.team === 'blue') {
        ctx.fillStyle = u.selected ? '#d9ecff' : '#5f9cff';
        ctx.fillRect(x - 1, y - 1, u.kind === 'knight' ? 3 : 2, u.kind === 'knight' ? 3 : 2);
      } else {
        ctx.fillStyle = '#ff5d52';
        ctx.fillRect(x - 1, y - 1, u.kind === 'knight' ? 3 : 2, u.kind === 'knight' ? 3 : 2);
      }
    }

    // Camera rectangle.
    const cam = model.camera;
    const vw = cam.viewWidth * sx;
    const vh = cam.viewHeight * sy;
    const cx = cam.x * sx - vw / 2;
    const cy = cam.y * sy - vh / 2;
    ctx.strokeStyle = 'rgba(240, 232, 200, 0.9)';
    ctx.lineWidth = 1;
    ctx.strokeRect(Math.round(cx) + 0.5, Math.round(cy) + 0.5, Math.max(4, Math.round(vw)), Math.max(4, Math.round(vh)));
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.strokeRect(Math.round(cx) - 0.5, Math.round(cy) - 0.5, Math.round(vw) + 2, Math.round(vh) + 2);

    // Gold corners.
    ctx.fillStyle = 'rgba(233, 197, 104, 0.9)';
    const r = { x: Math.round(cx), y: Math.round(cy), w: Math.round(vw), h: Math.round(vh) };
    ctx.fillRect(r.x - 1, r.y - 1, 3, 1);
    ctx.fillRect(r.x - 1, r.y - 1, 1, 3);
    ctx.fillRect(r.x + r.w - 2, r.y - 1, 3, 1);
    ctx.fillRect(r.x + r.w, r.y - 1, 1, 3);
    ctx.fillRect(r.x - 1, r.y + r.h - 1, 3, 1);
    ctx.fillRect(r.x - 1, r.y + r.h - 2, 1, 3);
  }

  toast(text: string, duration = 2200): void {
    this.toastEl.textContent = text;
    this.toastEl.classList.add('show');
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('show');
      this.toastTimer = null;
    }, duration);
  }

  showOverlay(state: GameState, stats: { time: number; survivors: number; kills: number }): void {
    this.overlay.hidden = false;
    this.overlayCard.classList.toggle('defeat', state === 'lost');
    this.overlayKicker.textContent = state === 'won' ? 'BATTLE COMPLETE' : 'THE FIELD IS LOST';
    this.overlayTitle.textContent = state === 'won' ? 'VICTORY' : 'DEFEAT';
    this.overlaySub.textContent =
      state === 'won'
        ? 'The red banners have fallen. Greenford is yours.'
        : 'Your company has been broken. The red banner advances.';
    this.statTime.textContent = formatTime(stats.time);
    this.statSurvivors.textContent = String(stats.survivors);
    this.statKills.textContent = String(stats.kills);
  }

  hideOverlay(): void {
    this.overlay.hidden = true;
    this.tooltip.hidden = true;
  }
}

function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
