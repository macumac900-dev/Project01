import type { Camera } from './camera';
import type { FormationMode } from './formation';
import { haptic } from './haptics';
import type { World } from './terrain';
import { UNIT_STATS, type Team, type UnitKind } from './types';
import type { Unit } from './units';

export type GameState = 'playing' | 'won' | 'lost';
export type QuickAction = 'select' | 'selectAll' | 'hold' | 'focus' | 'attack' | 'center';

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
  formationMode: FormationMode;
  boxSelect: boolean;
}

export interface UiHandlers {
  onMute: () => void;
  onRestart: () => void;
  onMinimapJump: (wx: number, wy: number) => void;
  onFormation: (mode: FormationMode) => void;
  onSelectAll: () => void;
  onFocus: () => void;
  onHold: () => void;
  onToggleBox: () => void;
  onToggleUnit: (unit: Unit) => void;
  onQuickAction: (action: QuickAction, unit: Unit) => void;
  unitThumb: (team: Team, kind: UnitKind) => HTMLCanvasElement;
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
  private handlers: UiHandlers;
  private unitCardsEl = byId('unitCards');
  private unitBar = this.unitCardsEl.closest('.unit-bar') as HTMLElement;
  private allCount = byId('allCount');
  private selectAllBtn = byId<HTMLButtonElement>('selectAllBtn');
  private formButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.form-btn'));
  private boxBtn = byId<HTMLButtonElement>('boxBtn');
  private holdBtn = byId<HTMLButtonElement>('holdBtn');
  private focusBtn = byId<HTMLButtonElement>('focusBtn');
  private quickMenu = byId('quickMenu');
  private quickUnit: Unit | null = null;
  private unitsById = new Map<number, Unit>();
  private cards = new Map<number, { root: HTMLButtonElement; hp: HTMLElement }>();
  private rosterKey = '';
  private lastSelectionKey = '';

  constructor(minimap: HTMLCanvasElement, world: World, handlers: UiHandlers) {
    this.minimap = minimap;
    this.miniCtx = minimap.getContext('2d')!;
    this.miniCtx.imageSmoothingEnabled = false;
    this.world = world;
    this.handlers = handlers;
    this.soundBtn.addEventListener('click', () => handlers.onMute());
    byId<HTMLButtonElement>('restartBtn').addEventListener('click', () => handlers.onRestart());
    this.selectAllBtn.addEventListener('click', () => {
      haptic(8);
      handlers.onSelectAll();
    });
    this.focusBtn.addEventListener('click', () => handlers.onFocus());
    this.boxBtn.addEventListener('click', () => handlers.onToggleBox());
    this.holdBtn.addEventListener('click', () => {
      haptic(8);
      handlers.onHold();
    });
    for (const btn of this.formButtons) {
      btn.addEventListener('click', () => handlers.onFormation(btn.dataset.formation as FormationMode));
    }
    document.addEventListener('pointerdown', (ev) => {
      if (this.quickMenu.hidden) return;
      if (!this.quickMenu.contains(ev.target as Node)) this.hideQuickMenu();
    });

    let dragging = false;
    const jump = (ev: PointerEvent) => {
      const rect = this.minimap.getBoundingClientRect();
      const px = (ev.clientX - rect.left) / rect.width;
      const py = (ev.clientY - rect.top) / rect.height;
      handlers.onMinimapJump(px * world.width, py * world.height);
    };
    this.minimap.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      haptic(6);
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

    this.syncMobile(model);
    this.syncTooltip(model);
    this.drawMinimap(model);
  }

  private syncMobile(model: HudModel): void {
    if (!document.body.classList.contains('mobile-ui')) return;
    const army = model.units.filter((u) => u.alive && u.team === 'blue');
    this.unitsById.clear();
    for (const u of army) this.unitsById.set(u.id, u);

    const rosterKey = army.map((u) => u.id).join(',');
    if (rosterKey !== this.rosterKey) {
      this.rosterKey = rosterKey;
      this.rebuildUnitCards(army);
    }

    const selected = army.filter((u) => u.selected);
    const selectionKey = selected.map((u) => u.id).join(',');
    const selectionChanged = selectionKey !== this.lastSelectionKey;
    this.lastSelectionKey = selectionKey;

    for (const u of army) {
      const card = this.cards.get(u.id);
      if (!card) continue;
      card.root.classList.toggle('is-selected', u.selected);
      card.root.setAttribute('aria-pressed', String(u.selected));
      card.hp.style.width = `${Math.round(u.hpFrac * 100)}%`;
      if (selectionChanged && u.selected) {
        card.root.classList.remove('pop');
        void card.root.offsetWidth;
        card.root.classList.add('pop');
      }
    }

    if (selectionChanged && selected.length) {
      const first = this.cards.get(selected[0].id);
      if (first) {
        const bar = this.unitCardsEl;
        const left = first.root.offsetLeft;
        const right = left + first.root.offsetWidth;
        if (left < bar.scrollLeft || right > bar.scrollLeft + bar.clientWidth) {
          first.root.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
        }
      }
    }

    this.allCount.textContent = `${selected.length}/${army.length}`;
    this.selectAllBtn.classList.toggle('is-active', army.length > 0 && selected.length === army.length);
    this.selectAllBtn.setAttribute('aria-pressed', String(army.length > 0 && selected.length === army.length));

    this.formButtons.forEach((btn) => {
      const active = btn.dataset.formation === model.formationMode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    this.boxBtn.classList.toggle('is-active', model.boxSelect);
    this.boxBtn.setAttribute('aria-pressed', String(model.boxSelect));
    document.body.classList.toggle('box-mode', model.boxSelect);

    const allHolding = selected.length > 0 && selected.every((u) => u.order === 'hold');
    this.holdBtn.classList.toggle('is-active', allHolding);
    this.holdBtn.setAttribute('aria-pressed', String(allHolding));
    this.focusBtn.classList.toggle('is-dim', selected.length === 0);
    this.holdBtn.classList.toggle('is-dim', selected.length === 0);

    if (this.quickUnit && (!this.quickUnit.alive || model.state !== 'playing')) this.hideQuickMenu();
  }

  private rebuildUnitCards(army: Unit[]): void {
    this.unitCardsEl.replaceChildren();
    this.cards.clear();
    const frag = document.createDocumentFragment();
    for (const u of army) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'unit-card';
      card.dataset.id = String(u.id);
      card.setAttribute('aria-label', `${UNIT_STATS[u.kind].name}`);
      card.setAttribute('aria-pressed', String(u.selected));

      const portrait = this.handlers.unitThumb('blue', u.kind);
      portrait.className = 'uc-portrait';
      portrait.setAttribute('aria-hidden', 'true');

      const kind = document.createElement('span');
      kind.className = 'uc-kind';
      kind.textContent = UNIT_STATS[u.kind].short;

      const hp = document.createElement('span');
      hp.className = 'uc-hp';
      const hpFill = document.createElement('i');
      hp.appendChild(hpFill);

      card.append(portrait, kind, hp);
      card.addEventListener('click', (ev) => {
        ev.preventDefault();
        this.handlers.onToggleUnit(u);
      });
      frag.appendChild(card);
      this.cards.set(u.id, { root: card, hp: hpFill });
    }
    this.unitCardsEl.appendChild(frag);
  }

  pulseSelection(): void {
    this.unitBar.classList.remove('pulse');
    void this.unitBar.offsetWidth;
    this.unitBar.classList.add('pulse');
    window.setTimeout(() => this.unitBar.classList.remove('pulse'), 320);
  }

  /** Short screen-space ripple that confirms a tap or order. */
  tapRipple(x: number, y: number, kind: 'select' | 'move' | 'attack' | 'focus' = 'select'): void {
    const el = document.createElement('span');
    el.className = `tap-ripple ${kind}`;
    el.style.left = `${Math.round(x)}px`;
    el.style.top = `${Math.round(y)}px`;
    this.toastEl.parentElement?.appendChild(el);
    window.setTimeout(() => el.remove(), 480);
  }

  showQuickMenu(unit: Unit, clientX: number, clientY: number, hasSelection: boolean): void {
    this.quickUnit = unit;
    const enemy = unit.team === 'red';
    const actions: Array<{ action: QuickAction; label: string; hot?: boolean; disabled?: boolean }> = enemy
      ? [
          { action: 'attack', label: 'ATTACK', hot: true, disabled: !hasSelection },
          { action: 'center', label: 'CENTER' },
        ]
      : [
          { action: 'select', label: 'SELECT' },
          { action: 'selectAll', label: 'ALL ARMY' },
          { action: 'hold', label: 'HOLD' },
          { action: 'focus', label: 'FOCUS' },
        ];

    this.quickMenu.replaceChildren();
    this.quickMenu.hidden = false;
    this.quickMenu.classList.add('open');
    this.quickMenu.setAttribute('role', 'menu');

    const head = document.createElement('div');
    head.className = 'qm-head';
    const title = document.createElement('div');
    title.className = 'qm-title';
    title.textContent = UNIT_STATS[unit.kind].name.toUpperCase();
    const meta = document.createElement('div');
    meta.className = `qm-meta qm-${unit.team}`;
    meta.textContent = `${enemy ? 'RED BANNER' : 'BLUE COMPANY'} · ${Math.ceil(unit.hp)}/${unit.maxHp} HP`;
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'qm-close';
    close.setAttribute('aria-label', 'Close menu');
    close.textContent = '×';
    close.addEventListener('click', () => this.hideQuickMenu());
    const text = document.createElement('div');
    text.append(title, meta);
    head.append(text, close);

    const grid = document.createElement('div');
    grid.className = 'qm-grid';
    for (const item of actions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `qm-action${item.hot ? ' hot' : ''}`;
      btn.textContent = item.label;
      btn.setAttribute('role', 'menuitem');
      btn.disabled = Boolean(item.disabled);
      btn.addEventListener('click', () => {
        this.handlers.onQuickAction(item.action, unit);
        this.hideQuickMenu();
      });
      grid.appendChild(btn);
    }
    this.quickMenu.append(head, grid);

    const rect = this.quickMenu.getBoundingClientRect();
    const bottomBar = document.getElementById('mobileBottom')?.getBoundingClientRect();
    const barTop = bottomBar ? bottomBar.top : window.innerHeight;
    let x = clientX - rect.width / 2;
    let y = clientY - rect.height - 20;
    x = Math.max(8, Math.min(window.innerWidth - rect.width - 8, x));
    if (y < 8) y = Math.min(barTop - rect.height - 10, clientY + 24);
    y = Math.max(8, Math.min(barTop - rect.height - 10, y));
    this.quickMenu.style.left = `${Math.round(x)}px`;
    this.quickMenu.style.top = `${Math.round(y)}px`;
  }

  hideQuickMenu(): void {
    if (this.quickMenu.hidden) return;
    this.quickMenu.hidden = true;
    this.quickMenu.classList.remove('open');
    this.quickMenu.replaceChildren();
    this.quickUnit = null;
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
