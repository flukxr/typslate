/** The text around what the content tree does not hold. */

/** The letters and digits before and after a place. */
export interface Around {
  readonly before: string;
  readonly after: string;
  readonly place: Place | undefined;
  /** Whether what comes after is the caption of the figure it is in. */
  readonly captioned?: boolean;
}

/** What a text may stand in that both the tree and the layout tell. */
export type Place = "caption" | "cell" | "footnote" | "heading" | "item";

/** Letters enough to know a place by. */
export const REACH = 60;

/** The letters and digits of a text, in one case. */
export const letters = (text: string): string =>
  text.toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
