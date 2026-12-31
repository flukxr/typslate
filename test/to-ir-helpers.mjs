/** Nodes of the content tree, and the document read from them. */
import { toIr } from "@typslate/core";

export const el = (kind, fields = {}) => ({ kind, fields });

export const text = (value) => el("text", { text: value });

export const seq = (...children) => el("sequence", { children });

export const space = el("space");

export function ir(...children) {
  return irWithProbes([], ...children);
}

export function irWithProbes(probes, ...children) {
  return toIr({
    root: seq(...children),
    probes,
    typstVersion: "0.15.1",
    sourcePath: "/doc.typ",
  });
}
