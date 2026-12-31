/** Text read from the layout. */
import type { Alignment, Inline, Paragraph, RunStyle } from "../../ir/types.js";
import type { RawNode } from "../raw.js";
import { plainText } from "../nodes.js";
import { textOf, type PagedElement, type PagedRun } from "../paged/tree.js";
import { joinRuns, rightOf, sameLine, spaced } from "../paged/lines.js";
import { laid, type Laid, type Scope } from "../from-paged.js";

/**
 * Code as printed, line by line, with the spaces Typst set between runs and
 * in front of each line counted in characters of the monospaced font.
 */
export function codeOf(runs: readonly PagedRun[]): string {
  const sample = runs.find((run) => run.text.length > 0 && run.width > 0);
  if (!sample) return "";
  const char = sample.width / sample.text.length;
  const left = Math.min(...runs.map((run) => run.x));
  const lines = linesOf(runs);
  // Empty lines print nothing: count them from the distance between lines
  const steps = lines
    .slice(1)
    .map((line, index) => line[0]!.y - lines[index]![0]!.y)
    .filter((step) => step > 0);
  const pitch = steps.length > 0 ? Math.min(...steps) : 0;
  return lines
    .map((line, index) => {
      const before = lines[index - 1]?.[0];
      const step = before ? line[0]!.y - before.y : 0;
      const empty =
        pitch > 0 && before?.page === line[0]!.page
          ? Math.max(0, Math.round(step / pitch) - 1)
          : 0;
      let out = "";
      let at = left;
      for (const run of line) {
        out += " ".repeat(Math.max(0, Math.round((run.x - at) / char)));
        out += run.text;
        at = run.x + run.width;
      }
      return "\n".repeat(empty) + out.trimEnd();
    })
    .join("\n");
}

/** Roles that mark text inside a line rather than a block. */
export const INLINE: ReadonlySet<string> = new Set([
  "Span",
  "Link",
  "Em",
  "Strong",
  "Reference",
  "Quote",
  "Annot",
]);

/** Whether an element is a formula in a line of text. */
export const isInlineFormula = ({ node }: PagedElement): boolean =>
  node?.kind === "equation" && node.fields.block !== true;

/** A formula in a line as one run, after the run `before`. */
export function formulaRun(
  element: PagedElement,
  before: PagedRun | undefined,
): PagedRun {
  const runs = textOf(element);
  const at = element.at!;
  return {
    text: plainText(element.node),
    ...at,
    width: Math.max(at.x, ...runs.map(rightOf)) - at.x,
    size: before?.size ?? Math.max(1, ...runs.map(({ size }) => size)),
    formula: element.node!,
  };
}

export function paragraphs(
  runs: readonly PagedRun[],
  scope: Scope,
  split: boolean,
): Laid[] {
  const groups: PagedRun[][] = [];
  for (const line of linesOf(runs)) {
    const before = groups.at(-1)?.at(-1);
    const head = line[0]!;
    const apart =
      !before ||
      before.page !== head.page ||
      head.y - before.y > Math.max(before.size, head.size) * 1.8;
    if (split && apart) groups.push([...line]);
    else if (groups.length === 0) groups.push([...line]);
    else groups.at(-1)!.push(...line);
  }
  return groups.flatMap((group) => {
    const align = alignOf(group, scope);
    const content = inlinesOf(
      group,
      scope.narrow ? withinOwn(group, scope, align !== undefined) : scope,
      align !== undefined,
    );
    if (content.length === 0) return [];
    const block: Paragraph = {
      type: "paragraph",
      content,
      ...(align ? { align } : {}),
    };
    return [laid(block, group)];
  });
}

/** Lines that fill a width of their own by chance are fewer than this. */
const TELLING = 4;

/**
 * The scope with the edges of the lines themselves, where these are filled
 * as in a block narrower than the area.
 */
function withinOwn(
  runs: readonly PagedRun[],
  scope: Scope,
  aligned: boolean,
): Scope {
  const lines = linesOf(runs);
  const own: Scope = {
    ...scope,
    left: Math.min(...runs.map(({ x }) => x)),
    right: Math.max(...runs.map(rightOf)),
  };
  const filled = lines.every((line, index) => {
    const next = lines[index + 1]?.[0];
    return !next || !broken(line, next, own, aligned);
  });
  return lines.length >= TELLING && filled ? own : scope;
}

/**
 * The text of the lines, with a line break after each line the next line's
 * first word would have fit on: Typst did not wrap there, it was told to.
 */
function inlinesOf(
  runs: readonly PagedRun[],
  scope: Scope,
  aligned: boolean,
): Inline[] {
  const lines = linesOf(runs);
  const out: Inline[] = [];
  let text: PagedRun[] = [];
  // The run a footnote follows, to space the text after it by
  let after: PagedRun | undefined;
  const flush = (): void => {
    const joined = joinRuns(text);
    const first = text[0];
    if (joined)
      out.push(
        ...lookedOf(
          text,
          scope,
          after !== undefined &&
            first !== undefined &&
            spaced(after, first) &&
            !/^[,.;:!?)\]}»”’…]/u.test(joined),
        ),
      );
    text = [];
    after = undefined;
  };
  lines.forEach((line, index) => {
    for (const run of line) {
      text.push(run);
      const notes = scope.notes.get(run);
      if (!notes) continue;
      flush();
      out.push(...notes);
      after = run;
    }
    const next = lines[index + 1]?.[0];
    if (!next || scope.inline || !broken(line, next, scope, aligned)) return;
    flush();
    out.push({ type: "line-break" });
  });
  flush();
  while (out.at(-1)?.type === "line-break") out.pop();
  return out;
}

/** What a run is, and how it looks, apart from the text it holds. */
interface Dress {
  readonly formula?: RawNode | undefined;
  readonly url?: string | undefined;
  readonly code?: true | undefined;
  readonly style?: RunStyle | undefined;
}

/** Runs of these looks are one text: a formula is each one of its own. */
const alike = (a: Dress, b: Dress): boolean =>
  !a.formula &&
  !b.formula &&
  a.url === b.url &&
  a.code === b.code &&
  JSON.stringify(a.style) === JSON.stringify(b.style);

function dressOf(run: PagedRun, scope: Scope): Dress {
  const { formula, url, code, script } = run;
  if (formula) return { formula };
  const { reading } = scope;
  const look = reading && !code ? reading.look(run)?.style : undefined;
  // Letters raised or lowered are smaller, which Word sets them itself
  const { size: _, ...raised } = look ?? {};
  const style = script ? { ...raised, script } : look;
  return { ...(reading ? { url, code } : {}), ...(style ? { style } : {}) };
}

/**
 * The runs joined into text, those that look different apart, after a space
 * where `space` tells so.
 */
function lookedOf(
  runs: readonly PagedRun[],
  scope: Scope,
  space: boolean,
): Inline[] {
  const out: Inline[] = [];
  const add = (text: string) => {
    const last = out.at(-1);
    if (last?.type === "text")
      out[out.length - 1] = { type: "text", text: last.text + text };
    else out.push({ type: "text", text });
  };
  if (space) add(" ");
  const parts: PagedRun[][] = [];
  const dresses: Dress[] = [];
  for (const run of runs) {
    const dress = dressOf(run, scope);
    // Spaces look the same in any look
    const blank = run.text.trim() === "" && !run.formula;
    const last = dresses.at(-1);
    if (last && (alike(last, dress) || (blank && !last.formula)))
      parts.at(-1)!.push(run);
    else {
      parts.push([run]);
      dresses.push(dress);
    }
  }
  parts.forEach((part, index) => {
    const { text } = part[0]!;
    const { formula, url, code, style } = dresses[index]!;
    // Joined on its own, a part loses the space that parts it from others
    const before = parts[index - 1]?.at(-1);
    if (
      before &&
      (/\s$/u.test(before.text) ||
        /^\s/u.test(text) ||
        spaced(before, part[0]!))
    )
      add(" ");
    if (formula) {
      out.push({ type: "math", math: scope.reading!.math(formula) });
      return;
    }
    const joined = joinRuns(part);
    if (joined === "") return;
    if (!url && !code && !style) {
      add(joined);
      return;
    }
    const plain: Inline = { type: code ? "code" : "text", text: joined };
    const styled: Inline = style
      ? { type: "styled", style, content: [plain] }
      : plain;
    out.push(url ? { type: "link", url, content: [styled] } : styled);
  });
  return out;
}

/**
 * Whether the next line's first word would have fit on the line: at its end
 * for text set from the left, in the width of the area for text centred or
 * set to the right.
 */
function broken(
  line: readonly PagedRun[],
  next: PagedRun,
  scope: Scope,
  aligned: boolean,
): boolean {
  const left = Math.min(...line.map((run) => run.x));
  const right = Math.max(...line.map(rightOf));
  const word = /^\S*/.exec(next.text.trimStart())?.[0] ?? "";
  if (!word) return false;
  const wordWidth = (next.width * word.length) / next.text.length;
  const space = next.size / 3;
  return aligned
    ? right - left + space + wordWidth < scope.right - scope.left - 1
    : right + space + wordWidth < scope.right - 1;
}

/** Runs split into lines, where a run starts lower down or on a new page. */
function linesOf(runs: readonly PagedRun[]): PagedRun[][] {
  const lines: PagedRun[][] = [];
  for (const run of runs) {
    const line = lines.at(-1);
    const previous = line?.at(-1);
    if (line && previous && sameLine(previous, run)) line.push(run);
    else lines.push([run]);
  }
  return lines;
}

/** How the lines sit between the edges of the text area, when not at the start. */
function alignOf(
  runs: readonly PagedRun[],
  scope: Scope,
): Alignment | undefined {
  const edges = linesOf(runs).map((line) => ({
    left: Math.min(...line.map((run) => run.x)),
    right: Math.max(...line.map(rightOf)),
  }));
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= 2;
  if (edges.every((edge) => near(edge.left, scope.left))) return undefined;
  if (edges.every((edge) => near(edge.right, scope.right))) return "right";
  const middle = (scope.left + scope.right) / 2;
  if (edges.every((edge) => near((edge.left + edge.right) / 2, middle)))
    return "center";
  return undefined;
}
