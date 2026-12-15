import { TEAM_MODS, UNIT_STATS, type Team, type UnitKind, type UnitStats, type Vec } from './types';

export type UnitOrder = 'idle' | 'move' | 'attack' | 'hold';

export interface UnitWorld {
  units: Unit[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  onSwing(unit: Unit): void;
  onAttackHit(attacker: Unit, target: Unit, amount: number): void;
}

const ATTACK_DURATION = 0.34;
let nextId = 1;

export class Unit {
  readonly id = nextId++;
  team: Team;
  kind: UnitKind;
  stats: UnitStats;
  maxHp: number;
  hp: number;
  x: number;
  y: number;
  vx = 0;
  vy = 0;
  facing: 1 | -1;
  radius: number;

  dest: Vec | null = null;
  target: Unit | null = null;
  order: UnitOrder = 'idle';
  squadId = -1;

  selected = false;
  alive = true;
  deathT = 0;
  cooldown = 0;
  scanTimer = Math.random() * 0.18;
  attackT = 0;
  attackHit = false;
  attackTarget: Unit | null = null;
  walkPhase = Math.random() * 4;
  moving = false;
  hitTimer = 0;
  dustTimer = Math.random() * 0.2;
  alertT = 0;
  idlePhase = Math.random() * Math.PI * 2;
  idleFacingTimer = 2 + Math.random() * 5;
  /** Brief window after an order where nearby enemies cannot hijack it. */
  orderLock = 0;
  /** Order acknowledgement flash, read by the renderer. */
  ackT = 0;
  /** Set when a formation slot has been reached, for arrival damping. */
  settled = false;

  constructor(team: Team, kind: UnitKind, x: number, y: number) {
    this.team = team;
    this.kind = kind;
    this.stats = UNIT_STATS[kind];
    const mod = TEAM_MODS[team];
    this.maxHp = Math.round(this.stats.hp * mod.hp);
    this.hp = this.maxHp;
    this.x = x;
    this.y = y;
    this.radius = this.stats.radius;
    this.facing = team === 'blue' ? 1 : -1;
    this.cooldown = Math.random() * 0.35;
  }

  get hpFrac(): number {
    return Math.max(0, this.hp / this.maxHp);
  }

  get attacking(): boolean {
    return this.attackT > 0;
  }

  distanceTo(other: { x: number; y: number }): number {
    return Math.hypot(other.x - this.x, other.y - this.y);
  }

  reachTo(other: Unit): number {
    return this.stats.reach + other.radius - 2;
  }

  faceToward(x: number): void {
    this.facing = x >= this.x ? 1 : -1;
  }

  findNearestEnemy(units: Unit[], range: number): Unit | null {
    let best: Unit | null = null;
    let bestScore = Infinity;
    for (const u of units) {
      if (!u.alive || u.team === this.team) continue;
      const dx = u.x - this.x;
      const dy = u.y - this.y;
      const d = Math.hypot(dx, dy);
      if (d > range) continue;
      // Prefer enemies with fewer attackers so a melee spreads instead of
      // collapsing into a single point.
      let crowded = 0;
      for (const other of units) {
        if (other.alive && other.target === u) crowded++;
      }
      const score = d + crowded * 11;
      if (score < bestScore) {
        bestScore = score;
        best = u;
      }
    }
    return best;
  }

  update(dt: number, world: UnitWorld): void {
    if (!this.alive) return;
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.scanTimer -= dt;
    this.hitTimer = Math.max(0, this.hitTimer - dt);
    this.alertT = Math.max(0, this.alertT - dt);
    this.orderLock = Math.max(0, this.orderLock - dt);
    this.ackT = Math.max(0, this.ackT - dt);
    this.idleFacingTimer -= dt;

    if (this.idleFacingTimer <= 0 && !this.moving && !this.target && this.attackT <= 0 && this.order !== 'hold') {
      this.idleFacingTimer = 4 + Math.random() * 7;
      if (Math.random() < 0.3) this.facing = this.facing === 1 ? -1 : 1;
    }

    // Resolve the current swing; damage lands mid-animation.
    if (this.attackT > 0) {
      this.attackT -= dt;
      const progress = 1 - this.attackT / ATTACK_DURATION;
      if (!this.attackHit && progress >= 0.48) {
        this.attackHit = true;
        const victim = this.attackTarget;
        if (victim && victim.alive && this.distanceTo(victim) <= this.reachTo(victim) + 7) {
          const variance = 0.86 + Math.random() * 0.28;
          world.onAttackHit(this, victim, this.stats.damage * TEAM_MODS[this.team].damage * variance);
        }
      }
      if (this.attackT <= 0) {
        this.attackT = 0;
        this.attackTarget = null;
      }
    }

    // Drop a target that died or fled too far.
    if (this.target) {
      if (!this.target.alive) {
        this.target = null;
      } else if (this.order !== 'attack') {
        const leash = this.order === 'hold' ? 195 : 230;
        if (this.distanceTo(this.target) > leash) this.target = null;
      }
    }

    // Acquire targets. Units moving under orders only engage what is very close,
    // so long marches are not derailed by every stray scout.
    if (!this.target && this.scanTimer <= 0) {
      this.scanTimer = 0.16 + Math.random() * 0.14;
      if (this.orderLock <= 0) {
        let range = this.stats.aggro;
        if (this.order === 'hold') range += 30;
        // Marching troops keep their destination unless an enemy is nearly
        // in weapon reach or has already struck them. This makes move orders
        // authoritative instead of letting stray scouts pull the column apart.
        else if (this.dest) range = this.hitTimer > 0 ? this.stats.aggro : 26;
        this.target = this.findNearestEnemy(world.units, range);
      }
    }

    const target = this.target;
    let goal: Vec | null = null;
    let stopDist = 7;
    if (target) {
      goal = { x: target.x, y: target.y };
      stopDist = this.reachTo(target) - 1;
    } else if (this.dest) {
      goal = this.dest;
      stopDist = 7;
    }

    if (target) {
      this.faceToward(target.x);
      const d = this.distanceTo(target);
      if (d <= stopDist + 2.5) {
        this.moving = false;
        this.vx *= Math.exp(-dt * 18);
        this.vy *= Math.exp(-dt * 18);
        if (this.cooldown <= 0 && this.attackT <= 0) this.startAttack(target, world);
        return;
      }
    }

    const canMove = this.order !== 'hold' && this.attackT <= 0;

    if (goal && canMove) {
      const dx = goal.x - this.x;
      const dy = goal.y - this.y;
      const d = Math.hypot(dx, dy);
      if (d > stopDist) {
        this.settled = false;
        let speed = this.stats.speed;
        if (!target && d < 30) speed *= Math.max(0.26, d / 30);
        // A unit far from its slot jogs slightly to close a ragged formation.
        else if (!target && this.dest && d > 90) speed *= 1.08;
        const nx = dx / d;
        const ny = dy / d;
        const k = Math.min(1, dt * 13);
        this.vx += (nx * speed - this.vx) * k;
        this.vy += (ny * speed - this.vy) * k;
        this.moving = Math.hypot(this.vx, this.vy) > 4;
        if (this.moving) {
          this.walkPhase += dt * (3.2 + speed * 0.12);
          if (!target) this.facing = nx >= 0 ? 1 : -1;
        }
      } else {
        this.moving = false;
        this.vx *= Math.exp(-dt * 18);
        this.vy *= Math.exp(-dt * 18);
        if (!target && this.dest) {
          // Close the last few pixels so crowd separation cannot keep a
          // soldier orbiting the slot it was ordered into.
          this.x = goal.x;
          this.y = goal.y;
          this.dest = null;
          this.order = 'idle';
          this.settled = true;
        }
      }
    } else {
      this.moving = false;
      this.vx *= Math.exp(-dt * 16);
      this.vy *= Math.exp(-dt * 16);
    }

    this.x += this.vx * dt;
    this.y += this.vy * dt;
    const b = world.bounds;
    if (this.x < b.minX) {
      this.x = b.minX;
      this.vx = 0;
    }
    if (this.x > b.maxX) {
      this.x = b.maxX;
      this.vx = 0;
    }
    if (this.y < b.minY) {
      this.y = b.minY;
      this.vy = 0;
    }
    if (this.y > b.maxY) {
      this.y = b.maxY;
      this.vy = 0;
    }

    // Arrived at the move order.
    if (!target && this.dest) {
      if (Math.hypot(this.dest.x - this.x, this.dest.y - this.y) < 7) {
        this.x = this.dest.x;
        this.y = this.dest.y;
        this.dest = null;
        this.order = 'idle';
      }
    }
  }

  private startAttack(target: Unit, world: UnitWorld): void {
    this.faceToward(target.x);
    this.cooldown = this.stats.cooldown * (0.88 + Math.random() * 0.24);
    this.attackT = ATTACK_DURATION;
    this.attackHit = false;
    this.attackTarget = target;
    this.moving = false;
    world.onSwing(this);
  }
}
