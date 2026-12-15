import type { FormationStyle } from './types';
import type { World } from './terrain';
import type { Vec } from './types';

export interface FormationPlan {
  slots: Vec[];
  dir: Vec;
}

interface FormationLayout {
  cols: number;
  lateral: number;
  depth: number;
  /** Shift every other rank sideways so a tight wall interlocks. */
  stagger: number;
}

/** Distinct, readable formations rather than one spacing for every order. */
function layoutFor(style: FormationStyle, count: number): FormationLayout {
  if (style === 'shield') {
    return {
      cols: Math.max(1, Math.min(10, Math.ceil(count / 2))),
      lateral: 19,
      depth: 21,
      stagger: 8,
    };
  }
  if (style === 'loose') {
    return {
      cols: Math.max(1, Math.min(10, Math.ceil(Math.sqrt(Math.max(1, count))))),
      lateral: 42,
      depth: 43,
      stagger: 18,
    };
  }
  return {
    cols: Math.max(1, Math.min(10, Math.ceil(count / 3))),
    lateral: 28,
    depth: 29,
    stagger: 0,
  };
}

/** Build a block formation facing a direction, with the click point at its centre. */
export function planFormation(
  count: number,
  point: Vec,
  groupCenter: Vec,
  world: World,
  style: FormationStyle = 'line',
): FormationPlan {
  let dir: Vec = { x: point.x - groupCenter.x, y: point.y - groupCenter.y };
  const len = Math.hypot(dir.x, dir.y);
  if (len < 3) dir = { x: 1, y: 0 };
  else dir = { x: dir.x / len, y: dir.y / len };
  const perp = { x: -dir.y, y: dir.x };

  const layout = layoutFor(style, count);
  const cols = Math.min(layout.cols, Math.max(1, count));
  const rows = Math.ceil(count / cols);
  const spacingX = layout.lateral;
  const spacingY = layout.depth;

  const slots: Vec[] = [];
  for (let r = 0; r < rows && slots.length < count; r++) {
    const rowCount = Math.min(cols, count - r * cols);
    const stagger = r % 2 === 1 ? layout.stagger : 0;
    for (let c = 0; c < rowCount; c++) {
      const lateral = (c - (rowCount - 1) / 2) * spacingX + stagger;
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

/** Greedy globally-nearest slot assignment: no unit crosses the formation. */
export function assignSlots<T extends { x: number; y: number }>(units: T[], slots: Vec[]): Array<{ unit: T; slot: Vec }> {
  const remainingUnits = units.slice();
  const remainingSlots = slots.slice();
  const result: Array<{ unit: T; slot: Vec }> = [];

  while (remainingUnits.length && remainingSlots.length) {
    let bestUnit = 0;
    let bestSlot = 0;
    let bestD = Infinity;
    for (let ui = 0; ui < remainingUnits.length; ui++) {
      const u = remainingUnits[ui];
      for (let si = 0; si < remainingSlots.length; si++) {
        const s = remainingSlots[si];
        const d = (s.x - u.x) ** 2 + (s.y - u.y) ** 2;
        if (d < bestD) {
          bestD = d;
          bestUnit = ui;
          bestSlot = si;
        }
      }
    }
    result.push({ unit: remainingUnits[bestUnit], slot: remainingSlots[bestSlot] });
    remainingUnits.splice(bestUnit, 1);
    remainingSlots.splice(bestSlot, 1);
  }
  return result;
}
