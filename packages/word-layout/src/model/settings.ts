/** The settings of a document that layout depends on (word/settings.xml). */
import { child, children, flag, int, val, type Node } from "./xml.ts";

export interface Settings {
  mode: number; autoHyphenation: boolean; hyphenLimit: number; hyphenZone: number; hyphenateCaps: boolean;
  /** doNotUseHTMLParagraphAutoSpacing: spacings add up instead of the larger being taken. */
  addSpacing: boolean;
  /**
   * Rule `hyphen-at-bottom`, mode 15. What moves on when a page ends with a hyphen: nothing
   * (allowHyphenationAtTrackBottom = 1), only the word (useWord2013TrackBottomHyphenation = 0) or the whole line.
   */
  bottomHyphen: "stays" | "word" | "line";
  /** splitPgBreakAndParaMark: a paragraph mark after a page break goes to the new page as an empty line. Has no effect from mode 15. */
  markAfterBreak: boolean;
  defaultTab: number;
  /** Whether columns are levelled in front of a continuous section (noColumnBalance turns it off). */
  balance: boolean;
  /** Whether East Asian typesetting is on (rule `east-enabled`, `east.ts`). */
  east: boolean;
  /** characterSpacingControl: punctuation marks shrink (rule `mark-shrink`). */
  compressPunctuation: boolean;
  /** Even pages have headers and footers of their own. */
  evenHeaders: boolean;
}

export function readSettings(root: Node | undefined, east: boolean): Settings {
  const compat = child(root, "compat");
  const named = (name: string): string | undefined =>
    children(compat, "compatSetting").find((s) => s.attrs.name === name)?.attrs.val;
  const on = (v: string | undefined): boolean => v !== undefined && !["0", "false", "off"].includes(v);
  const mode = int(named("compatibilityMode")) ?? 12;
  return {
    mode,
    autoHyphenation: flag(root, "autoHyphenation") ?? false,
    hyphenLimit: int(val(root, "consecutiveHyphenLimit")) ?? 0,
    hyphenZone: int(val(root, "hyphenationZone")) ?? 360,
    hyphenateCaps: !(flag(root, "doNotHyphenateCaps") ?? false),
    addSpacing: flag(compat, "doNotUseHTMLParagraphAutoSpacing") ?? false,
    bottomHyphen: mode < 15 || on(named("allowHyphenationAtTrackBottom")) ? "stays"
      : named("useWord2013TrackBottomHyphenation") === "0" ? "word" : "line",
    markAfterBreak: mode < 15 && (flag(compat, "splitPgBreakAndParaMark") ?? false),
    balance: !(flag(compat, "noColumnBalance") ?? false),
    east,
    compressPunctuation: (val(root, "characterSpacingControl") ?? "").startsWith("compressPunctuation"),
    evenHeaders: flag(root, "evenAndOddHeaders") ?? false,
    defaultTab: int(val(root, "defaultTabStop")) ?? 720,
  };
}
