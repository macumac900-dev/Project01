import type { Camera } from './camera';
import { haptic } from './feedback';
import type { World } from './terrain';
import { UNIT_STATS, type FormationStyle, type UnitKind } from './types';
import type { Unit } from './units';

export type GameState = 'playing' | 'won' | 'lost';

export type QuickTone = 'select' | 'hold' | 'focus' | 'attack';

export interface QuickAction {
  label: string;
  hint: string;
  tone: QuickTone;
  onPick: () => void;
}

export interface QuickMenuModel {
  x: number;
  y: number;
  title: string;
  subtitle: string;
  tone: 'blue' | 'red';
  actions: QuickAction[];
}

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
  formationStyle: FormationStyle;
  boxSelectMode: boolean;
}

export interface UiHandlers {
  onMute: () => void;
  onRestart: () => void;
  onMinimapJump: (wx: number, wy: number) => void;
  onToggleUnit: (unit: Unit) => void;
  onFormation: (style: FormationStyle) => void;
  onToggleBoxSelect: () => void;
  onToggleHold: () => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onQuickMenuClose: () => void;
  getUnitIcon: (kind: UnitKind) => HTMLCanvasElement;
}

interface CardRef {
  root: HTMLButtonElement;
  hp: HTMLElement;
  hpText: HTMLElement;
  unit: Unit;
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
  private mobileBar = byId('mobileBar');
  private unitRail = byId('unitRail');
  private railCount = byId('railCount');
  private railHint = byId('railHint');
  private railSummary = byId('railSummary');
  private selectAllBtn = byId<HTMLButtonElement>('selectAllBtn');
  private clearSelBtn = byId<HTMLButtonElement>('clearSelBtn');
  private boxCount = byId('boxCount');
  private boxCountValue = this.boxCount.querySelector('b') as HTMLElement;
  private boxBtn = byId<HTMLButtonElement>('boxSelectBtn');
  private holdBtn = byId<HTMLButtonElement>('holdBtn');
  private quickMenu = byId('quickMenu');
  private qmTitle = byId('qmTitle');
  private qmSub = byId('qmSub');
  private qmActions = byId('qmActions');
  private pulseLayer = byId('pulseLayer');
  private minimap: HTMLCanvasElement;
  private miniCtx: CanvasRenderingContext2D;
  private world: World;
  private handlers: UiHandlers;
  private toastTimer: number | null = null;
  private lastHud = '';
  private cards = new Map<number, CardRef>();
  private rosterKey = '';
  private selectionKey = '';

  constructor(minimap: HTMLCanvasElement, world: World, handlers: UiHandlers) {
    this.minimap = minimap;
    this.miniCtx = minimap.getContext('2d')!;
    this.miniCtx.imageSmoothingEnabled = false;
    this.world = world;
    this.handlers = handlers;
    this.soundBtn.addEventListener('click', () => handlers.onMute());
    byId<HTMLButtonElement>('restartBtn').addEventListener('click', () => handlers.onRestart());

    this.unitRail.addEventListener('click', (ev) => {
      const card = (ev.target as HTMLElement).closest<HTMLButtonElement>('[data-unit-id]');
      if (!card) return;
      this.hideQuickMenu();
      const unit = this.cards.get(Number(card.dataset.unitId))?.unit;
      if (unit) handlers.onToggleUnit(unit);
    });

    for (const btn of this.formationButtons()) {
      btn.addEventListener('click', () => {
        this.hideQuickMenu();
        const style = btn.dataset.formation as FormationStyle | undefined;
        if (style) handlers.onFormation(style);
        haptic(9);
      });
    }
    this.boxBtn.addEventListener('click', () => {
      this.hideQuickMenu();
      handlers.onToggleBoxSelect();
    });
    this.holdBtn.addEventListener('click', () => {
      this.hideQuickMenu();
      handlers.onToggleHold();
    });
    this.selectAllBtn.addEventListener('click', () => {
      this.hideQuickMenu();
      handlers.onSelectAll();
      haptic(7);
    });
    this.clearSelBtn.addEventListener('click', () => {
      this.hideQuickMenu();
      handlers.onClearSelection();
    });
    byId<HTMLButtonElement>('quickMenuClose').addEventListener('click', () => handlers.onQuickMenuClose());

    let dragging = false;
    const jump = (ev: PointerEvent) => {
      this.hideQuickMenu();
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

  private formationButtons(): HTMLButtonElement[] {
    return [...document.querySelectorAll<HTMLButtonElement>('[data-formation]')];
  }

  /** Height of the touch command bar, or 0 when it is not displayed. */
  barHeight(): number {
    const rect = this.mobileBar.getBoundingClientRect();
    return rect.height;
  }

  isQuickMenuOpen(): boolean {
    return !this.quickMenu.hidden;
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
    const selectionIds = [...model.selection]
      .map((u) => u.id)
      .sort((a, b) => a - b)
      .join(',');

    const hudKey = `${blue}|${red}|${pct}|${Math.floor(model.time)}|${selectionIds}|${model.muted}|${model.camera.zoom.toFixed(2)}`;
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

    this.syncMobileBar(model);
    this.syncTooltip(model);
    this.drawMinimap(model);
  }

  private syncMobileBar(model: HudModel): void {
    if (!document.body.classList.contains('touch')) return;

    const kindOrder: Record<UnitKind, number> = { knight: 0, spear: 1, militia: 2 };
    const living = model.units
      .filter((u) => u.alive && u.team === 'blue')
      .sort((a, b) => kindOrder[a.kind] - kindOrder[b.kind] || a.id - b.id);
    const key = living.map((u) => `${u.id}:${u.kind}`).join(',');
    if (key !== this.rosterKey) {
      const scroll = this.unitRail.scrollLeft;
      this.rosterKey = key;
      this.cards.clear();
      this.unitRail.replaceChildren();
      for (const unit of living) this.unitRail.append(this.createCard(unit));
      this.unitRail.scrollLeft = scroll;
    }

    let selected = 0;
    const counts: Partial<Record<UnitKind, number>> = {};
    for (const unit of living) {
      const card = this.cards.get(unit.id);
      if (!card) continue;
      const isSelected = model.selection.has(unit);
      if (isSelected) {
        selected++;
        counts[unit.kind] = (counts[unit.kind] ?? 0) + 1;
      }
      if (card.root.classList.contains('is-selected') !== isSelected) {
        card.root.classList.toggle('is-selected', isSelected);
        card.root.setAttribute('aria-pressed', String(isSelected));
      }
      const frac = Math.max(0, Math.min(1, unit.hpFrac));
      card.hp.style.transform = `scaleX(${frac.toFixed(3)})`;
      const hpLabel = `${Math.ceil(unit.hp)}`;
      if (card.hpText.textContent !== hpLabel) card.hpText.textContent = hpLabel;
      card.root.classList.toggle('is-hurt', frac < 0.45);
      card.root.classList.toggle('is-critical', frac < 0.22);
    }

    this.railCount.textContent = `${selected} / ${living.length}`;
    const parts: string[] = [];
    for (const kind of ['knight', 'spear', 'militia'] as UnitKind[]) {
      const n = counts[kind];
      if (n) parts.push(`${n} ${UNIT_STATS[kind].short}`);
    }
    this.railSummary.textContent = selected ? parts.join(' · ') : 'NO SELECTION';
    this.railHint.textContent = selected
      ? 'TAP A CARD TO TOGGLE · DOUBLE-TAP THE FIELD TO FOCUS'
      : 'TAP A SOLDIER · DRAG A BOX';
    this.clearSelBtn.disabled = selected === 0;
    this.selectAllBtn.disabled = living.length > 0 && selected === living.length;

    const selectionKey = [...model.selection]
      .map((u) => u.id)
      .sort((a, b) => a - b)
      .join(',');
    if (selectionKey !== this.selectionKey) {
      this.selectionKey = selectionKey;
      const first = [...model.selection].sort((a, b) => a.id - b.id)[0];
      const card = first ? this.cards.get(first.id) : undefined;
      if (card) this.revealCard(card.root);
    }

    for (const btn of this.formationButtons()) {
      const active = btn.dataset.formation === model.formationStyle;
      if (btn.classList.contains('is-active') !== active) {
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      }
    }
    if (this.boxBtn.classList.contains('is-active') !== model.boxSelectMode) {
      this.boxBtn.classList.toggle('is-active', model.boxSelectMode);
      this.boxBtn.setAttribute('aria-pressed', String(model.boxSelectMode));
    }
    const selectedUnits = [...model.selection].filter((u) => u.alive);
    const holding = selectedUnits.length > 0 && selectedUnits.every((u) => u.order === 'hold');
    if (this.holdBtn.classList.contains('is-active') !== holding) {
      this.holdBtn.classList.toggle('is-active', holding);
      this.holdBtn.setAttribute('aria-pressed', String(holding));
    }
  }

  private createCard(unit: Unit): HTMLButtonElement {
    const root = document.createElement('button');
    root.type = 'button';
    root.className = `unit-card kind-${unit.kind}`;
    root.dataset.unitId = String(unit.id);
    root.setAttribute('aria-label', `${UNIT_STATS[unit.kind].name}, ${Math.ceil(unit.hp)} of ${unit.maxHp} hit points`);
    root.setAttribute('aria-pressed', 'false');

    const icon = document.createElement('canvas');
    icon.width = 28;
    icon.height = 28;
    icon.className = 'uc-icon';
    const ctx = icon.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.handlers.getUnitIcon(unit.kind), 0, 0);
    }

    const name = document.createElement('span');
    name.className = 'uc-name';
    name.textContent = UNIT_STATS[unit.kind].name.toUpperCase();

    const hpText = document.createElement('span');
    hpText.className = 'uc-hp-text';
    hpText.textContent = String(Math.ceil(unit.hp));

    const hpWrap = document.createElement('span');
    hpWrap.className = 'uc-hp';
    const hp = document.createElement('i');
    hpWrap.append(hp);

    const check = document.createElement('span');
    check.className = 'uc-check';
    check.textContent = '✓';

    root.append(icon, name, hpText, hpWrap, check);
    this.cards.set(unit.id, { root, hp, hpText, unit });
    return root;
  }

  /** Keep the newly selected card inside the thumb-reachable rail. */
  private revealCard(card: HTMLButtonElement): void {
    const rail = this.unitRail;
    const railRect = rail.getBoundingClientRect();
    const cardRect = card.getBoundingClientRect();
    if (cardRect.left >= railRect.left + 4 && cardRect.right <= railRect.right - 4) return;
    const target = rail.scrollLeft + (cardRect.left - railRect.left) - 8;
    rail.scrollTo({ left: Math.max(0, target), behavior: 'smooth' });
  }

  private syncTooltip(model: HudModel): void {
    const u = model.hovered;
    if (document.body.classList.contains('touch') || !u || !u.alive || model.state !== 'playing') {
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

    // Faint grid keeps the tiny map readable without adding noise.
    ctx.strokeStyle = 'rgba(8, 14, 8, 0.18)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 8; i++) {
      const gx = Math.round((w / 8) * i) + 0.5;
      const gy = Math.round((h / 6) * i) + 0.5;
      if (i < 6) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }
    }

    // Army blips: selected troops read as gold sparks.
    for (const u of model.units) {
      if (!u.alive) continue;
      const x = Math.round(u.x * sx);
      const y = Math.round(u.y * sy);
      const size = u.kind === 'knight' ? 3 : 2;
      ctx.fillStyle = 'rgba(4, 8, 10, 0.55)';
      ctx.fillRect(x - 1, y - 1, size + 2, size + 2);
      if (u.team === 'blue') {
        ctx.fillStyle = u.selected ? '#ffe08a' : '#78b4ff';
        if (u.selected) {
          ctx.fillStyle = 'rgba(255, 224, 138, 0.22)';
          ctx.fillRect(x - 2, y - 2, size + 4, size + 4);
          ctx.fillStyle = '#ffe08a';
        }
      } else {
        ctx.fillStyle = u.hp < u.maxHp * 0.4 ? '#ff8b80' : '#ff5d52';
      }
      ctx.fillRect(x - 0.5, y - 0.5, size, size);
    }

    // Camera rectangle.
    const cam = model.camera;
    const vw = Math.max(5, cam.viewWidth * sx);
    const vh = Math.max(5, cam.viewHeight * sy);
    const cx = cam.x * sx - vw / 2;
    const cy = cam.y * sy - vh / 2;
    const rx = Math.round(cx);
    const ry = Math.round(cy);
    const rw = Math.round(vw);
    const rh = Math.round(vh);

    ctx.fillStyle = 'rgba(240, 232, 200, 0.07)';
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeStyle = 'rgba(8, 12, 16, 0.7)';
    ctx.lineWidth = 1;
    ctx.strokeRect(rx - 0.5, ry - 0.5, rw + 2, rh + 2);
    ctx.strokeStyle = 'rgba(240, 232, 200, 0.92)';
    ctx.strokeRect(rx + 0.5, ry + 0.5, rw, rh);

    // Gold corner brackets.
    const tick = Math.min(6, Math.max(3, Math.min(rw, rh) * 0.18));
    ctx.strokeStyle = 'rgba(233, 197, 104, 0.95)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(rx, ry + tick); ctx.lineTo(rx, ry); ctx.lineTo(rx + tick, ry);
    ctx.moveTo(rx + rw - tick, ry); ctx.lineTo(rx + rw, ry); ctx.lineTo(rx + rw, ry + tick);
    ctx.moveTo(rx + rw, ry + rh - tick); ctx.lineTo(rx + rw, ry + rh); ctx.lineTo(rx + rw - tick, ry + rh);
    ctx.moveTo(rx + tick, ry + rh); ctx.lineTo(rx, ry + rh); ctx.lineTo(rx, ry + rh - tick);
    ctx.stroke();

    // Inner border.
    ctx.strokeStyle = 'rgba(4, 7, 10, 0.65)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
  }

  showQuickMenu(model: QuickMenuModel): void {
    this.clearToast();
    this.qmTitle.textContent = model.title;
    this.qmSub.textContent = model.subtitle;
    this.qmSub.className = `qm-sub team-${model.tone}`;
    this.qmActions.replaceChildren();
    for (const action of model.actions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `qm-action tone-${action.tone}`;
      const label = document.createElement('span');
      label.className = 'qa-label';
      label.textContent = action.label;
      const hint = document.createElement('span');
      hint.className = 'qa-hint';
      hint.textContent = action.hint;
      btn.append(label, hint);
      btn.addEventListener('click', () => {
        this.hideQuickMenu();
        action.onPick();
        this.handlers.onQuickMenuClose();
      });
      this.qmActions.append(btn);
    }

    this.quickMenu.hidden = false;
    this.quickMenu.classList.remove('armed');
    this.quickMenu.classList.add('open');
    const width = this.quickMenu.offsetWidth;
    const height = this.quickMenu.offsetHeight;
    const margin = 10;
    const gap = 18;
    const vw = window.innerWidth;
    const barHeight = this.mobileBar.getBoundingClientRect().height;
    const maxBottom = window.innerHeight - Math.max(barHeight, 0) - 8;
    const maxTop = Math.max(margin, maxBottom - height);
    const clampX = (value: number) => Math.max(margin, Math.min(vw - width - margin, value));
    const clampY = (value: number) => Math.max(margin, Math.min(maxTop, value));

    let left = clampX(model.x - width / 2);
    let top = model.y - height - gap;
    let placement: 'above' | 'below' | 'side' = 'above';

    if (top < margin) {
      const belowTop = model.y + gap;
      if (belowTop <= maxTop) {
        top = belowTop;
        placement = 'below';
      } else {
        // No vertical room: stand beside the touch point so the unit stays visible.
        const right = model.x + gap + width;
        left = clampX(right <= vw - margin ? model.x + gap : model.x - width - gap);
        top = clampY(model.y - height / 2);
        placement = 'side';
      }
    } else {
      top = clampY(top);
    }

    this.quickMenu.style.left = `${Math.round(left)}px`;
    this.quickMenu.style.top = `${Math.round(top)}px`;
    this.quickMenu.classList.toggle('below', placement === 'below');
    this.quickMenu.classList.toggle('side', placement === 'side');
  }

  /** Let the menu take pointer input only after the long-press finger lifts. */
  armQuickMenu(): void {
    if (this.quickMenu.hidden) return;
    this.quickMenu.classList.add('armed');
  }

  hideQuickMenu(): void {
    if (this.quickMenu.hidden) return;
    this.quickMenu.hidden = true;
    this.quickMenu.classList.remove('open', 'below', 'side', 'armed');
  }

  setBoxCount(count: number, x: number, y: number): void {
    this.boxCount.hidden = false;
    this.boxCountValue.textContent = String(count);
    this.boxCount.style.left = `${Math.round(x)}px`;
    this.boxCount.style.top = `${Math.round(y)}px`;
    this.boxCount.classList.toggle('empty', count === 0);
  }

  clearBoxCount(): void {
    this.boxCount.hidden = true;
  }

  pulseAt(x: number, y: number, tone: 'select' | 'order' | 'attack'): void {
    const el = document.createElement('span');
    el.className = `tap-pulse tone-${tone}`;
    el.style.left = `${Math.round(x)}px`;
    el.style.top = `${Math.round(y)}px`;
    this.pulseLayer.append(el);
    el.addEventListener('animationend', () => el.remove(), { once: true });
    window.setTimeout(() => el.remove(), 700);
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

  clearToast(): void {
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    this.toastEl.classList.remove('show');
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
