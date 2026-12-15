import { AudioFx } from './audio';
import { Camera } from './camera';
import { assignSlots, planFormation, type FormationMode } from './formation';
import { haptic } from './haptics';
import { Input } from './input';
import { Renderer, type BloodDecal, type Corpse, type OrderMarker, type Particle, type SelectionBox } from './render';
import { buildSpriteAssets } from './sprites';
import { buildWorld, type World } from './terrain';
import { TEAM_PALETTE, type Squad, type Team, type UnitKind, type Vec } from './types';
import { UI, type GameState, type QuickAction } from './ui';
import { Unit } from './units';

interface EndStats {
  time: number;
  survivors: number;
  kills: number;
}

const PLAYER_COMP: UnitKind[] = [
  'knight',
  'knight',
  'knight',
  'militia',
  'militia',
  'militia',
  'militia',
  'militia',
  'militia',
  'militia',
  'spear',
  'spear',
  'spear',
  'spear',
  'spear',
  'spear',
];

const ENEMY_A: UnitKind[] = ['knight', 'militia', 'militia', 'militia', 'militia', 'militia', 'spear', 'spear', 'spear'];
const ENEMY_B: UnitKind[] = ['knight', 'militia', 'militia', 'militia', 'militia', 'militia', 'spear', 'spear', 'spear'];
const ENEMY_C: UnitKind[] = ['knight', 'militia', 'militia', 'militia', 'militia', 'spear', 'spear'];

export class Game {
  readonly world: World;
  readonly camera: Camera;
  readonly renderer: Renderer;
  readonly audio = new AudioFx();
  readonly ui: UI;
  readonly input: Input;

  units: Unit[] = [];
  squads: Squad[] = [];
  selection = new Set<Unit>();
  particles: Particle[] = [];
  corpses: Corpse[] = [];
  decals: BloodDecal[] = [];
  markers: OrderMarker[] = [];
  groups = new Map<number, number[]>();

  state: GameState = 'playing';
  time = 0;
  kills = 0;
  totalEnemies = 0;
  formationMode: FormationMode = 'shield';
  boxSelect = false;
  hovered: Unit | null = null;
  hoverWorld: Vec | null = null;
  pointerX = 0;
  pointerY = 0;
  selectionBox: SelectionBox | null = null;

  private defaultZoom = 2.2;
  private endTimer = 0;
  private endStats: EndStats | null = null;
  private overlayShown = false;
  private squadTimer = 0;
  private smokeTimer = 0;
  private lastClick = { time: 0, id: -1 };
  private screenW = 1280;
  private screenH = 720;
  private hasSized = false;

  constructor(canvas: HTMLCanvasElement, minimap: HTMLCanvasElement) {
    this.world = buildWorld();
    const assets = buildSpriteAssets();
    this.renderer = new Renderer(canvas, assets, this.world);
    this.camera = new Camera(this.world);
    this.ui = new UI(minimap, this.world, {
      onMute: () => {
        const muted = this.audio.toggle();
        this.ui.setMuted(muted);
        this.ui.toast(muted ? 'SOUND MUTED' : 'SOUND ENABLED', 1200);
      },
      onRestart: () => this.restart(),
      onMinimapJump: (wx, wy) => {
        if (this.state === 'playing') this.camera.centerOn(wx, wy);
      },
      onFormation: (mode) => this.setFormation(mode),
      onSelectAll: () => this.selectAllArmy(),
      onFocus: () => this.focusSelection(),
      onHold: () => this.toggleHold(),
      onToggleBox: () => this.toggleBoxSelect(),
      onToggleUnit: (unit) => this.toggleUnitSelection(unit),
      onQuickAction: (action, unit) => this.quickAction(action, unit),
      unitThumb: (team, kind) => this.renderer.unitThumb(team, kind),
    });
    this.input = new Input(canvas, this);
    this.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
    this.reset();
  }

  get bounds(): { minX: number; minY: number; maxX: number; maxY: number } {
    return { minX: this.world.minX, minY: this.world.minY, maxX: this.world.maxX, maxY: this.world.maxY };
  }

  resize(w: number, h: number, dpr: number): void {
    this.screenW = w;
    this.screenH = h;
    this.renderer.resize(w, h, dpr);
    this.camera.resize(w, h);
    const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    const mobile = coarse || window.innerWidth <= 820;
    document.body.classList.toggle('mobile-ui', mobile);
    if (!this.hasSized) {
      this.hasSized = true;
      this.defaultZoom = Math.max(1.4, Math.min(2.8, Math.min(w / 560, h / 320)));
      this.camera.setZoom(this.defaultZoom);
    }
    this.camera.clamp();
  }

  reset(): void {
    this.units = [];
    this.squads = [];
    this.selection.clear();
    this.particles = [];
    this.corpses = [];
    this.decals = [];
    this.markers = [];
    this.groups.clear();
    this.kills = 0;
    this.time = 0;
    this.state = 'playing';
    this.formationMode = 'shield';
    this.boxSelect = false;
    this.endTimer = 0;
    this.endStats = null;
    this.overlayShown = false;
    this.hovered = null;
    this.hoverWorld = null;
    this.selectionBox = null;
    this.squadTimer = 0;
    this.smokeTimer = 0;
    this.lastClick = { time: 0, id: -1 };

    this.spawnArmy('blue', PLAYER_COMP, { x: 430, y: 658 }, -1);

    this.squads = [
      { id: 0, team: 'red', anchor: { x: 1055, y: 455 }, aggro: 155, alerted: false, alive: 9, total: 9 },
      { id: 1, team: 'red', anchor: { x: 1145, y: 825 }, aggro: 155, alerted: false, alive: 9, total: 9 },
      { id: 2, team: 'red', anchor: { x: 1590, y: 590 }, aggro: 135, alerted: false, alive: 7, total: 7 },
    ];
    this.spawnArmy('red', ENEMY_A, { x: 1055, y: 455 }, 0);
    this.spawnArmy('red', ENEMY_B, { x: 1145, y: 825 }, 1);
    this.spawnArmy('red', ENEMY_C, { x: 1590, y: 590 }, 2);

    this.totalEnemies = this.units.filter((u) => u.team === 'red').length;

    this.camera.setZoom(this.defaultZoom);
    this.camera.centerOn(this.world.start.x, this.world.start.y);
    this.ui.hideOverlay();
    this.ui.hideQuickMenu();
    this.ui.setMuted(this.audio.muted);
    this.ui.toast(
      document.body.classList.contains('mobile-ui')
        ? 'TAP TO SELECT  •  DRAG TO PAN  •  PINCH TO ZOOM  •  DOUBLE-TAP TO FOCUS'
        : 'DRAG TO SELECT  •  RIGHT-CLICK TO COMMAND  •  TAKE THE FIELD',
      4600,
    );
  }

  restart(): void {
    this.reset();
    this.audio.play('command');
  }

  private spawnArmy(team: Team, comp: UnitKind[], center: Vec, squadId: number): void {
    const groupCenter = { x: center.x + (team === 'red' ? 90 : -90), y: center.y };
    const plan = planFormation(comp.length, center, groupCenter, this.world, 'shield');
    const dir = { x: center.x - groupCenter.x, y: center.y - groupCenter.y };
    const len = Math.hypot(dir.x, dir.y) || 1;
    const nx = dir.x / len;
    const ny = dir.y / len;
    const slots = plan.slots
      .slice()
      .sort((a, b) => (b.x - center.x) * nx + (b.y - center.y) * ny - ((a.x - center.x) * nx + (a.y - center.y) * ny));

    comp.forEach((kind, i) => {
      const slot = slots[i] ?? { x: center.x + i * 4, y: center.y };
      const unit = new Unit(team, kind, slot.x, slot.y);
      unit.squadId = squadId;
      this.units.push(unit);
    });
  }

  update(dt: number): void {
    if (this.state === 'playing') {
      this.time += dt;
      for (const unit of this.units) {
        if (unit.alive) unit.update(dt, this);
      }
      this.separateUnits();
      this.updateSquads(dt);
      this.checkEnd();
    } else {
      this.endTimer -= dt;
      if (this.endTimer <= 0 && !this.overlayShown) {
        this.overlayShown = true;
        if (this.endStats) this.ui.showOverlay(this.state, this.endStats);
      }
    }

    this.updateEffects(dt);
    this.updateMarkers(dt);
    this.camera.update(dt, this.input.keys, this.edgePoint());
    this.ui.sync({
      units: this.units,
      camera: this.camera,
      world: this.world,
      selection: this.selection,
      hovered: this.hovered,
      pointerX: this.pointerX,
      pointerY: this.pointerY,
      time: this.time,
      state: this.state,
      totalEnemies: this.totalEnemies,
      kills: this.kills,
      muted: this.audio.muted,
      formationMode: this.formationMode,
      boxSelect: this.boxSelect,
    });
  }

  render(): void {
    this.renderer.render({
      camera: this.camera,
      units: this.units,
      particles: this.particles,
      corpses: this.corpses,
      decals: this.decals,
      markers: this.markers,
      time: this.time,
      hovered: this.hovered,
      selectionBox: this.selectionBox,
      selectionCount: this.selection.size,
    });
  }

  private edgePoint(): { x: number; y: number } | null {
    if (this.state !== 'playing') return null;
    if (this.input.lastPointerType !== 'mouse') return null;
    if (!this.input.pointerInside || this.input.dragging || this.input.panning) return null;
    return { x: this.input.pointer.x, y: this.input.pointer.y };
  }

  /* ------------------------------------------------------------------ */
  /* Selection                                                          */
  /* ------------------------------------------------------------------ */

  pickUnit(pos: Vec, team?: Team): Unit | null {
    let best: Unit | null = null;
    let bestD = Infinity;
    for (const u of this.units) {
      if (!u.alive) continue;
      if (team && u.team !== team) continue;
      const dx = pos.x - u.x;
      const dy = pos.y - (u.y - 8);
      const d = Math.hypot(dx, dy);
      const hit = 7 + u.radius;
      if (d <= hit && d < bestD) {
        bestD = d;
        best = u;
      }
    }
    return best;
  }

  updatePointer(x: number, y: number): void {
    this.pointerX = x;
    this.pointerY = y;
    const world = this.camera.screenToWorld(x, y);
    this.hoverWorld = world;
    if (this.state !== 'playing') {
      this.hovered = null;
      return;
    }
    this.hovered = this.pickUnit(world);
    this.input.setCursor(this.hovered, this.selection.has(this.hovered as Unit));
  }

  selectAt(sx: number, sy: number, additive: boolean): void {
    if (this.state !== 'playing') return;
    const pos = this.camera.screenToWorld(sx, sy);
    const unit = this.pickUnit(pos, 'blue');
    if (unit) {
      const now = performance.now();
      const doubleClick = now - this.lastClick.time < 330 && this.lastClick.id === unit.id;
      if (doubleClick) {
        const halfW = this.camera.viewWidth / 2 + 8;
        const halfH = this.camera.viewHeight / 2 + 8;
        const sameKind = this.units.filter(
          (u) =>
            u.alive &&
            u.team === 'blue' &&
            u.kind === unit.kind &&
            Math.abs(u.x - this.camera.x) < halfW &&
            Math.abs(u.y - this.camera.y) < halfH,
        );
        this.selectUnits(sameKind, additive);
      } else if (additive) {
        this.toggleSelection(unit);
      } else {
        this.selectUnits([unit], false);
      }
      this.lastClick = { time: now, id: unit.id };
      this.audio.play('select');
    } else if (!additive) {
      this.clearSelection();
    }
  }

  selectBox(ax: number, ay: number, bx: number, by: number, additive: boolean): void {
    if (this.state !== 'playing') return;
    const p1 = this.camera.screenToWorld(Math.min(ax, bx), Math.min(ay, by));
    const p2 = this.camera.screenToWorld(Math.max(ax, bx), Math.max(ay, by));
    const found = this.units.filter(
      (u) => u.alive && u.team === 'blue' && u.x >= p1.x - 4 && u.x <= p2.x + 4 && u.y >= p1.y - 4 && u.y <= p2.y + 4,
    );
    if (found.length) {
      this.selectUnits(found, additive);
      this.audio.play('select');
    } else if (!additive) {
      this.clearSelection();
    }
  }

  selectUnits(units: Unit[], additive: boolean): void {
    if (!additive) this.clearSelection();
    for (const u of units) {
      if (!u.alive) continue;
      this.selection.add(u);
      u.selected = true;
      u.selectT = Math.max(u.selectT, 0.8);
    }
  }

  toggleSelection(unit: Unit): void {
    if (this.selection.has(unit)) {
      this.selection.delete(unit);
      unit.selected = false;
    } else {
      this.selection.add(unit);
      unit.selected = true;
      unit.selectT = 1;
    }
  }

  clearSelection(): void {
    for (const u of this.selection) u.selected = false;
    this.selection.clear();
  }

  selectAllArmy(): void {
    if (this.state !== 'playing') return;
    const army = this.units.filter((u) => u.alive && u.team === 'blue');
    this.selectUnits(army, false);
    this.pulseSelection();
    this.audio.play('select');
    this.ui.toast(`${army.length} SOLDIERS SELECTED`, 1300);
  }

  /** Toggle one unit from the mobile roster without disturbing the rest. */
  toggleUnitSelection(unit: Unit): void {
    if (this.state !== 'playing' || !unit.alive || unit.team !== 'blue') return;
    this.toggleSelection(unit);
    this.pulseSelection();
    this.audio.play('select');
    haptic(8);
  }

  pulseSelection(): void {
    for (const u of this.selection) {
      if (u.alive) u.selectT = 1;
    }
    this.ui.pulseSelection();
  }

  selectionList(): Unit[] {
    return [...this.selection].filter((u) => u.alive);
  }

  /* ------------------------------------------------------------------ */
  /* Orders                                                            */
  /* ------------------------------------------------------------------ */

  commandAt(sx: number, sy: number): void {
    if (this.state !== 'playing') return;
    const selected = this.selectionList();
    if (!selected.length) return;
    const pos = this.camera.screenToWorld(sx, sy);
    const enemy = this.pickUnit(pos, 'red');

    if (enemy) {
      for (const u of selected) {
        u.target = enemy;
        u.dest = null;
        u.order = 'attack';
      }
      this.markers.push({ kind: 'attack', x: enemy.x, y: enemy.y, age: 0, duration: 0.8, target: enemy });
      this.audio.play('command');
      return;
    }

    const center = centroid(selected);
    const plan = planFormation(selected.length, pos, center, this.world, this.formationMode);
    const pairs = assignSlots(selected, plan.slots);
    for (const { unit, slot } of pairs) {
      unit.dest = { x: slot.x, y: slot.y };
      unit.order = 'move';
      unit.target = null;
    }
    this.markers.push({ kind: 'move', x: pos.x, y: pos.y, age: 0, duration: 0.7, slots: plan.slots });
    this.audio.play('command');
  }

  toggleHold(): void {
    if (this.state !== 'playing') return;
    const selected = this.selectionList();
    if (!selected.length) {
      this.ui.toast('NO UNITS SELECTED', 1200);
      return;
    }
    const allHolding = selected.every((u) => u.order === 'hold');
    for (const u of selected) {
      if (allHolding) {
        u.order = u.dest ? 'move' : 'idle';
      } else {
        u.order = 'hold';
        u.dest = null;
        u.target = null;
      }
    }
    this.ui.toast(allHolding ? 'HOLD RELEASED' : 'HOLDING POSITION', 1400);
    this.audio.play('command');
  }

  centerOnArmy(): void {
    if (this.state !== 'playing') return;
    const focus = this.selectionList();
    const list = focus.length ? focus : this.units.filter((u) => u.alive && u.team === 'blue');
    if (!list.length) return;
    const c = centroid(list);
    this.camera.glideTo(c.x, c.y, Math.max(1.9, Math.min(3, this.camera.zoom)));
  }

  focusSelection(point?: Vec): void {
    if (this.state !== 'playing') return;
    const selected = this.selectionList();
    if (selected.length) {
      const c = centroid(selected);
      this.camera.glideTo(c.x, c.y, Math.max(1.9, Math.min(3.1, this.camera.zoom)));
      haptic(8);
    } else if (point) {
      this.camera.glideTo(point.x, point.y, Math.max(1.9, this.camera.zoom));
      haptic(8);
    } else {
      this.ui.toast('NO UNITS SELECTED', 1200);
    }
  }

  setFormation(mode: FormationMode): void {
    if (this.state !== 'playing') return;
    this.formationMode = mode;
    const selected = this.selectionList();
    const label = mode === 'shield' ? 'SHIELD WALL' : mode.toUpperCase();
    if (selected.length) {
      const engaged = selected.some((u) => u.target && u.target.alive);
      if (!engaged) this.reformSelection(selected);
      this.ui.toast(engaged ? `${label} SET — REFORMS ON NEXT MOVE` : `${label} FORMATION`, 1600);
    } else {
      this.ui.toast(`${label} FORMATION SELECTED`, 1300);
    }
    this.audio.play('select');
    haptic(8);
  }

  private reformSelection(selected: Unit[]): void {
    const moving = selected.every((u) => u.dest);
    const anchor = moving ? centroid(selected.map((u) => u.dest!)) : centroid(selected);
    const center = centroid(selected);
    const plan = planFormation(selected.length, anchor, center, this.world, this.formationMode);
    const pairs = assignSlots(selected, plan.slots);
    for (const { unit, slot } of pairs) {
      unit.dest = { x: slot.x, y: slot.y };
      unit.order = 'move';
      unit.target = null;
    }
    this.markers.push({ kind: 'move', x: anchor.x, y: anchor.y, age: 0, duration: 0.55, slots: plan.slots });
  }

  setBoxSelect(on: boolean, announce = true): void {
    if (this.boxSelect === on) return;
    this.boxSelect = on;
    if (!on) this.selectionBox = null;
    if (announce) {
      this.ui.toast(on ? 'BOX SELECT — DRAG ON THE FIELD' : 'BOX SELECT OFF', 1800);
      haptic(8);
    }
  }

  toggleBoxSelect(): void {
    if (this.state !== 'playing') return;
    this.setBoxSelect(!this.boxSelect);
    this.audio.play('select');
  }

  attackUnit(target: Unit): void {
    if (this.state !== 'playing' || !target.alive || target.team !== 'red') return;
    const selected = this.selectionList();
    if (!selected.length) {
      this.ui.toast('SELECT UNITS TO ATTACK', 1300);
      return;
    }
    for (const u of selected) {
      u.target = target;
      u.dest = null;
      u.order = 'attack';
    }
    this.markers.push({ kind: 'attack', x: target.x, y: target.y, age: 0, duration: 0.8, target });
    this.audio.play('command');
    haptic(12);
  }

  quickAction(action: QuickAction, unit: Unit): void {
    if (this.state !== 'playing') return;
    switch (action) {
      case 'select':
        if (unit.team === 'blue') {
          this.selectUnits([unit], false);
          this.pulseSelection();
          this.audio.play('select');
        }
        break;
      case 'selectAll':
        this.selectAllArmy();
        break;
      case 'hold':
        if (unit.team === 'blue' && !this.selection.has(unit)) this.selectUnits([unit], false);
        this.toggleHold();
        break;
      case 'focus':
        if (unit.team === 'blue' && !this.selection.has(unit)) this.selectUnits([unit], false);
        this.focusSelection();
        break;
      case 'attack':
        this.attackUnit(unit);
        break;
      case 'center':
        this.camera.glideTo(unit.x, unit.y, Math.max(2, this.camera.zoom));
        break;
    }
    this.ui.hideQuickMenu();
    haptic(10);
  }

  storeGroup(n: number): void {
    const ids = this.selectionList().map((u) => u.id);
    if (!ids.length) {
      this.groups.delete(n);
      return;
    }
    this.groups.set(n, ids);
    this.ui.toast(`GROUP ${n} ASSIGNED`, 1100);
    this.audio.play('select');
  }

  recallGroup(n: number, additive: boolean): void {
    if (this.state !== 'playing') return;
    const ids = this.groups.get(n);
    if (!ids) return;
    const units = ids.map((id) => this.units.find((u) => u.id === id && u.alive)).filter((u): u is Unit => !!u);
    if (!units.length) {
      this.ui.toast(`GROUP ${n} HAS FALLEN`, 1300);
      return;
    }
    this.selectUnits(units, additive);
    this.audio.play('select');
  }

  zoomAt(sx: number, sy: number, delta: number): void {
    this.camera.zoomBy(delta, sx, sy);
  }

  panByScreen(dx: number, dy: number): void {
    this.camera.pan(-dx / this.camera.zoom, -dy / this.camera.zoom);
  }

  setSelectionBox(box: SelectionBox | null): void {
    this.selectionBox = box;
  }

  /* ------------------------------------------------------------------ */
  /* Combat / simulation                                                */
  /* ------------------------------------------------------------------ */

  onSwing(unit: Unit): void {
    if (this.nearView(unit.x, unit.y, 60)) this.audio.play('swing');
  }

  onAttackHit(attacker: Unit, target: Unit, amount: number): void {
    if (!target.alive) return;
    const dmg = Math.max(1, Math.round(amount));
    target.hp -= dmg;
    target.hitTimer = 0.1;
    const dir = target.x >= attacker.x ? 1 : -1;
    const armored = target.kind === 'knight' || Math.random() < 0.2;

    const hitX = target.x;
    const hitY = target.y - (target.kind === 'knight' ? 13 : 11);
    for (let i = 0; i < 5; i++) {
      const spread = 20 + Math.random() * 60;
      this.particles.push({
        x: hitX + (Math.random() * 2 - 1) * 3,
        y: hitY + (Math.random() * 2 - 1) * 3,
        vx: dir * (20 + Math.random() * 70) + (Math.random() * 2 - 1) * 30,
        vy: -20 - Math.random() * 70,
        life: 0.16 + Math.random() * 0.22,
        maxLife: 0.38,
        size: 1 + Math.round(Math.random()),
        color: armored && i < 3 ? '#ffe49a' : '#b02a24',
        gravity: 260,
        drag: 0.97,
      });
      void spread;
    }
    if (armored) {
      for (let i = 0; i < 3; i++) {
        this.particles.push({
          x: hitX,
          y: hitY,
          vx: (Math.random() * 2 - 1) * 90,
          vy: -30 - Math.random() * 80,
          life: 0.12 + Math.random() * 0.16,
          maxLife: 0.28,
          size: 1,
          color: '#fff2c2',
          gravity: 180,
          drag: 0.95,
        });
      }
    }
    this.audio.play(armored ? 'clang' : 'hit');
    this.camera.addShake(dmg >= 20 ? 1.1 : 0.35);

    if (target.team === 'red') this.alertSquadFor(target);

    if (Math.random() < 0.45) this.addBloodDecal(target.x, target.y - 1, 0.7);

    if (target.hp <= 0) this.killUnit(target);
  }

  private killUnit(unit: Unit): void {
    if (!unit.alive) return;
    unit.alive = false;
    unit.hp = 0;
    unit.selected = false;
    this.selection.delete(unit);

    this.corpses.push({ x: unit.x, y: unit.y, facing: unit.facing, team: unit.team, kind: unit.kind, age: 0 });
    if (this.corpses.length > 48) this.corpses.shift();

    this.addBloodDecal(unit.x, unit.y - 1, 1.5);
    this.addBloodDecal(unit.x + (Math.random() * 2 - 1) * 7, unit.y - 1, 1);

    const pal = TEAM_PALETTE[unit.team];
    for (let i = 0; i < 10; i++) {
      this.particles.push({
        x: unit.x + (Math.random() * 2 - 1) * 5,
        y: unit.y - 6 - Math.random() * 8,
        vx: (Math.random() * 2 - 1) * 90,
        vy: -40 - Math.random() * 80,
        life: 0.25 + Math.random() * 0.4,
        maxLife: 0.65,
        size: 1 + Math.round(Math.random() * 1.5),
        color: i % 3 === 0 ? pal.light : '#5c1a18',
        gravity: 300,
        drag: 0.96,
      });
    }

    this.audio.play('death');
    this.camera.addShake(unit.kind === 'knight' ? 1.8 : 0.7);

    if (unit.team === 'red') {
      this.kills++;
      const squad = this.squads[unit.squadId];
      if (squad) {
        squad.alive = this.units.filter((u) => u.alive && u.team === 'red' && u.squadId === squad.id).length;
        this.alertSquad(squad, false);
        if (squad.alive <= Math.ceil(squad.total * 0.4)) {
          for (const other of this.squads) {
            if (other === squad || other.alerted) continue;
            if (Math.hypot(other.anchor.x - squad.anchor.x, other.anchor.y - squad.anchor.y) < 520) {
              this.alertSquad(other, true);
            }
          }
        }
      }
    }
  }

  addBloodDecal(x: number, y: number, scale: number): void {
    const count = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < count; i++) {
      this.decals.push({
        x: x + (Math.random() * 2 - 1) * 6 * scale,
        y: y + (Math.random() * 2 - 1) * 3,
        rx: (1.5 + Math.random() * 3.5) * scale,
        ry: (0.9 + Math.random() * 1.6) * scale,
        alpha: 0.25 + Math.random() * 0.18,
        age: 0,
        color: Math.random() < 0.5 ? '#4e1414' : '#611b17',
      });
    }
    if (this.decals.length > 200) this.decals.splice(0, this.decals.length - 200);
  }

  private separateUnits(): void {
    const list = this.units;
    for (let iter = 0; iter < 3; iter++) {
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        if (!a.alive) continue;
        for (let j = i + 1; j < list.length; j++) {
          const b = list[j];
          if (!b.alive) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const min = a.radius + b.radius + 5;
          const d2 = dx * dx + dy * dy;
          if (d2 >= min * min || d2 < 0.0001) continue;
          const d = Math.sqrt(d2);
          const push = (min - d) * 0.5;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
        }
      }
    }
    for (const u of list) {
      if (!u.alive) continue;
      u.x = Math.max(this.world.minX, Math.min(this.world.maxX, u.x));
      u.y = Math.max(this.world.minY, Math.min(this.world.maxY, u.y));
    }
  }

  private updateSquads(dt: number): void {
    this.squadTimer -= dt;
    for (const squad of this.squads) {
      if (squad.alerted) continue;
      for (const u of this.units) {
        if (!u.alive || u.team !== 'red' || u.squadId !== squad.id) continue;
        if (u.target || u.hp < u.maxHp) {
          this.alertSquad(squad, true);
          break;
        }
      }
    }

    if (this.squadTimer > 0) return;
    this.squadTimer = 0.36;

    const blue = this.units.filter((u) => u.alive && u.team === 'blue');
    if (!blue.length) return;
    const c = centroid(blue);

    for (const squad of this.squads) {
      if (!squad.alerted) continue;
      for (const u of this.units) {
        if (!u.alive || u.team !== 'red' || u.squadId !== squad.id) continue;
        if (u.target) continue;
        const nearest = u.findNearestEnemy(this.units, 820);
        if (nearest) {
          u.target = nearest;
          u.dest = null;
          u.order = 'attack';
        } else if (!u.dest) {
          const angle = (u.id * 1.73) % (Math.PI * 2);
          u.dest = { x: c.x + Math.cos(angle) * 30, y: c.y + Math.sin(angle) * 30 };
          u.order = 'move';
        }
      }
    }
  }

  private alertSquadFor(unit: Unit): void {
    if (unit.team !== 'red' || unit.squadId < 0) return;
    const squad = this.squads[unit.squadId];
    if (squad && !squad.alerted) this.alertSquad(squad, true);
  }

  private alertSquad(squad: Squad, sound: boolean): void {
    if (squad.alerted) return;
    squad.alerted = true;
    for (const u of this.units) {
      if (u.alive && u.team === 'red' && u.squadId === squad.id) {
        u.alertT = 1.3;
        const nearest = u.findNearestEnemy(this.units, 700);
        if (nearest) {
          u.target = nearest;
          u.order = 'attack';
        }
      }
    }
    if (sound && this.nearView(squad.anchor.x, squad.anchor.y, 500)) this.audio.play('alert');
  }

  private checkEnd(): void {
    let blue = 0;
    let red = 0;
    for (const u of this.units) {
      if (!u.alive) continue;
      if (u.team === 'blue') blue++;
      else red++;
    }
    if (red === 0) this.endBattle('won', blue);
    else if (blue === 0) this.endBattle('lost', 0);
  }

  private endBattle(state: GameState, survivors: number): void {
    if (this.state !== 'playing') return;
    this.state = state;
    this.endTimer = 1.15;
    this.overlayShown = false;
    this.endStats = { time: this.time, survivors, kills: this.kills };
    this.audio.play(state === 'won' ? 'victory' : 'defeat');
    this.input.clearKeys();
    this.clearSelection();
    this.selectionBox = null;
    if (state === 'won') this.ui.toast('THE RED BANNER HAS FALLEN', 3000);
    else this.ui.toast('THE BLUE COMPANY IS BROKEN', 3000);
  }

  private updateMarkers(dt: number): void {
    for (let i = this.markers.length - 1; i >= 0; i--) {
      this.markers[i].age += dt;
      if (this.markers[i].age >= this.markers[i].duration) this.markers.splice(i, 1);
    }
  }

  private updateEffects(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      const drag = Math.pow(p.drag, dt * 60);
      p.vx *= drag;
      p.vy *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    for (let i = this.corpses.length - 1; i >= 0; i--) {
      this.corpses[i].age += dt;
      if (this.corpses[i].age > 20) this.corpses.splice(i, 1);
    }
    for (let i = this.decals.length - 1; i >= 0; i--) {
      this.decals[i].age += dt;
      if (this.decals[i].age > 30) this.decals.splice(i, 1);
    }

    // Footstep dust.
    for (const u of this.units) {
      if (!u.alive || !u.moving) continue;
      u.dustTimer -= dt;
      if (u.dustTimer <= 0) {
        u.dustTimer = 0.22 + Math.random() * 0.14;
        this.particles.push({
          x: u.x + (Math.random() * 2 - 1) * 3,
          y: u.y - 1,
          vx: (Math.random() * 2 - 1) * 8,
          vy: -4 - Math.random() * 6,
          life: 0.3 + Math.random() * 0.25,
          maxLife: 0.55,
          size: 1 + Math.round(Math.random()),
          color: Math.random() < 0.5 ? '#8b7d5e' : '#a29474',
          gravity: 12,
          drag: 0.98,
        });
      }
    }

    // Campfire smoke.
    this.smokeTimer -= dt;
    if (this.smokeTimer <= 0) {
      this.smokeTimer = 0.22;
      for (const fire of this.world.fires) {
        if (!this.nearView(fire.x, fire.y, 120)) continue;
        this.particles.push({
          x: fire.x + (Math.random() * 2 - 1) * 4,
          y: fire.y - 18,
          vx: (Math.random() * 2 - 1) * 4,
          vy: -9 - Math.random() * 7,
          life: 1.4 + Math.random() * 0.9,
          maxLife: 2.3,
          size: 2 + Math.round(Math.random()),
          color: Math.random() < 0.5 ? '#6b6357' : '#7c7466',
          gravity: -2,
          drag: 0.995,
        });
      }
      if (this.particles.length > 420) this.particles.splice(0, this.particles.length - 420);
    }
  }

  private nearView(x: number, y: number, pad: number): boolean {
    return (
      Math.abs(x - this.camera.x) < this.camera.viewWidth / 2 + pad &&
      Math.abs(y - this.camera.y) < this.camera.viewHeight / 2 + pad
    );
  }
}

function centroid(units: Array<{ x: number; y: number }>): Vec {
  if (!units.length) return { x: 0, y: 0 };
  let x = 0;
  let y = 0;
  for (const u of units) {
    x += u.x;
    y += u.y;
  }
  return { x: x / units.length, y: y / units.length };
}
