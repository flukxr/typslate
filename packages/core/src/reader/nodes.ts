/** Reading the raw content tree Typst gave, node by node. */
import type { RawNode } from "./raw.js";

/** Plain text of a value Typst serialised to JSON, content included. */
export function contentText(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) return value.map(contentText).join("");
  if (typeof value !== "object" || value === null) return "";
  const content = value as Record<string, unknown>;
  switch (content.func) {
    case "space":
      return " ";
    case "linebreak":
    case "parbreak":
      return "\n";
  }
  for (const key of ["text", "children", "body", "child"])
    if (content[key] !== undefined) return contentText(content[key]);
  return "";
}

/**
 * All the text in a value Typst serialised to JSON or in a node of the tree,
 * that of formulas and footnotes too, as Typst's own plain text has it: what
 * an element is known by on either side.
 */
export function wholeText(value: unknown): string {
  if (Array.isArray(value)) return value.map(wholeText).join("");
  if (typeof value !== "object" || value === null) return "";
  const own = value as Record<string, unknown>;
  const fields = isNode(value) ? value.fields : own;
  switch (own.func ?? own.kind) {
    case "space":
      return " ";
    case "linebreak":
    case "parbreak":
      return "\n";
    case "smartquote":
      return fields.double === false ? "'" : '"';
  }
  return Object.entries(fields)
    .map(([key, item]) =>
      typeof item === "string" ? (key === "text" ? item : "") : wholeText(item),
    )
    .join("");
}

/** Whitespace collapsed, so text from the tree and from the probes compare. */
export function normalized(text: string): string {
  return text.replace(/[ \t\n]+/g, " ").trim();
}

export function isNode(value: unknown): value is RawNode {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { kind?: unknown }).kind === "string" &&
    typeof (value as { fields?: unknown }).fields === "object" &&
    (value as { fields?: unknown }).fields !== null
  );
}

export function field(node: RawNode, name: string): RawNode | undefined {
  const value = node.fields[name];
  return isNode(value) ? value : undefined;
}

export function stringField(node: RawNode, name: string): string | undefined {
  const value = node.fields[name];
  return typeof value === "string" ? value : undefined;
}

/** Typst serialises labels as "<name>"; the walker already strips them, refs do not. */
export function labelName(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  return value.startsWith("<") && value.endsWith(">")
    ? value.slice(1, -1)
    : value;
}

/** The elements a set or show rule begins or ends before. */
const afterRules = new WeakSet<RawNode>();

/**
 * Whether a set or show rule begins or ends right before an element of a
 * stream. Which rule it is, evaluation does not tell.
 */
export const followsRule = (node: RawNode): boolean => afterRules.has(node);

/** Flattens sequences and style wrappers into a linear stream of elements. */
export function flatten(
  node: RawNode | undefined,
  out: RawNode[] = [],
): RawNode[] {
  // `hide` takes up space but prints nothing, such as index entries a
  // template places in the text
  if (!node || node.kind === "hide") return out;
  if (node.kind === "sequence") {
    const { children, rules } = node.fields;
    if (!Array.isArray(children)) return out;
    const places = new Set(Array.isArray(rules) ? rules : []);
    let ruled = false;
    children.forEach((child, index) => {
      const from = out.length;
      ruled ||= places.has(index);
      if (isNode(child)) flatten(child, out);
      if (!ruled || out.length === from) return;
      afterRules.add(out[from]!);
      ruled = false;
    });
  } else if (node.kind === "styled") {
    flatten(field(node, "child"), out);
  } else {
    out.push(node);
  }
  return out;
}

/** Readable text of any subtree; used for math fallbacks and unsupported elements. */
export function plainText(node: unknown): string {
  if (Array.isArray(node)) return node.map(plainText).join("");
  if (!isNode(node)) return "";
  switch (node.kind) {
    case "hide":
      return "";
    case "text":
    case "symbol":
      return stringField(node, "text") ?? "";
    case "space":
      return " ";
    case "linebreak":
    case "parbreak":
      return "\n";
    case "smartquote":
      return node.fields.double === false ? "'" : '"';
    case "attach": {
      const base = plainText(node.fields.base);
      const { tl, bl, tr, br, t, b } = node.fields;
      // Left scripts have no shorthand in Typst
      if (isNode(tl) || isNode(bl)) {
        const scripts = (["tl", "bl", "t", "b", "tr", "br"] as const)
          .filter((key) => isNode(node.fields[key]))
          .map((key) => `${key}: ${plainText(node.fields[key])}`);
        return `attach(${base}, ${scripts.join(", ")})`;
      }
      let text = base;
      if (isNode(tr) && tr.kind === "primes") text += plainText(tr);
      for (const sub of [b, br])
        if (isNode(sub)) text += `_${group(plainText(sub))}`;
      for (const sup of [t, tr])
        if (isNode(sup) && sup.kind !== "primes")
          text += `^${group(plainText(sup))}`;
      return text;
    }
    case "frac":
      return `(${plainText(node.fields.num)})/(${plainText(node.fields.denom)})`;
    case "root":
      return isNode(node.fields.index)
        ? `root(${plainText(node.fields.index)}, ${plainText(node.fields.radicand)})`
        : `root(${plainText(node.fields.radicand)})`;
    // Matrices and friends are written as in Typst's own math syntax
    case "mat":
      return `mat(${arrayOf(node.fields.rows)
        .map((row) => arrayOf(row).map(plainText).join(", "))
        .join("; ")})`;
    case "vec":
    case "cases":
      return `${node.kind}(${arrayOf(node.fields.children).map(plainText).join(", ")})`;
    case "binom":
      return `binom(${plainText(node.fields.upper)}, ${arrayOf(node.fields.lower).map(plainText).join(", ")})`;
    case "styled":
      return inStyles(node, plainText(node.fields.child));
    case "class":
      // The d of a differential is upright as it is
      return differentialOf(node) ?? plainText(node.fields.body);
    case "primes":
      return "′".repeat(
        typeof node.fields.count === "number" ? node.fields.count : 1,
      );
    default: {
      if (Array.isArray(node.fields.children))
        return plainText(node.fields.children);
      for (const key of ["body", "child", "text"]) {
        const value = node.fields[key];
        if (typeof value === "string") return value;
        if (isNode(value)) return plainText(value);
      }
      return "";
    }
  }
}

/** Typst's names of the styles of formulas a `styled` node sets. */
const VARIANTS: Readonly<Record<string, string>> = {
  serif: "serif",
  "sans-serif": "sans",
  fraktur: "frak",
  monospace: "mono",
  "double-struck": "bb",
  calligraphic: "cal",
  script: "scr",
};

/** Text in the calls that give a formula its styles, as `bold(cal(A))`. */
function inStyles({ fields }: RawNode, text: string): string {
  let out = text;
  const variant =
    typeof fields.variant === "string" ? VARIANTS[fields.variant] : undefined;
  if (variant) out = `${variant}(${out})`;
  if (typeof fields.italic === "boolean")
    out = `${fields.italic ? "italic" : "upright"}(${out})`;
  return fields.bold === true ? `bold(${out})` : out;
}

/** The letter `dif` or `Dif` prints after its space: a unary d, upright. */
export function differentialOf(node: RawNode): string | undefined {
  if (node.kind !== "class" || node.fields.class !== "unary") return undefined;
  let body = node.fields.body;
  while (isNode(body)) {
    const children = body.fields.children;
    if (body.kind === "styled") body = body.fields.child;
    else if (body.kind === "sequence" && arrayOf(children).length === 1)
      body = arrayOf(children)[0];
    else break;
  }
  const text = isNode(body) ? stringField(body, "text") : undefined;
  return text === "d" || text === "D" ? text : undefined;
}

function arrayOf(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : value === undefined ? [] : [value];
}

/** Parenthesises multi-character scripts: `x^2`, but `x^(n+1)`. */
function group(text: string): string {
  return [...text].length <= 1 ? text : `(${text})`;
}

/** Elements that print nothing and lose nothing. */
export const IGNORED = new Set(["metadata", "counter-update", "state-update"]);

/**
 * The kind of a figure as Typst gives it: the one the document set, or else
 * that of the first image, table or code block in its body, and `image`
 * when there is none of them.
 */
export function figureKindOf(node: RawNode): string {
  const set = node.fields.kind;
  if (typeof set === "string") return set;
  const found = firstOf(field(node, "body"), FIGURABLE);
  return found ?? "image";
}

/** Elements a figure takes its kind from. */
const FIGURABLE = new Set(["image", "table", "raw"]);

/** The kind of the first node of `kinds` in `node`, depth first. */
export function firstOf(
  node: RawNode | undefined,
  kinds: ReadonlySet<string>,
): string | undefined {
  if (!node) return undefined;
  if (kinds.has(node.kind)) return node.kind;
  for (const value of Object.values(node.fields)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (typeof item !== "object" || item === null || !("kind" in item))
        continue;
      const found = firstOf(item as RawNode, kinds);
      if (found) return found;
    }
  }
  return undefined;
}
