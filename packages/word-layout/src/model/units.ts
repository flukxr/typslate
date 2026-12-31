/** Units. Everything is counted in whole 1/4096 pt, as in Word for Windows (rule `units`). */
export const PART = 4096;
/** Rounding halves up (towards plus infinity). */
export const halfUp = (x: number): number => Math.floor(x + 0.5);
export const fromPt = (pt: number): number => halfUp(pt * PART);
export const toPt = (parts: number): number => parts / PART;
/** A length in twips (1/20 pt): 204.8 parts to a twip, the nearest whole part. */
export const fromTwips = (tw: number): number => halfUp((tw * PART) / 20);
/** EMU: 12700 to a point. */
export const fromEmu = (emu: number): number => halfUp((emu * PART) / 12700);
