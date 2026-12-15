import type { Game } from './game';
import { haptic } from './haptics';
import type { Unit } from './units';

type TouchMode = 'idle' | 'pending' | 'pan' | 'box' | 'pinch' | 'menu';

interface TouchPoint {
  x: number;
  y: number;
  startX: number;
  startY: number;
  time: number;
}

interface PanSample {
  t: number;
  x: number;
  y: number;
}

export class Input {
  keys = new Set<string>();
  pointer = { x: 0, y: 0 };
  pointerInside = false;
  dragging = false;
  panning = false;
  lastPointerType: 'mouse' | 'touch' = 'mouse';

  private game: Game;
  private canvas: HTMLCanvasElement;
  private dragStart = { x: 0, y: 0 };
  private panLast = { x: 0, y: 0 };
  private activePointer: number | null = null;

  private touches = new Map<number, TouchPoint>();
  private touchMode: TouchMode = 'idle';
  private touchStart = { x: 0, y: 0, time: 0 };
  private touchLast = { x: 0, y: 0 };
  private panSamples: PanSample[] = [];
  private longPressTimer: number | null = null;
  private pressUnit: Unit | null = null;
  private pinch: { ids: [number, number]; startDist: number } | null = null;
  private lastTap = { time: 0, x: 0, y: 0, unitId: -1, selection: [] as Unit[] };
  private lastGroundTap = { time: 0, x: 0, y: 0 };

  constructor(canvas: HTMLCanvasElement, game: Game) {
    this.canvas = canvas;
    this.game = game;
    this.attach();
  }

  clearKeys(): void {
    this.keys.clear();
  }

  setCursor(hovered: Unit | null, selected: boolean): void {
    if (this.dragging || this.panning) return;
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
      this.game.audio.unlock();
      const isTouch = ev.pointerType === 'touch';
      this.lastPointerType = isTouch ? 'touch' : 'mouse';
      this.game.ui.hideQuickMenu();

      if (isTouch) {
        this.touchDown(ev, p);
        return;
      }

      this.pointerInside = true;
      if (ev.button === 0) {
        if (this.game.state !== 'playing') return;
        ev.preventDefault();
        this.activePointer = ev.pointerId;
        canvas.setPointerCapture(ev.pointerId);
        this.dragging = true;
        this.dragStart = p;
        this.game.setSelectionBox({ ax: p.x, ay: p.y, bx: p.x, by: p.y, active: true });
        canvas.style.cursor = 'crosshair';
      } else if (ev.button === 1) {
        ev.preventDefault();
        this.activePointer = ev.pointerId;
        canvas.setPointerCapture(ev.pointerId);
        this.panning = true;
        this.panLast = p;
        canvas.style.cursor = 'grabbing';
      } else if (ev.button === 2) {
        ev.preventDefault();
        if (this.game.state !== 'playing') return;
        this.game.commandAt(p.x, p.y);
        this.game.updatePointer(p.x, p.y);
        haptic(10);
      }
    });

    canvas.addEventListener('pointermove', (ev) => {
      if (this.touches.has(ev.pointerId) || (ev.pointerType === 'touch' && this.touchMode !== 'idle')) {
        this.touchMove(ev);
        return;
      }
      if (ev.pointerType === 'touch') {
        // A stray touch move should never drive the desktop hover cursor.
        return;
      }
      const p = this.local(ev);
      this.pointer = p;
      this.pointerInside = true;
      this.lastPointerType = 'mouse';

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

    canvas.addEventListener('pointerup', (ev) => {
      if (this.touches.has(ev.pointerId)) {
        this.touchUp(ev);
        return;
      }
      if (ev.pointerType === 'touch') return;
      const p = this.local(ev);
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
    });

    canvas.addEventListener('pointercancel', (ev) => {
      if (this.touches.has(ev.pointerId)) {
        this.cancelTouch();
        return;
      }
      this.dragging = false;
      this.panning = false;
      this.game.setSelectionBox(null);
      this.activePointer = null;
      this.canvas.style.cursor = 'default';
    });

    canvas.addEventListener('pointerenter', (ev) => {
      if (ev.pointerType === 'touch') return;
      this.pointerInside = true;
    });
    canvas.addEventListener('pointerleave', (ev) => {
      if (ev.pointerType === 'touch') return;
      this.pointerInside = false;
      this.game.hovered = null;
      this.game.hoverWorld = null;
    });

    canvas.addEventListener(
      'wheel',
      (ev) => {
        ev.preventDefault();
        this.game.ui.hideQuickMenu();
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
        if (ev.code === 'Space') {
          this.game.centerOnArmy();
        } else if (ev.code === 'KeyF') {
          this.game.selectAllArmy();
        } else if (ev.code === 'KeyH') {
          this.game.toggleHold();
        } else if (ev.code === 'Escape') {
          this.game.clearSelection();
          this.game.ui.hideQuickMenu();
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
      this.cancelLongPress();
      this.pressUnit = null;
      this.touches.clear();
      this.touchMode = 'idle';
      this.pinch = null;
      this.game.camera.endPinch();
      this.game.setSelectionBox(null);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Touch gestures                                                     */
  /* ------------------------------------------------------------------ */

  private touchDown(ev: PointerEvent, p: { x: number; y: number }): void {
    ev.preventDefault();
    this.pointerInside = false;
    this.game.camera.stopMotion();
    this.game.hovered = null;
    this.game.hoverWorld = null;

    this.touches.set(ev.pointerId, { x: p.x, y: p.y, startX: p.x, startY: p.y, time: performance.now() });
    try {
      this.canvas.setPointerCapture(ev.pointerId);
    } catch {
      /* ignore */
    }

    if (this.touches.size === 1) {
      if (this.game.state !== 'playing') return;
      this.touchMode = 'pending';
      this.touchStart = { x: p.x, y: p.y, time: performance.now() };
      this.touchLast = { x: p.x, y: p.y };
      this.panSamples = [{ t: performance.now(), x: p.x, y: p.y }];
      // Remember what was under the finger at press time: a unit may keep
      // moving during the hold, and the menu should still open on it.
      this.pressUnit = this.game.pickUnit(this.game.camera.screenToWorld(p.x, p.y));
      this.scheduleLongPress();
    } else if (this.touches.size === 2) {
      this.cancelLongPress();
      this.pressUnit = null;
      this.game.setSelectionBox(null);
      this.dragging = false;
      this.panning = false;
      const points = [...this.touches.entries()];
      const a = points[0];
      const b = points[1];
      const dist = Math.max(24, Math.hypot(b[1].x - a[1].x, b[1].y - a[1].y));
      this.pinch = { ids: [a[0], b[0]], startDist: dist };
      this.touchMode = 'pinch';
      this.game.camera.beginPinch((a[1].x + b[1].x) / 2, (a[1].y + b[1].y) / 2);
    }
  }

  private touchMove(ev: PointerEvent): void {
    const t = this.touches.get(ev.pointerId);
    if (!t) return;
    ev.preventDefault();
    const p = this.local(ev);
    t.x = p.x;
    t.y = p.y;

    if (this.touchMode === 'pinch') {
      this.updatePinch();
      return;
    }
    if (this.touchMode === 'menu') return;

    const dist = Math.hypot(p.x - this.touchStart.x, p.y - this.touchStart.y);
    const threshold = this.game.boxSelect ? 8 : 12;

    if (this.touchMode === 'pending') {
      if (dist < threshold) return;
      this.cancelLongPress();
      if (this.game.boxSelect) {
        this.touchMode = 'box';
        this.dragging = true;
        this.game.setSelectionBox({
          ax: this.touchStart.x,
          ay: this.touchStart.y,
          bx: p.x,
          by: p.y,
          active: true,
        });
      } else {
        this.touchMode = 'pan';
        this.panning = true;
        this.touchLast = { x: p.x, y: p.y };
        this.panSamples = [{ t: performance.now(), x: p.x, y: p.y }];
      }
      return;
    }

    if (this.touchMode === 'box') {
      this.game.setSelectionBox({
        ax: this.touchStart.x,
        ay: this.touchStart.y,
        bx: p.x,
        by: p.y,
        active: true,
      });
      return;
    }

    if (this.touchMode === 'pan') {
      this.game.panByScreen(p.x - this.touchLast.x, p.y - this.touchLast.y);
      this.touchLast = { x: p.x, y: p.y };
      const now = performance.now();
      this.panSamples.push({ t: now, x: p.x, y: p.y });
      while (this.panSamples.length > 2 && now - this.panSamples[0].t > 130) this.panSamples.shift();
    }
  }

  private touchUp(ev: PointerEvent): void {
    const p = this.local(ev);
    this.touches.delete(ev.pointerId);
    try {
      this.canvas.releasePointerCapture(ev.pointerId);
    } catch {
      /* ignore */
    }

    if (this.touchMode === 'pinch') {
      this.game.camera.endPinch();
      this.pinch = null;
      if (this.touches.size === 1) {
        // Continue with the remaining finger as a pan, never as a tap.
        const remaining = [...this.touches.values()][0];
        this.touchMode = 'pan';
        this.panning = true;
        this.touchStart = { x: remaining.x, y: remaining.y, time: performance.now() };
        this.touchLast = { x: remaining.x, y: remaining.y };
        this.panSamples = [{ t: performance.now(), x: remaining.x, y: remaining.y }];
      } else {
        this.touchMode = 'idle';
        this.panning = false;
      }
      this.pointerInside = false;
      return;
    }

    if (this.touchMode === 'pending') {
      this.cancelLongPress();
      const dist = Math.hypot(p.x - this.touchStart.x, p.y - this.touchStart.y);
      if (dist <= 12) this.handleTap(p.x, p.y);
    } else if (this.touchMode === 'box') {
      this.cancelLongPress();
      this.game.selectBox(this.touchStart.x, this.touchStart.y, p.x, p.y, false);
      this.game.setSelectionBox(null);
      this.game.setBoxSelect(false, false);
      this.game.pulseSelection();
      haptic(10);
    } else if (this.touchMode === 'pan') {
      this.finishPan();
    }

    this.touchMode = 'idle';
    this.dragging = false;
    this.panning = false;
    this.pointerInside = false;
  }

  private cancelTouch(): void {
    this.cancelLongPress();
    this.pressUnit = null;
    this.touches.clear();
    this.touchMode = 'idle';
    this.dragging = false;
    this.panning = false;
    this.pinch = null;
    this.game.camera.endPinch();
    this.game.setSelectionBox(null);
  }

  private updatePinch(): void {
    if (!this.pinch) return;
    const a = this.touches.get(this.pinch.ids[0]);
    const b = this.touches.get(this.pinch.ids[1]);
    if (!a || !b) return;
    const dist = Math.max(24, Math.hypot(b.x - a.x, b.y - a.y));
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;
    this.game.camera.updatePinch(dist / this.pinch.startDist, midX, midY);
  }

  private finishPan(): void {
    const now = performance.now();
    const samples = this.panSamples.filter((s) => now - s.t < 140);
    if (samples.length < 2) return;
    const first = samples[0];
    const last = samples[samples.length - 1];
    const dt = (last.t - first.t) / 1000;
    if (dt < 0.012) return;
    const screenVx = (last.x - first.x) / dt;
    const screenVy = (last.y - first.y) / dt;
    if (Math.hypot(screenVx, screenVy) < 70) return;
    const zoom = this.game.camera.zoom || 1;
    this.game.camera.flick(-screenVx / zoom, -screenVy / zoom);
  }

  private scheduleLongPress(): void {
    this.cancelLongPress();
    this.longPressTimer = window.setTimeout(() => {
      this.longPressTimer = null;
      if (this.touchMode !== 'pending' || this.touches.size !== 1) return;
      const point = [...this.touches.values()][0];
      const unit = this.pressUnit && this.pressUnit.alive ? this.pressUnit : this.game.pickUnit(this.game.camera.screenToWorld(point.x, point.y));
      this.pressUnit = null;
      if (!unit) return;
      this.touchMode = 'menu';
      this.dragging = false;
      this.panning = false;
      this.game.ui.showQuickMenu(unit, point.x, point.y, this.game.selection.size > 0);
      haptic([10, 26, 10]);
    }, 430);
  }

  private cancelLongPress(): void {
    if (this.longPressTimer !== null) {
      window.clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
    }
  }

  private handleTap(sx: number, sy: number): void {
    const now = performance.now();
    const world = this.game.camera.screenToWorld(sx, sy);
    const own = this.game.pickUnit(world, 'blue');
    const enemy = this.game.pickUnit(world, 'red');

    if (
      own &&
      now - this.lastTap.time < 330 &&
      this.lastTap.unitId === own.id &&
      Math.hypot(sx - this.lastTap.x, sy - this.lastTap.y) < 34
    ) {
      const previous = this.lastTap.selection.filter((u) => u.alive);
      if (previous.length) this.game.selectUnits(previous, false);
      else this.game.selectUnits([own], false);
      this.game.pulseSelection();
      this.game.focusSelection();
      this.game.ui.tapRipple(sx, sy, 'focus');
      haptic(12);
      this.lastTap.time = 0;
      return;
    }

    if (own) {
      const previous = [...this.game.selection];
      this.game.selectUnits([own], false);
      this.game.pulseSelection();
      this.game.audio.play('select');
      this.game.ui.tapRipple(sx, sy, 'select');
      haptic(9);
      this.lastTap = { time: now, x: sx, y: sy, unitId: own.id, selection: previous };
      this.lastGroundTap.time = 0;
      return;
    }

    this.lastTap.time = 0;

    if (enemy) {
      this.lastGroundTap.time = 0;
      if (this.game.selection.size) {
        this.game.attackUnit(enemy);
        this.game.ui.tapRipple(sx, sy, 'attack');
      } else {
        this.game.ui.toast('SELECT UNITS TO ATTACK', 1300);
        haptic(14);
      }
      return;
    }

    // Double-tap open ground snaps the camera to the selected force.
    const doubleGround =
      now - this.lastGroundTap.time < 320 && Math.hypot(sx - this.lastGroundTap.x, sy - this.lastGroundTap.y) < 36;
    if (this.game.selection.size && doubleGround) {
      this.game.focusSelection();
      this.game.ui.tapRipple(sx, sy, 'focus');
      haptic(12);
      this.lastGroundTap.time = 0;
      return;
    }

    if (this.game.selection.size) {
      this.game.commandAt(sx, sy);
      this.game.ui.tapRipple(sx, sy, 'move');
      haptic(10);
      this.lastGroundTap = { time: now, x: sx, y: sy };
    } else {
      this.game.clearSelection();
    }
  }
}
