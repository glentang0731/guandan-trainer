import { describe, expect, it } from 'vitest';
import { canBeat, classifyHand, STANDARD_RANKS } from './guandanRules';
import type { HandPattern } from './guandanRules';
import { generatePlays, playSignature } from './moveGenerator';
import { createRng, dealCards, pickOne, randomLevel } from './random';
import type { Card } from '@/types/guandan';

function bruteForceSignatures(hand: Card[], level: string, previous?: HandPattern): Set<string> {
  const signatures = new Set<string>();
  for (let mask = 1; mask < 1 << hand.length; mask += 1) {
    const subset = hand.filter((_, index) => mask & (1 << index));
    const result = classifyHand(subset, level);
    for (const pattern of result.patterns) {
      if (!previous || canBeat(pattern, previous, level)) signatures.add(playSignature(pattern));
    }
  }
  return signatures;
}

/** 让小手牌里更常出现逢人配、同点数和连张，覆盖难的情形。 */
function denseHand(seed: number, size: number): { hand: Card[]; level: string } {
  const rng = createRng(seed);
  const level = randomLevel(rng);
  const start = Math.floor(rng() * 9);
  const ranks = [...STANDARD_RANKS.slice(start, start + 5), level, 'JK', 'jk'];
  const pool = dealCards(rng, 108).filter((card) => ranks.includes(card.rank));
  const hand: Card[] = [];
  const wild = pool.find((card) => card.rank === level && card.suit === 'hearts');
  if (wild && rng() < 0.7) hand.push(wild);
  for (const card of pool) {
    if (hand.length >= size) break;
    if (!hand.includes(card)) hand.push(card);
  }
  return { hand, level };
}

describe('合法出牌生成器', () => {
  it('小手牌上与“穷举全部子集再判型”的结果完全一致', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 60; seed += 1) {
      const { hand, level } = denseHand(seed, 9);
      const expected = bruteForceSignatures(hand, level);
      const plays = generatePlays(hand, level);
      const actual = new Set(plays.map((play) => playSignature(play.pattern)));
      expect([...actual].sort(), `seed ${seed}`).toEqual([...expected].sort());
      for (const play of plays) {
        seen.add(play.pattern.type);
        if (play.pattern.wildAssignments.some((item) => !item.natural)) seen.add('wildSubstitution');
      }
    }
    for (const kind of ['wildSubstitution', 'bomb', 'straight', 'straightFlush', 'tripleWithPair', 'consecutivePairs', 'plate']) {
      expect(seen, kind).toContain(kind);
    }
  }, 30_000);

  it('给定桌面牌时，与穷举出的“能压过的出法”完全一致', () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const { hand, level } = denseHand(1000 + seed, 9);
      const rng = createRng(seed);
      const tableHand = dealCards(rng, 27);
      const previous = pickOne(rng, generatePlays(tableHand, level)).pattern;
      const expected = bruteForceSignatures(hand, level, previous);
      const actual = new Set(generatePlays(hand, level, previous).map((play) => playSignature(play.pattern)));
      expect([...actual].sort(), `seed ${seed}`).toEqual([...expected].sort());
    }
  }, 30_000);

  it('1000 手随机 27 张牌：每种出法都只用手里的实体牌，并通过规则引擎复核', () => {
    for (let seed = 1; seed <= 1000; seed += 1) {
      const rng = createRng(seed);
      const level = randomLevel(rng);
      const hand = dealCards(rng, 27);
      const ids = new Set(hand.map((card) => card.id));
      const plays = generatePlays(hand, level);
      expect(plays.length).toBeGreaterThan(0);
      for (const play of plays) {
        expect(new Set(play.cards.map((card) => card.id)).size).toBe(play.cards.length);
        expect(play.cards.every((card) => ids.has(card.id!))).toBe(true);
        const recheck = classifyHand(play.cards, level, play.pattern.wildAssignments);
        expect(recheck.patterns.some((pattern) => playSignature(pattern) === playSignature(play.pattern))).toBe(true);
      }
    }
  }, 60_000);

  it('三带二优先带闲置小对子，不优先拆级牌对子或炸弹', () => {
    // 打 2：手里有三张 8、对 2（级牌）、四张 3（炸弹）、对 5（闲小对子）
    const hand: Card[] = [
      { id: '8s', rank: '8', suit: 'spades' }, { id: '8d', rank: '8', suit: 'diamonds' }, { id: '8c', rank: '8', suit: 'clubs' },
      { id: '2s', rank: '2', suit: 'spades' }, { id: '2d', rank: '2', suit: 'diamonds' },
      { id: '3s', rank: '3', suit: 'spades' }, { id: '3d', rank: '3', suit: 'diamonds' }, { id: '3c', rank: '3', suit: 'clubs' }, { id: '3h', rank: '3', suit: 'hearts' },
      { id: '5s', rank: '5', suit: 'spades' }, { id: '5d', rank: '5', suit: 'diamonds' },
    ];
    const fullHouse = generatePlays(hand, '2').find((play) => play.pattern.type === 'tripleWithPair' && play.pattern.mainRank === '8');
    expect(fullHouse).toBeDefined();
    expect(fullHouse!.cards.filter((card) => card.rank !== '8').map((card) => card.rank)).toEqual(['5', '5']);

    // 没有普通闲对子、只有级牌对子和炸弹时，优先级牌对子而不是拆炸弹
    const noPlainPair = hand.filter((card) => card.rank !== '5');
    const fullHouse2 = generatePlays(noPlainPair, '2').find((play) => play.pattern.type === 'tripleWithPair' && play.pattern.mainRank === '8');
    expect(fullHouse2!.cards.filter((card) => card.rank !== '8').map((card) => card.rank)).toEqual(['2', '2']);
  });
});
