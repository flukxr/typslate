/** The columns of a section: widths, and levelling them in front of a continuous section. */
import type { Pages } from "./pages.ts";
import { PART } from "./units.ts";
import { children, int, type Node } from "./xml.ts";

export interface Column { width: number; space: number }

/** `room` is the width of the text area in twips. */
export function readColumns(node: Node | undefined, room: number): Column[] {
  const own = children(node, "col").map((c) => ({ width: int(c.attrs.w) ?? 0, space: int(c.attrs.space) ?? 0 }));
  const count = int(node?.attrs.num) ?? 1, equal = node?.attrs.equalWidth;
  if (own.length > 0 && (equal === "0" || equal === "false")) return own;
  const space = int(node?.attrs.space) ?? 720;
  if (count <= 1) return [{ width: room, space: 0 }];
  return Array.from({ length: count }, () => ({ width: (room - space * (count - 1)) / count, space }));
}

/** The left edge of a column from the left edge of the text area, twips. */
export const columnLeft = (columns: readonly Column[], at: number): number => columns.slice(0, at).reduce((s, c) => s + c.width + c.space, 0);

/** Slack for the height of columns: anything from 0.7 to 1.0 pt was measured to do. */
const SLACK = 0.9 * PART;

/**
 * Rule `column-balance`: in front of a continuous section Word tries column heights a step of the section's lowest
 * line apart and takes the smallest at which the text, poured in order, fits. `run` lays out the whole section
 * from the current place, `step` is the height of the lowest line. 194 of 200 experiments.
 */
export function balance(pages: Pages, step: number, run: () => void): void {
  const back = pages.save();
  run();
  const page = pages.page, used = pages.filled();
  if (used <= 0 || step <= 0) return;
  const top = pages.regionTop, most = pages.height;
  for (let k = Math.max(1, Math.floor((used / pages.section.columns.length / step) * 0.6)); ; k++) {
    const height = top + k * step + SLACK;
    back();
    pages.limit = { page, height: Math.min(height, most) };
    pages.forced = false;
    run();
    if ((pages.page === page && !pages.forced) || height >= most) break;
  }
  pages.limit = undefined;
}
