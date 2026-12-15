import type { Vec } from './types';
import type { World } from './terrain';

export class Camera {
  x: number;
  y: number;
  zoom = 2.2;
  targetZoom = 2.2;
  minZoom = 1.1;
  maxZoom = 4.4;
  shake = 0;
  renderX = 0;
  renderY = 0;

  private world: World;
  private screenW = 1280;
  private screenH = 720;
  private vx = 0;
  private vy = 0;
  private flingX = 0;
  private flingY = 0;
  private anchor: { sx: number; sy: number; wx: number; wy: number } | null = null;
  private focusTarget: { x: number; y: number; zoom: number } | null = null;

  constructor(world: World) {
    this.world = world;
    this.x = world.start.x;
    this.y = world.start.y;
  }

  resize(w: number, h: number): void {
    this.screenW = w;
    this.screenH = h;
    this.clamp();
  }

  get viewWidth(): number {
    return this.screenW / this.zoom;
  }

  get viewHeight(): number {
    return this.screenH / this.zoom;
  }

  setZoom(z: number): void {
    this.zoom = z;
    this.targetZoom = z;
    this.anchor = null;
    this.focusTarget = null;
    this.flingX = 0;
    this.flingY = 0;
    this.clamp();
  }

  screenToWorld(sx: number, sy: number): Vec {
    return {
      x: this.x + (sx - this.screenW / 2) / this.zoom,
      y: this.y + (sy - this.screenH / 2) / this.zoom,
    };
  }

  worldToScreen(wx: number, wy: number): Vec {
    return {
      x: (wx - this.x) * this.zoom + this.screenW / 2,
      y: (wy - this.y) * this.zoom + this.screenH / 2,
    };
  }

  zoomBy(delta: number, sx: number, sy: number): void {
    const before = this.screenToWorld(sx, sy);
    this.targetZoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.targetZoom * Math.exp(-delta * 0.0013)));
    this.anchor = { sx, sy, wx: before.x, wy: before.y };
    this.focusTarget = null;
    this.flingX = 0;
    this.flingY = 0;
  }

  /** Direct pinch target: keep the world point under the pinch midpoint steady. */
  pinchTo(zoom: number, sx: number, sy: number): void {
    const before = this.screenToWorld(sx, sy);
    this.targetZoom = Math.max(this.minZoom, Math.min(this.maxZoom, zoom));
    this.anchor = { sx, sy, wx: before.x, wy: before.y };
    this.focusTarget = null;
    this.flingX = 0;
    this.flingY = 0;
    this.vx = 0;
    this.vy = 0;
  }

  beginDrag(): void {
    this.flingX = 0;
    this.flingY = 0;
    this.vx = 0;
    this.vy = 0;
    this.focusTarget = null;
    this.anchor = null;
  }

  /** Finger-follow panning: direct tracking, with momentum handed off on release. */
  dragPan(dx: number, dy: number): void {
    this.x += dx;
    this.y += dy;
    this.anchor = null;
    this.focusTarget = null;
    this.clamp();
  }

  fling(wx: number, wy: number): void {
    const len = Math.hypot(wx, wy);
    const max = 520;
    if (len < 18) {
      this.flingX = 0;
      this.flingY = 0;
      return;
    }
    const scale = Math.min(1, max / len);
    this.flingX = wx * scale;
    this.flingY = wy * scale;
  }

  /** Smoothly ease the camera to a new focus without feeling floaty. */
  flyTo(x: number, y: number, zoom = this.targetZoom): void {
    this.focusTarget = { x, y, zoom: Math.max(this.minZoom, Math.min(this.maxZoom, zoom)) };
    this.flingX = 0;
    this.flingY = 0;
    this.vx = 0;
    this.vy = 0;
    this.anchor = null;
    this.clamp();
  }

  addShake(amount: number): void {
    this.shake = Math.min(6, this.shake + amount);
  }

  centerOn(x: number, y: number): void {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.flingX = 0;
    this.flingY = 0;
    this.focusTarget = null;
    this.anchor = null;
    this.clamp();
  }

  pan(dx: number, dy: number): void {
    this.x += dx;
    this.y += dy;
    this.anchor = null;
    this.focusTarget = null;
    this.clamp();
  }

  update(dt: number, keys: Set<string>, edge: { x: number; y: number } | null): void {
    let ix = 0;
    let iy = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) iy -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) iy += 1;

    if (ix !== 0 || iy !== 0) {
      const inv = 1 / Math.hypot(ix, iy);
      ix *= inv;
      iy *= inv;
      this.anchor = null;
    }

    // Edge scrolling: gentle and only while the pointer is near a border.
    if (edge) {
      const margin = 26;
      let ex = 0;
      let ey = 0;
      if (edge.x < margin) ex = -(1 - edge.x / margin);
      else if (edge.x > this.screenW - margin) ex = 1 - (this.screenW - edge.x) / margin;
      if (edge.y < margin) ey = -(1 - edge.y / margin);
      else if (edge.y > this.screenH - margin) ey = 1 - (this.screenH - edge.y) / margin;
      ix += ex * 1.15;
      iy += ey * 1.15;
    }

    const hasManualInput = ix !== 0 || iy !== 0;
    if (hasManualInput) {
      this.focusTarget = null;
      this.flingX = 0;
      this.flingY = 0;
    }

    // Double-tap focus: quick ease, then a clean stop.
    if (this.focusTarget) {
      const target = this.focusTarget;
      const k = Math.min(1, dt * 9);
      this.x += (target.x - this.x) * k;
      this.y += (target.y - this.y) * k;
      this.targetZoom = target.zoom;
      this.anchor = null;
      this.vx = 0;
      this.vy = 0;
      if (Math.abs(target.x - this.x) < 0.6 && Math.abs(target.y - this.y) < 0.6) {
        this.x = target.x;
        this.y = target.y;
        this.focusTarget = null;
      }
      this.clamp();
    }

    // Smooth zoom around the cursor / pinch centre.
    if (Math.abs(this.targetZoom - this.zoom) > 0.0005) {
      this.zoom += (this.targetZoom - this.zoom) * Math.min(1, dt * 15);
      if (this.anchor) {
        this.x = this.anchor.wx - (this.anchor.sx - this.screenW / 2) / this.zoom;
        this.y = this.anchor.wy - (this.anchor.sy - this.screenH / 2) / this.zoom;
      }
      if (Math.abs(this.targetZoom - this.zoom) < 0.0025) {
        this.zoom = this.targetZoom;
        this.anchor = null;
      }
    } else {
      this.zoom = this.targetZoom;
      this.anchor = null;
    }

    if (!this.focusTarget) {
      const accel = 16;
      const speed = 1120 / this.zoom;
      const tvx = ix * speed;
      const tvy = iy * speed;
      this.vx += (tvx - this.vx) * Math.min(1, dt * accel);
      this.vy += (tvy - this.vy) * Math.min(1, dt * accel);
      if (Math.abs(this.vx) < 0.5 && ix === 0) this.vx = 0;
      if (Math.abs(this.vy) < 0.5 && iy === 0) this.vy = 0;

      // Inertia continues briefly after a touch pan is released. A firmer
      // decay keeps a flick controlled instead of skidding across the map.
      const decay = Math.exp(-dt * 5.8);
      this.x += (this.vx + this.flingX) * dt;
      this.y += (this.vy + this.flingY) * dt;
      this.flingX *= decay;
      this.flingY *= decay;
      if (Math.hypot(this.flingX, this.flingY) < 2) {
        this.flingX = 0;
        this.flingY = 0;
      }
    }

    this.clamp();

    this.shake *= Math.exp(-dt * 9);
    if (this.shake < 0.05) this.shake = 0;
    const s = this.shake / this.zoom;
    this.renderX = this.x + (Math.random() * 2 - 1) * s;
    this.renderY = this.y + (Math.random() * 2 - 1) * s;
  }

  clamp(): void {
    const hw = this.viewWidth / 2;
    const hh = this.viewHeight / 2;
    const { width, height } = this.world;
    if (hw * 2 >= width) this.x = width / 2;
    else this.x = Math.max(hw, Math.min(width - hw, this.x));
    if (hh * 2 >= height) this.y = height / 2;
    else this.y = Math.max(hh, Math.min(height - hh, this.y));
  }

  /** Nearest visible point for a minimap click. */
  jumpToWorld(wx: number, wy: number): void {
    this.centerOn(wx, wy);
  }
}
