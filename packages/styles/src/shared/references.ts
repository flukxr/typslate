/** References to what the guide numbers. */
import type { Ref } from "@typslate/core";
import { REFERENCE, SUPPLEMENT, wordFor } from "./names.js";
import { Thesis } from "./state.js";

/** The reference with the number its target has now, and the guide's word. */
export function referenceOf(thesis: Thesis, ref: Ref, before: string): Ref {
  const target = thesis.targets.get(ref.target);
  if (!target || ref.text === "") return ref;
  const printed = ref.text === undefined ? null : REFERENCE.exec(ref.text);
  if (ref.text !== undefined && !printed) return ref;
  const supplement = printed?.[1] ?? target.word;
  const starts =
    /(^|[.!?…]\s*)$/.test(before) &&
    !/(^|[\s\u00a0(])(см|ср|т\.\s?е)\.\s*$/i.test(before);
  const own = wordFor(target.word, before);
  const word =
    printed && !SUPPLEMENT.test(supplement as string)
      ? (supplement as string)
      : starts
        ? own.charAt(0).toLocaleUpperCase("ru") + own.slice(1)
        : own;
  return {
    ...ref,
    text: [word, target.number].filter(Boolean).join("\u00a0"),
  };
}

/** Notes a number other than Typst printed, which typed references keep. */
export function renumbered(
  thesis: Thesis,
  element: string,
  old: string | undefined,
  number: string | undefined,
  text: string,
) {
  if (old === undefined || old === number) return;
  thesis.journal?.note(
    "renumbered",
    "numbers changed to those the style sets: references follow, but " +
      "numbers typed as text do not",
    { element, sample: `${old} → ${number ?? "no number"}: ${text}` },
  );
}
