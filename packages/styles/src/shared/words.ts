/** Words the styles put into documents, in the cases they need. */

/** A word in the cases a reference can stand in. */
export interface Word {
  readonly nominative: string;
  readonly genitive: string;
  readonly dative: string;
  readonly prepositional: string;
}

const word = (
  nominative: string,
  genitive: string,
  dative: string,
  prepositional: string,
): Word => ({ nominative, genitive, dative, prepositional });

/** The words of references, by what they lead to. */
export const WORDS = {
  heading: word("раздел", "раздела", "разделу", "разделе"),
  appendix: word("приложение", "приложения", "приложению", "приложении"),
  formula: word("формула", "формулы", "формуле", "формуле"),
  image: word("рисунок", "рисунка", "рисунку", "рисунке"),
  table: word("таблица", "таблицы", "таблице", "таблице"),
  raw: word("листинг", "листинга", "листингу", "листинге"),
};

/** The case a word takes by the preposition before it, where one decides it. */
export const CASES: readonly (readonly [RegExp, keyof Word])[] = [
  [/(?:^|[\s\u00a0(])(?:на|в|во|о|об|при)[\s\u00a0]+$/i, "prepositional"],
  [/(?:^|[\s\u00a0(])(?:по|к|согласно)[\s\u00a0]+$/i, "dative"],
  [/(?:^|[\s\u00a0(])(?:из|от|до|для|данным)[\s\u00a0]+$/i, "genitive"],
];
