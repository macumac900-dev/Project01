import type { Game } from './game';
import type { Unit } from './units';

export class Input {
  keys = new Set<string>();
  pointer = { x: 0, y: 0 };
  pointerInside = false;
  dragging = false;
  panning = false;

  private game: Game;
  private canvas: HTMLCanvasElement;
  private dragStart = { x: 0, y: 0 };
  private panLast = { x: 0, y: 0 };
  private activePointer: number | null = null;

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
      this.pointerInside = true;
      this.game.audio.unlock();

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
      }
    });

    canvas.addEventListener('pointermove', (ev) => {
      const p = this.local(ev);
      this.pointer = p;
      this.pointerInside = true;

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
      this.dragging = false;
      this.panning = false;
      this.game.setSelectionBox(null);
      this.activePointer = null;
      void ev;
      this.canvas.style.cursor = 'default';
    });

    canvas.addEventListener('pointerenter', () => {
      this.pointerInside = true;
    });
    canvas.addEventListener('pointerleave', () => {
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
        if (ev.code === 'Space') {
          this.game.centerOnArmy();
        } else if (ev.code === 'KeyF') {
          this.game.selectAllArmy();
        } else if (ev.code === 'KeyH') {
          this.game.toggleHold();
        } else if (ev.code === 'Escape') {
          this.game.clearSelection();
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
      this.game.setSelectionBox(null);
    });
  }
}
