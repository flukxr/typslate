/** A small XML parser: namespace prefixes are dropped, those of attributes too. */
export interface Node {
  name: string;
  attrs: Record<string, string>;
  children: Node[];
  text: string;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, code: string) =>
    code[0] === "#"
      ? String.fromCodePoint(code[1]!.toLowerCase() === "x" ? parseInt(code.slice(2), 16) : Number(code.slice(1)))
      : (ENTITIES[code] ?? whole),
  );
}

const local = (name: string): string => name.slice(name.indexOf(":") + 1);

export function parseXml(source: string): Node {
  const root: Node = { name: "", attrs: {}, children: [], text: "" };
  const stack = [root];
  const pattern = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<!(?:[^>]*)>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  for (const m of source.matchAll(pattern)) {
    const top = stack[stack.length - 1]!;
    if (m[1] !== undefined) top.text += m[1];
    else if (m[2] !== undefined) { if (stack.length > 1) stack.pop(); }
    else if (m[3] !== undefined) {
      const node: Node = { name: local(m[3]), attrs: {}, children: [], text: "" };
      for (const a of (m[4] ?? "").matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g))
        node.attrs[local(a[1]!)] = decode(a[2] ?? a[3] ?? "");
      top.children.push(node);
      if (!m[5]) stack.push(node);
    } else if (m[6] !== undefined) top.text += decode(m[6]);
  }
  return root.children[0] ?? root;
}

export const child = (node: Node | undefined, name: string): Node | undefined =>
  node?.children.find((c) => c.name === name);
export const children = (node: Node | undefined, name: string): Node[] =>
  node?.children.filter((c) => c.name === name) ?? [];
export const val = (node: Node | undefined, name: string): string | undefined => child(node, name)?.attrs.val;
/** A logical property of OOXML: an element without `val` means yes. undefined when there is no such property. */
export function flag(node: Node | undefined, name: string): boolean | undefined {
  const found = child(node, name);
  if (!found) return undefined;
  const v = found.attrs.val;
  return !(v === "0" || v === "false" || v === "off");
}
export const int = (value: string | undefined): number | undefined => {
  if (value === undefined) return undefined;
  const n = Math.trunc(Number(value));
  return Number.isFinite(n) ? n : undefined;
};
