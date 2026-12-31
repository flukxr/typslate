/**
 * Rule `kinsoku`: characters Word neither starts nor ends a line with. The lists were taken from Word
 * by experiment; `w:lang w:eastAsia` of the run with the character picks one. Without that attribute, and
 * with Russian and English, nothing is forbidden. Here too are the marks that hang past the edge when justified
 * (`hang`, rule `hanging-mark`) and that halve (`soft`, rule `mark-shrink`): an experiment with `overflowPunct`.
 */
interface Ban { first: ReadonlySet<string>; last: ReadonlySet<string>; hang: ReadonlySet<string>; soft: ReadonlySet<string> }

const ban = (first: string, last: string, hang = "", soft = ""): Ban => ({ first: new Set(first), last: new Set(last), hang: new Set(hang), soft: new Set(soft) });

const JAPANESE = ban("!%),.:;?]}¢°’”‰′″℃、。々〉》」』】〕゛゜ゝゞ・ヽヾ！％），．：；？］｝￠｡､･", "$([\\{£¥‘“〈《「『【〔＄（［｛￡￥",
  "、。，．）］｝」』】”’,.", "、。，．：；）］｝〕〉》」』】（［｛〔〈《「『【“”‘’・·");
const SIMPLIFIED = ban("!%),.:;>?]}¢¨°·―’”…‰′″›℃、。〃〉》」』】〕〗〞！＂％＇），．：；？］｀｜｝～￠", "$([{£¥·‘“〈《「『【〔〖〝＄（．［｛￡￥",
  "、。，：；！？）］｝〕〉》」』】”’％,.):;!?%", "、。，．：；！）］｝〕〉》」』】（［｛〔〈《「『【“”‘’·");
const TRADITIONAL = ban("!),.:;?]}¢·’”•…′、。〉》」』】〕〞！），．：；？］｜｝､", "([{£¥‘“〈《「『【〔〝（｛",
  "、。，．：；！？）］｝〕〉》」』】”’,.):;!?", "、。，．：；）］｝〕〉》」』】（［｛〔〈《「『【·");
const KOREAN = ban("!%),.:;?]}¢°’”′″℃〉》」』】〕！％），．：；？］｝￠", "$([\\{£¥‘“〈《「『【〔＄（［｛￡￥￦",
  ",.)", "〕〉》」』】〔〈《「『【“”‘’·");

/** What a language forbids, or `undefined` when nothing. */
export function bans(lang: string): Ban | undefined {
  if (/^ja\b/i.test(lang)) return JAPANESE;
  if (/^zh-(tw|hk|mo|hant)/i.test(lang)) return TRADITIONAL;
  if (/^zh\b/i.test(lang)) return SIMPLIFIED;
  return /^ko\b/i.test(lang) ? KOREAN : undefined;
}

export const isKorean = (lang: string): boolean => /^ko\b/i.test(lang);
