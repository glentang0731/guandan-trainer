import { createDeck, STANDARD_RANKS } from './guandanRules';
import type { CardInstance, StandardRank } from './guandanRules';

export type Rng = () => number;

/** mulberry32：同一个种子永远得到同一串随机数，题目只需记录种子即可重现。 */
export function createRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomInt(rng: Rng, maxExclusive: number): number {
  return Math.floor(rng() * maxExclusive);
}

export function pickOne<T>(rng: Rng, items: readonly T[]): T {
  return items[randomInt(rng, items.length)];
}

export function shuffle<T>(rng: Rng, items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = randomInt(rng, i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function randomLevel(rng: Rng): StandardRank {
  return pickOne(rng, STANDARD_RANKS);
}

/** 从两副牌里随机抽 count 张实体牌（不重复）。 */
export function dealCards(rng: Rng, count: number): CardInstance[] {
  return shuffle(rng, createDeck()).slice(0, count);
}
