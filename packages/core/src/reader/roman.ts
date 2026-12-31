/** Roman numerals, in small letters. */

const ROMAN: readonly [number, string][] = [
  [1000, "m"],
  [900, "cm"],
  [500, "d"],
  [400, "cd"],
  [100, "c"],
  [90, "xc"],
  [50, "l"],
  [40, "xl"],
  [10, "x"],
  [9, "ix"],
  [5, "v"],
  [4, "iv"],
  [1, "i"],
];

export function roman(number: number): string {
  let out = "";
  for (const [value, digits] of ROMAN)
    for (; number >= value; number -= value) out += digits;
  return out;
}

/** The number a Roman numeral stands for, if it is one. */
export function romanValue(text: string): number | undefined {
  let rest = text;
  let number = 0;
  for (const [value, digits] of ROMAN)
    for (; rest.startsWith(digits); rest = rest.slice(digits.length))
      number += value;
  return number > 0 && roman(number) === text ? number : undefined;
}
