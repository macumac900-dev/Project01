import type { Game } from './game';
import { haptic, isCoarsePointer } from './feedback';
import type { Unit } from './units';

type PointerKind = 'mouse' | 'touch' | 'pen';
type TouchMode = 'idle' | 'pending' | 'pan' | 'box' | 'pinch' | 'menu';

interface TouchPoint {
  x: number;
  y: number;
  lastX: number;
  lastY: number;
  startX: number;
  startY: number;
}

const TAP_SLOP = 8;
const LONG_PRESS_MS = 430;
const DOUBLE_TAP_MS = 340;
const DOUBLE_TAP_DIST = 42;

export class Input {
  keys = new Set<string>();
  pointer = { x: 0, y: 0 };
  pointerInside = false;
  pointerType: PointerKind = 'mouse';
  isTouchDevice = isCoarsePointer();
  dragging = false;
  panning = false;

  private game: Game;
  private canvas: HTMLCanvasElement;
  private dragStart = { x: 0, y: 0 };
  private panLast = { x: 0, y: 0 };
  private activePointer: number | null = null;

  private touches = new Map<number, TouchPoint>();
  private touchMode: TouchMode = 'idle';
  private touchMoved = false;
  private longPressTimer: number | null = null;
  private longPressId: number | null = null;
  private longPressUnit: Unit | null = null;
  private suppressTap = false;

  private pinchStartDist = 1;
  private pinchStartZoom = 1;
  private pinchLastMid = { x: 0, y: 0 };

  private panVX = 0;
  private panVY = 0;
  private panSampleTime = 0;

  private lastTap = { time: 0, x: 0, y: 0, selected: false };

  constructor(canvas: HTMLCanvasElement, game: Game) {
    this.canvas = canvas;
    this.game = game;
    this.attach();
  }

  clearKeys(): void {
    this.keys.clear();
    this.cancelLongPress();
  }

  setCursor(hovered: Unit | null, selected: boolean): void {
    if (this.pointerType !== 'mouse' || this.dragging || this.panning) return;
    if (hovered) {
      this.canvas.style.cursor = hovered.team === 'red' ? 'crosshair' : selected ? 'default' : 'pointer';
    } else {
      this.canvas.style.cursor = 'default';
    }
  }

  private local(ev: PointerEvent | MouseEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
  }

  private attach(): void {
    const canvas = this.canvas;

    canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());

    canvas.addEventListener('pointerdown', (ev) => {
      const p = this.local(ev);
      this.pointer = p;
      this.pointerInside = true;
      this.pointerType = ev.pointerType === 'touch' ? 'touch' : ev.pointerType === 'pen' ? 'pen' : 'mouse';
      this.game.audio.unlock();

      if (this.game.ui.isQuickMenuOpen()) {
        ev.preventDefault();
        this.game.closeQuickMenu();
        return;
      }

      if (this.pointerType === 'touch') {
        this.onTouchDown(ev, p);
      } else {
        this.onMouseDown(ev, p);
      }
    });

    canvas.addEventListener('pointermove', (ev) => {
      const p = this.local(ev);
      this.pointer = p;
      this.pointerInside = true;

      if (ev.pointerType === 'touch') {
        this.onTouchMove(ev, p);
        return;
      }

      this.pointerType = ev.pointerType === 'pen' ? 'pen' : 'mouse';
      if (this.dragging) {
        this.game.setSelectionBox({ ax: this.dragStart.x, ay: this.dragStart.y, bx: p.x, by: p.y, active: true });
      }
      if (this.panning) {
        this.game.panByScreen(p.x - this.panLast.x, p.y - this.panLast.y);
        this.panLast = p;
        return;
      }
      this.game.updatePointer(p.x, p.y);
    });

    const finishPointer = (ev: PointerEvent) => {
      const p = this.local(ev);
      if (ev.pointerType === 'touch' || this.touches.has(ev.pointerId)) {
        this.onTouchUp(ev, p);
        return;
      }
      if (this.dragging) {
        this.dragging = false;
        const dist = Math.hypot(p.x - this.dragStart.x, p.y - this.dragStart.y);
        if (dist > 5) {
          this.game.selectBox(this.dragStart.x, this.dragStart.y, p.x, p.y, ev.shiftKey);
        } else {
          this.game.selectAt(p.x, p.y, ev.shiftKey);
        }
        this.game.setSelectionBox(null);
      }
      if (this.panning) {
        this.panning = false;
      }
      if (this.activePointer !== null) {
        try {
          canvas.releasePointerCapture(this.activePointer);
        } catch {
          /* ignore */
        }
        this.activePointer = null;
      }
      this.game.updatePointer(p.x, p.y);
      this.canvas.style.cursor = 'default';
    };

    canvas.addEventListener('pointerup', finishPointer);
    canvas.addEventListener('pointercancel', (ev) => {
      if (ev.pointerType === 'touch') {
        this.cancelTouch(ev.pointerId);
        return;
      }
      this.dragging = false;
      this.panning = false;
      this.game.setSelectionBox(null);
      this.activePointer = null;
      this.canvas.style.cursor = 'default';
    });

    canvas.addEventListener('pointerenter', () => {
      this.pointerInside = true;
    });
    canvas.addEventListener('pointerleave', () => {
      if (this.pointerType === 'touch') return;
      this.pointerInside = false;
      this.game.hovered = null;
      this.game.hoverWorld = null;
    });

    canvas.addEventListener(
      'wheel',
      (ev) => {
        ev.preventDefault();
        const p = this.local(ev);
        this.game.zoomAt(p.x, p.y, ev.deltaY);
      },
      { passive: false },
    );

    window.addEventListener('keydown', (ev) => {
      const tag = (ev.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (ev.code === 'Space' || ev.code.startsWith('Arrow')) ev.preventDefault();

      if (!ev.repeat) {
        if (ev.code === 'Escape') {
          if (this.game.ui.isQuickMenuOpen()) {
            this.game.closeQuickMenu();
            return;
          }
          this.game.clearSelection();
        } else if (ev.code === 'Space') {
          this.game.centerOnArmy();
        } else if (ev.code === 'KeyF') {
          this.game.selectAllArmy();
        } else if (ev.code === 'KeyH') {
          this.game.toggleHold();
        } else if (ev.code === 'KeyR' && this.game.state !== 'playing') {
          this.game.restart();
        } else if (ev.code === 'Equal' || ev.code === 'NumpadAdd') {
          this.game.zoomAt(window.innerWidth / 2, window.innerHeight / 2, -240);
        } else if (ev.code === 'Minus' || ev.code === 'NumpadSubtract') {
          this.game.zoomAt(window.innerWidth / 2, window.innerHeight / 2, 240);
        } else if (/^Digit[1-5]$/.test(ev.code)) {
          const n = Number(ev.code.slice(5));
          if (ev.ctrlKey || ev.metaKey) {
            ev.preventDefault();
            this.game.storeGroup(n);
          } else if (this.game.state === 'playing') {
            this.game.recallGroup(n, ev.shiftKey);
          }
        }
      }
      this.keys.add(ev.code);
    });

    window.addEventListener('keyup', (ev) => {
      this.keys.delete(ev.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.dragging = false;
      this.panning = false;
      this.clearTouches();
      this.game.setSelectionBox(null);
      this.game.ui.clearBoxCount();
    });
  }

  /* ------------------------------------------------------------------ */
  /* Mouse / pen                                                        */
  /* ------------------------------------------------------------------ */

  private onMouseDown(ev: PointerEvent, p: { x: number; y: number }): void {
    if (ev.button === 0) {
      if (this.game.state !== 'playing') return;
      ev.preventDefault();
      this.activePointer = ev.pointerId;
      this.canvas.setPointerCapture(ev.pointerId);
      this.dragging = true;
      this.dragStart = p;
      this.game.setSelectionBox({ ax: p.x, ay: p.y, bx: p.x, by: p.y, active: true });
      this.canvas.style.cursor = 'crosshair';
    } else if (ev.button === 1) {
      ev.preventDefault();
      this.activePointer = ev.pointerId;
      this.canvas.setPointerCapture(ev.pointerId);
      this.panning = true;
      this.panLast = p;
      this.canvas.style.cursor = 'grabbing';
    } else if (ev.button === 2) {
      ev.preventDefault();
      if (this.game.state !== 'playing') return;
      this.game.commandAt(p.x, p.y);
      this.game.updatePointer(p.x, p.y);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Touch gestures                                                     */
  /* ------------------------------------------------------------------ */

  private onTouchDown(ev: PointerEvent, p: { x: number; y: number }): void {
    if (this.game.state !== 'playing') return;
    ev.preventDefault();
    // Touching the field outside an open action menu dismisses it.
    if (this.game.ui.isQuickMenuOpen()) this.game.closeQuickMenu();
    this.canvas.setPointerCapture(ev.pointerId);

    const point: TouchPoint = { x: p.x, y: p.y, lastX: p.x, lastY: p.y, startX: p.x, startY: p.y };
    this.touches.set(ev.pointerId, point);

    if (this.touches.size >= 2) {
      this.beginPinch();
      return;
    }

    this.touchMode = 'pending';
    this.touchMoved = false;
    this.suppressTap = false;
    this.panVX = 0;
    this.panVY = 0;
    this.panSampleTime = performance.now();

    const world = this.game.camera.screenToWorld(p.x, p.y);
    const pressed = this.game.pickUnit(world, undefined, 10);
    if (pressed) {
      this.cancelLongPress();
      this.longPressId = ev.pointerId;
      // Remember the actual unit: it may march out from under the finger
      // before the long-press timer elapses.
      this.longPressUnit = pressed;
      this.longPressTimer = window.setTimeout(() => this.fireLongPress(ev.pointerId), LONG_PRESS_MS);
    }
  }

  private onTouchMove(ev: PointerEvent, p: { x: number; y: number }): void {
    const point = this.touches.get(ev.pointerId);
    if (!point) return;
    point.x = p.x;
    point.y = p.y;

    if (this.touchMode === 'menu' || this.touchMode === 'idle') {
      point.lastX = p.x;
      point.lastY = p.y;
      return;
    }

    if (this.touchMode === 'pinch') {
      this.updatePinch();
      point.lastX = p.x;
      point.lastY = p.y;
      return;
    }

    const dx = p.x - point.lastX;
    const dy = p.y - point.lastY;
    point.lastX = p.x;
    point.lastY = p.y;

    if (this.touchMode === 'pending') {
      const travelled = Math.hypot(p.x - point.startX, p.y - point.startY);
      if (travelled <= TAP_SLOP) return;
      this.cancelLongPress();
      this.touchMoved = true;
      const worldStart = this.game.camera.screenToWorld(point.startX, point.startY);
      const startedOnTroop = Boolean(this.game.pickUnit(worldStart, 'blue', 16));
      // Starting a drag on one of your soldiers draws a selection box instead
      // of panning, so selecting never yanks the camera by accident.
      if (this.game.boxSelectMode || startedOnTroop) {
        this.touchMode = 'box';
        this.updateSelectionBox(point.startX, point.startY, p.x, p.y);
        haptic(5);
      } else {
        this.touchMode = 'pan';
        this.game.camera.beginDrag();
      }
      return;
    }

    if (this.touchMode === 'box') {
      this.updateSelectionBox(point.startX, point.startY, p.x, p.y);
      return;
    }

    if (this.touchMode === 'pan') {
      const now = performance.now();
      const dt = Math.max(8, now - this.panSampleTime);
      // Exponential smoothing keeps a flick from feeling twitchy.
      this.panVX = this.panVX * 0.55 + (dx / dt) * 1000 * 0.45;
      this.panVY = this.panVY * 0.55 + (dy / dt) * 1000 * 0.45;
      this.panSampleTime = now;
      this.game.camera.dragPan(-dx / this.game.camera.zoom, -dy / this.game.camera.zoom);
    }
  }

  private onTouchUp(ev: PointerEvent, p: { x: number; y: number }): void {
    const point = this.touches.get(ev.pointerId);
    if (!point) return;
    point.x = p.x;
    point.y = p.y;
    this.touches.delete(ev.pointerId);
    try {
      this.canvas.releasePointerCapture(ev.pointerId);
    } catch {
      /* ignore */
    }

    if (this.touchMode === 'menu') {
      this.cancelLongPress();
      if (!this.touches.size) {
        this.touchMode = 'idle';
        // The release that ends a long press must not activate the menu item
        // that appeared beneath the finger.
        window.setTimeout(() => this.game.ui.armQuickMenu(), 180);
      }
      return;
    }

    if (this.touchMode === 'pinch') {
      this.cancelLongPress();
      if (this.touches.size === 1) {
        const only = [...this.touches.values()][0];
        only.lastX = only.x;
        only.lastY = only.y;
        this.touchMode = 'pan';
        this.panVX = 0;
        this.panVY = 0;
        this.panSampleTime = performance.now();
      } else if (!this.touches.size) {
        this.touchMode = 'idle';
      }
      return;
    }

    if (this.touchMode === 'pending') {
      this.cancelLongPress();
      if (!this.touchMoved && !this.suppressTap) {
        this.handleTap(p.x, p.y);
      }
      this.touchMode = 'idle';
      this.game.setSelectionBox(null);
      this.game.ui.clearBoxCount();
      return;
    }

    if (this.touchMode === 'box') {
      this.game.ui.clearBoxCount();
      const count = this.game.selectBox(point.startX, point.startY, p.x, p.y, false);
      this.game.setSelectionBox(null);
      if (count > 0) {
        this.game.ui.pulseAt((point.startX + p.x) / 2, (point.startY + p.y) / 2, 'select');
        this.game.ui.toast(`${count} ${count === 1 ? 'SOLDIER' : 'SOLDIERS'} SELECTED`, 1000);
        haptic(8);
      }
      this.touchMode = 'idle';
      return;
    }

    if (this.touchMode === 'pan') {
      this.game.camera.fling(-this.panVX / this.game.camera.zoom, -this.panVY / this.game.camera.zoom);
      this.touchMode = 'idle';
      return;
    }

    this.touchMode = 'idle';
  }

  private updateSelectionBox(ax: number, ay: number, bx: number, by: number): void {
    this.game.setSelectionBox({ ax, ay, bx, by, active: true });
    const count = this.game.countBoxUnits(ax, ay, bx, by);
    this.game.ui.setBoxCount(count, (ax + bx) / 2, (ay + by) / 2);
  }

  private beginPinch(): void {
    this.cancelLongPress();
    this.game.setSelectionBox(null);
    this.game.ui.clearBoxCount();
    this.touchMode = 'pinch';
    this.touchMoved = true;
    this.suppressTap = true;
    this.pinchStartZoom = this.game.camera.targetZoom;
    this.game.camera.beginDrag();
    const points = [...this.touches.values()];
    if (points.length < 2) return;
    this.pinchStartDist = Math.max(1, Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y));
    this.pinchLastMid = {
      x: (points[0].x + points[1].x) / 2,
      y: (points[0].y + points[1].y) / 2,
    };
  }

  private updatePinch(): void {
    const points = [...this.touches.values()];
    if (points.length < 2) return;
    const dist = Math.max(1, Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y));
    const mid = {
      x: (points[0].x + points[1].x) / 2,
      y: (points[0].y + points[1].y) / 2,
    };
    this.game.panByScreen(mid.x - this.pinchLastMid.x, mid.y - this.pinchLastMid.y);
    this.game.camera.pinchTo(
      this.pinchStartZoom * (dist / this.pinchStartDist),
      mid.x,
      mid.y,
    );
    this.pinchLastMid = mid;
  }

  private handleTap(x: number, y: number): void {
    const now = performance.now();
    const isDouble =
      this.lastTap.selected &&
      now - this.lastTap.time < DOUBLE_TAP_MS &&
      Math.hypot(x - this.lastTap.x, y - this.lastTap.y) < DOUBLE_TAP_DIST;

    if (isDouble && this.game.selection.size) {
      this.game.focusSelection();
      this.lastTap = { time: 0, x, y, selected: false };
      return;
    }

    const result = this.game.tapAt(x, y);
    this.lastTap = { time: now, x, y, selected: result === 'select' };
  }

  private fireLongPress(id: number): void {
    this.longPressTimer = null;
    if (this.touchMode !== 'pending' || !this.touches.has(id)) return;
    const point = this.touches.get(id);
    if (!point) return;
    this.touchMode = 'menu';
    this.suppressTap = true;
    const opened = this.game.openQuickMenu(point.x, point.y, this.longPressUnit ?? undefined);
    this.longPressUnit = null;
    if (opened) {
      haptic(16);
    } else {
      this.touchMode = 'idle';
    }
  }

  private cancelTouch(id: number): void {
    this.cancelLongPress();
    this.touches.delete(id);
    this.game.setSelectionBox(null);
    this.game.ui.clearBoxCount();
    if (!this.touches.size) {
      this.touchMode = 'idle';
      if (this.game.ui.isQuickMenuOpen()) {
        window.setTimeout(() => this.game.ui.armQuickMenu(), 180);
      }
    }
  }

  private clearTouches(): void {
    this.cancelLongPress();
    this.touches.clear();
    this.touchMode = 'idle';
  }

  private cancelLongPress(): void {
    if (this.longPressTimer !== null) {
      window.clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
    }
    this.longPressId = null;
    this.longPressUnit = null;
  }
}
