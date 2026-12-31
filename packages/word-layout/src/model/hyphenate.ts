/** Where words are hyphenated by the patterns of TeX (Liang's algorithm): Typst uses the same patterns. */
export interface Patterns { points: Map<string, number[]>; words: Map<string, number[]>; longest: number }

/** Rule `hyphen-places`: how many letters stay before and after the hyphen. */
export const MIN_LEFT = 2, MIN_RIGHT = 3;

export function readPatterns(patterns: string, exceptions = ""): Patterns {
  const points = new Map<string, number[]>(), words = new Map<string, number[]>();
  let longest = 0;
  for (const pattern of patterns.split(/\s+/).filter(Boolean)) {
    const marks = [0];
    let text = "";
    for (const ch of pattern) {
      if (ch >= "0" && ch <= "9") marks[marks.length - 1] = Number(ch);
      else { text += ch; marks.push(0); }
    }
    points.set(text, marks);
    longest = Math.max(longest, text.length);
  }
  for (const word of exceptions.split(/\s+/).filter(Boolean)) {
    const at: number[] = [];
    let length = 0;
    for (const part of word.split("-").slice(0, -1)) at.push((length += part.length));
    words.set(word.replaceAll("-", ""), at);
  }
  return { points, words, longest };
}

/** How Word's dictionary differs from the patterns of TeX in one language. */
interface Own { left?: (word: string) => number | undefined; extra?: (word: string) => number[] }

/**
 * Rule `hyphen-dictionary`, taken from desktop Word on 10,447 words: a Russian word that starts with «на» does not break
 * before its fourth letter («настройки», «найден»: never), and after the prefix «не» it does. 98.9 % of the words agree.
 */
const OWN: Record<string, Own> = {
  ru: { left: (w) => (w.startsWith("на") ? 4 : undefined), extra: (w) => (w.startsWith("не") && w.length >= 5 ? [2] : []) },
};

/** There is no hyphenation where Latin meets Cyrillic («JavaScriptпрограмма»). */
const isLatin = (ch: string): boolean => /\p{Script=Latin}/u.test(ch);

export function hyphenPoints(word: string, p: Patterns, own?: Own): number[] {
  const text = word.toLowerCase();
  const left = own?.left?.(text) ?? MIN_LEFT;
  const allowed = (i: number): boolean => i >= left && i <= text.length - MIN_RIGHT && isLatin(text[i - 1]!) === isLatin(text[i]!);
  const known = p.words.get(text);
  if (known) return known.filter(allowed);
  const framed = `.${text}.`;
  const marks = new Array<number>(framed.length + 1).fill(0);
  for (let i = 0; i < framed.length; i++)
    for (let n = 1; n <= p.longest && i + n <= framed.length; n++)
      p.points.get(framed.slice(i, i + n))?.forEach((m, k) => { marks[i + k] = Math.max(marks[i + k]!, m); });
  const extra = own?.extra?.(text) ?? [];
  return Array.from({ length: text.length }, (_, i) => i).filter((i) => (allowed(i) && marks[i + 1]! % 2 === 1) || extra.includes(i));
}

/** The dictionary by the language of the run: «ru-RU» → «ru». No patterns, no hyphenation. */
export function hyphenator(languages: Map<string, Patterns>): (word: string, lang: string) => number[] {
  const cache = new Map<string, number[]>();
  return (word, lang) => {
    // The language comes from w:lang alone: Word does not hyphenate Latin letters inside a Russian run
    const key = lang.slice(0, 2);
    const patterns = languages.get(key);
    if (!patterns) return [];
    let found = cache.get(key + word);
    if (!found) cache.set(key + word, (found = hyphenPoints(word, patterns, OWN[key])));
    return found;
  };
}
