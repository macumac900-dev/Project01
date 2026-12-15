import type { Vec } from './types';
import type { World } from './terrain';

interface Glide {
  fromX: number;
  fromY: number;
  fromZoom: number;
  toX: number;
  toY: number;
  toZoom: number;
  t: number;
  duration: number;
}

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
  private anchor: { sx: number; sy: number; wx: number; wy: number } | null = null;
  private glide: Glide | null = null;
  private pinchActive = false;
  private pinchStartZoom = 1;
  private pinchWorld = { x: 0, y: 0 };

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
    this.glide = null;
    this.pinchActive = false;
    this.zoom = z;
    this.targetZoom = z;
    this.anchor = null;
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
    this.glide = null;
    this.pinchActive = false;
    const before = this.screenToWorld(sx, sy);
    this.targetZoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.targetZoom * Math.exp(-delta * 0.0013)));
    this.anchor = { sx, sy, wx: before.x, wy: before.y };
  }

  /** Smoothly glide the camera to a point, used for focus actions. */
  glideTo(x: number, y: number, zoom = this.targetZoom): void {
    const z = Math.max(this.minZoom, Math.min(this.maxZoom, zoom));
    const target = this.clampPoint(x, y, z);
    this.glide = {
      fromX: this.x,
      fromY: this.y,
      fromZoom: this.zoom,
      toX: target.x,
      toY: target.y,
      toZoom: z,
      t: 0,
      duration: 0.34,
    };
    this.targetZoom = z;
    this.anchor = null;
    this.pinchActive = false;
    this.vx = 0;
    this.vy = 0;
  }

  /** Stop keyboard, flick, glide, and pinch motion immediately. */
  stopMotion(): void {
    this.vx = 0;
    this.vy = 0;
    this.glide = null;
    this.pinchActive = false;
    this.anchor = null;
  }

  /** Give the camera touch-flick momentum in world units per second. */
  flick(vx: number, vy: number): void {
    const speed = Math.hypot(vx, vy);
    const max = 2400;
    if (speed > max) {
      vx = (vx / speed) * max;
      vy = (vy / speed) * max;
    }
    this.vx = vx;
    this.vy = vy;
  }

  beginPinch(midX: number, midY: number): void {
    this.glide = null;
    this.vx = 0;
    this.vy = 0;
    this.anchor = null;
    this.pinchActive = true;
    this.pinchStartZoom = this.zoom;
    this.pinchWorld = this.screenToWorld(midX, midY);
  }

  updatePinch(scale: number, midX: number, midY: number): void {
    if (!this.pinchActive) return;
    this.targetZoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.pinchStartZoom * scale));
    // Keep the world point that began under the fingers pinned to the current
    // finger midpoint, so pinching and moving two fingers pans at the same time.
    this.anchor = { sx: midX, sy: midY, wx: this.pinchWorld.x, wy: this.pinchWorld.y };
  }

  endPinch(): void {
    this.pinchActive = false;
  }

  addShake(amount: number): void {
    this.shake = Math.min(6, this.shake + amount);
  }

  centerOn(x: number, y: number): void {
    this.glide = null;
    this.pinchActive = false;
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.anchor = null;
    this.clamp();
  }

  pan(dx: number, dy: number): void {
    this.glide = null;
    this.x += dx;
    this.y += dy;
    this.anchor = null;
    this.clamp();
  }

  update(dt: number, keys: Set<string>, edge: { x: number; y: number } | null): void {
    // Focus glide owns the camera until it finishes or is cancelled by input.
    if (this.glide) {
      const g = this.glide;
      g.t += dt;
      const p = Math.min(1, g.t / g.duration);
      const e = 1 - Math.pow(1 - p, 3);
      this.x = g.fromX + (g.toX - g.fromX) * e;
      this.y = g.fromY + (g.toY - g.fromY) * e;
      this.zoom = g.fromZoom + (g.toZoom - g.fromZoom) * e;
      this.targetZoom = this.zoom;
      this.anchor = null;
      this.vx = 0;
      this.vy = 0;
      if (p >= 1) this.glide = null;
      this.clamp();
      this.updateShake(dt);
      return;
    }

    // Smooth zoom around the cursor. Pinching reacts a little faster so the
    // field stays glued to the fingers, while still easing to a stop.
    const zooming = Math.abs(this.targetZoom - this.zoom) > 0.0005;
    if (zooming) {
      const rate = this.pinchActive ? 24 : 15;
      this.zoom += (this.targetZoom - this.zoom) * Math.min(1, dt * rate);
      if (Math.abs(this.targetZoom - this.zoom) < 0.002) this.zoom = this.targetZoom;
    } else {
      this.zoom = this.targetZoom;
    }

    // The anchor keeps a world point pinned under the fingers (or the cursor).
    // It also lets a two-finger drag pan even while the pinch scale is 1:1.
    if (this.anchor) {
      this.x = this.anchor.wx - (this.anchor.sx - this.screenW / 2) / this.zoom;
      this.y = this.anchor.wy - (this.anchor.sy - this.screenH / 2) / this.zoom;
      if (!zooming || Math.abs(this.targetZoom - this.zoom) < 0.0005) this.anchor = null;
    }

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

    const accel = 16;
    const speed = 1120 / this.zoom;
    const tvx = ix * speed;
    const tvy = iy * speed;
    this.vx += (tvx - this.vx) * Math.min(1, dt * accel);
    this.vy += (tvy - this.vy) * Math.min(1, dt * accel);
    if (Math.abs(this.vx) < 0.5 && ix === 0) this.vx = 0;
    if (Math.abs(this.vy) < 0.5 && iy === 0) this.vy = 0;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.clamp();

    this.updateShake(dt);
  }

  private updateShake(dt: number): void {
    this.shake *= Math.exp(-dt * 9);
    if (this.shake < 0.05) this.shake = 0;
    const s = this.shake / this.zoom;
    this.renderX = this.x + (Math.random() * 2 - 1) * s;
    this.renderY = this.y + (Math.random() * 2 - 1) * s;
  }

  private clampPoint(x: number, y: number, zoom: number): { x: number; y: number } {
    const hw = this.screenW / (2 * zoom);
    const hh = this.screenH / (2 * zoom);
    const { width, height } = this.world;
    if (hw * 2 >= width) x = width / 2;
    else x = Math.max(hw, Math.min(width - hw, x));
    if (hh * 2 >= height) y = height / 2;
    else y = Math.max(hh, Math.min(height - hh, y));
    return { x, y };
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
