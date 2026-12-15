import type { World } from './terrain';
import type { Vec } from './types';

export type FormationMode = 'line' | 'shield' | 'loose';

export interface FormationPlan {
  slots: Vec[];
  dir: Vec;
}

/** Build a block formation facing a direction, with the click point at its centre. */
export function planFormation(
  count: number,
  point: Vec,
  groupCenter: Vec,
  world: World,
  mode: FormationMode = 'line',
): FormationPlan {
  let dir: Vec = { x: point.x - groupCenter.x, y: point.y - groupCenter.y };
  const len = Math.hypot(dir.x, dir.y);
  if (len < 3) dir = { x: 1, y: 0 };
  else dir = { x: dir.x / len, y: dir.y / len };
  const perp = { x: -dir.y, y: dir.x };

  let cols: number;
  let spacingX: number;
  let spacingY: number;
  if (mode === 'shield') {
    cols = Math.ceil(Math.sqrt(Math.max(1, count)));
    spacingX = 23;
    spacingY = 21;
  } else if (mode === 'loose') {
    cols = Math.ceil(Math.sqrt(Math.max(1, count) * 1.5));
    spacingX = 38;
    spacingY = 35;
  } else {
    cols = Math.ceil(Math.sqrt(Math.max(1, count) * 3.2));
    spacingX = 26;
    spacingY = 27;
  }
  cols = Math.max(1, Math.min(8, cols));
  if (count <= 3) cols = count;
  const rows = Math.ceil(count / cols);

  const slots: Vec[] = [];
  for (let r = 0; r < rows && slots.length < count; r++) {
    const rowCount = Math.min(cols, count - r * cols);
    for (let c = 0; c < rowCount; c++) {
      const lateral = (c - (rowCount - 1) / 2) * spacingX;
      const depth = (r - (rows - 1) / 2) * spacingY;
      slots.push({
        x: point.x + perp.x * lateral + dir.x * depth,
        y: point.y + perp.y * lateral + dir.y * depth,
      });
    }
  }

  for (const slot of slots) {
    slot.x = Math.max(world.minX + 16, Math.min(world.maxX - 16, slot.x));
    slot.y = Math.max(world.minY + 16, Math.min(world.maxY - 16, slot.y));
  }

  return { slots, dir };
}

/** Greedy nearest-slot assignment keeps the formation from crossing itself. */
export function assignSlots<T extends { x: number; y: number }>(units: T[], slots: Vec[]): Array<{ unit: T; slot: Vec }> {
  const remaining = slots.slice();
  const result: Array<{ unit: T; slot: Vec }> = [];
  const sortedUnits = units
    .slice()
    .sort((a, b) => Math.hypot(a.x - slots[0].x, a.y - slots[0].y) - Math.hypot(b.x - slots[0].x, b.y - slots[0].y));

  for (const unit of sortedUnits) {
    let bestIndex = 0;
    let bestD = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const d = (remaining[i].x - unit.x) ** 2 + (remaining[i].y - unit.y) ** 2;
      if (d < bestD) {
        bestD = d;
        bestIndex = i;
      }
    }
    result.push({ unit, slot: remaining[bestIndex] });
    remaining.splice(bestIndex, 1);
    if (!remaining.length) break;
  }
  return result;
}
