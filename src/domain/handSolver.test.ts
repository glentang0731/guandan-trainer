import { beforeEach, describe, expect, it } from 'vitest';
import { classifyHand, createDeck, isWildCard, STANDARD_RANKS } from './guandanRules';
import { checkPartition, solveHand } from './handSolver';
import { createRng, dealCards, randomInt, randomLevel, shuffle } from './random';
import { yieldToEventLoop } from './selfPlay.checks/runPart';
import type { Rng } from './random';
import type { Card } from '@/types/guandan';

/** 穷举：把手牌所有可能的分法都试一遍，求最少手数。 */
function bruteForceMinHands(hand: Card[], level: string): number {
  const n = hand.length;
  const full = (1 << n) - 1;
  const valid = new Uint8Array(1 << n);
  for (let mask = 1; mask <= full; mask += 1) {
    valid[mask] = classifyHand(hand.filter((_, index) => mask & (1 << index)), level).valid ? 1 : 0;
  }
  const best = new Uint8Array(1 << n).fill(255);
  best[0] = 0;
  for (let mask = 1; mask <= full; mask += 1) {
    const lowest = mask & -mask;
    for (let sub = mask; sub > 0; sub = (sub - 1) & mask) {
      if (!(sub & lowest) || !valid[sub]) continue;
      best[mask] = Math.min(best[mask], best[mask ^ sub] + 1);
    }
  }
  return best[full];
}

/** 牌集中在几个相邻点数上，再混入王和逢人配，容易出现连对、钢板、顺子、炸弹。 */
function clusteredHand(rng: Rng, size: number): { hand: Card[]; level: string } {
  const level = randomLevel(rng);
  const start = randomInt(rng, STANDARD_RANKS.length);
  const ranks = new Set(Array.from({ length: 2 + randomInt(rng, 4) }, (_, index) => STANDARD_RANKS[(start + index) % STANDARD_RANKS.length]));
  const deck = createDeck();
  const pool = deck.filter((card) => ranks.has(card.rank as never) || (rng() < 0.3 && (card.suit === null || isWildCard(card, level))));
  return { hand: shuffle(rng, pool).slice(0, size), level };
}

function expectSolution(hand: Card[], level: string) {
  const solution = solveHand(hand, level);
  expect(checkPartition(hand, solution.plays.map((play) => play.cards), level)).toBe(solution.hands);
  for (const play of solution.plays) {
    const declared = classifyHand(play.cards, level, play.pattern.wildAssignments);
    expect(declared.patterns.some((pattern) => pattern.type === play.pattern.type)).toBe(true);
  }
  return solution;
}

describe('最少手数求解器', () => {
  beforeEach(yieldToEventLoop);

  it('小手牌上与“穷举全部分法”的最少手数完全一致（400 手，含王和逢人配）', async () => {
    const rng = createRng(20261202);
    for (let i = 0; i < 400; i += 1) {
      if (i % 20 === 0) await yieldToEventLoop();
      const size = 8 + randomInt(rng, 4);
      const { hand, level } = i % 4 === 0
        ? { hand: dealCards(rng, size), level: randomLevel(rng) }
        : clusteredHand(rng, size);
      const solution = expectSolution(hand, level);
      expect(solution.hands, `第 ${i} 手`).toBe(bruteForceMinHands(hand, level));
    }
  }, 120_000);

  it('13 张、带两张逢人配的密集牌也与穷举一致（25 手）', async () => {
    const rng = createRng(99);
    for (let i = 0; i < 25; i += 1) {
      await yieldToEventLoop();
      const { hand: base, level } = clusteredHand(rng, 11);
      const wilds = createDeck().filter((card) => isWildCard(card, level));
      const hand = [...base.filter((card) => !isWildCard(card, level)).slice(0, 11), ...wilds];
      const solution = expectSolution(hand, level);
      expect(solution.hands, `第 ${i} 手`).toBe(bruteForceMinHands(hand, level));
    }
  }, 300_000);

  it('1000 手随机 27 张牌：分法用完全部实体牌、每手都过规则引擎；记录耗时', async () => {
    const rng = createRng(7);
    let slowest = 0;
    let total = 0;
    for (let i = 0; i < 1000; i += 1) {
      if (i % 50 === 0) await yieldToEventLoop();
      const level = randomLevel(rng);
      const hand = dealCards(rng, 27);
      const started = performance.now();
      const solution = solveHand(hand, level);
      const elapsed = performance.now() - started;
      slowest = Math.max(slowest, elapsed);
      total += elapsed;
      expect(checkPartition(hand, solution.plays.map((play) => play.cards), level)).toBe(solution.hands);
    }
    console.info(`27 张随机牌：平均 ${(total / 1000).toFixed(1)} ms，最慢 ${slowest.toFixed(1)} ms`);
    expect(slowest).toBeLessThan(250);
  }, 300_000);

  it('手数相同时优先保留炸弹和同花顺', () => {
    const deck = createDeck();
    const pick = (...faces: string[]) => faces.map((face) => {
      const [rank, suit] = face.split(':');
      return deck.find((card) => card.rank === rank && card.suit === suit && !used.has(card.id) && used.add(card.id))!;
    });
    const used = new Set<string>();
    const hand = pick('5:spades', '6:spades', '7:spades', '8:spades', '9:spades', '9:spades', '9:hearts', '9:clubs', '9:diamonds');
    const solution = solveHand(hand, '2');
    const types = solution.plays.map((play) => play.pattern.type).sort();
    expect(solution.hands).toBe(2);
    expect(types).toEqual(['bomb', 'straightFlush'].sort());
  });

  it('手数和炸弹数都相同时，单牌更少的分法优先（含同花顺的候选也比较单牌）', () => {
    const deck = createDeck();
    const used = new Set<string>();
    const pick = (rank: string, suit: Card['suit']) => {
      const card = deck.find((item) => item.rank === rank && item.suit === suit && !used.has(item.id))!;
      used.add(card.id);
      return card;
    };
    const hand = [
      pick('J', 'spades'), pick('Q', 'spades'), pick('10', 'spades'), pick('9', 'spades'), pick('K', 'spades'),
      pick('K', 'diamonds'), pick('K', 'clubs'), pick('6', 'hearts'), pick('7', 'diamonds'), pick('A', 'diamonds'),
      pick('3', 'hearts'),
    ];
    const solution = expectSolution(hand, '3');
    expect(solution.hands).toBe(bruteForceMinHands(hand, '3'));
    expect(solution.plays.filter((play) => ['bomb', 'straightFlush'].includes(play.pattern.type))).toHaveLength(1);
    expect(solution.plays.filter((play) => play.pattern.type === 'single')).toHaveLength(2);
  });

  it('罕见牌型：四大天王、10 张炸弹（8 张 + 两张配）、A-2-3-4-5、10-J-Q-K-A', () => {
    const deck = createDeck();
    const used = new Set<string>();
    const take = (rank: string, count: number, suit?: Card['suit']) => deck
      .filter((card) => card.rank === rank && (suit === undefined || card.suit === suit) && !used.has(card.id))
      .slice(0, count)
      .map((card) => { used.add(card.id); return card; });
    const level = '3';
    const hand = [
      ...take('JK', 2), ...take('jk', 2),
      ...take('9', 8), ...take('3', 2, 'hearts'),
      ...take('A', 1, 'spades'), ...take('2', 1, 'diamonds'), ...take('3', 1, 'clubs'), ...take('4', 1, 'diamonds'), ...take('5', 1, 'clubs'),
      ...take('10', 1, 'spades'), ...take('J', 1, 'diamonds'), ...take('Q', 1, 'clubs'), ...take('K', 1, 'diamonds'), ...take('A', 1, 'clubs'),
    ];
    const solution = expectSolution(hand, level);
    expect(solution.hands).toBe(4);
    const shapes = solution.plays.map((play) => `${play.pattern.type}:${play.pattern.cardCount}`).sort();
    expect(shapes).toEqual(['bomb:10', 'fourJokers:4', 'straight:5', 'straight:5']);
  });

  it('checkPartition 拒绝漏牌、重复用牌和不成牌型的分组', () => {
    const deck = createDeck();
    const hand = [deck.find((card) => card.rank === '5')!, deck.find((card) => card.rank === '7')!, deck.find((card) => card.rank === 'K')!];
    expect(checkPartition(hand, hand.map((card) => [card]), '2')).toBe(3);
    expect(checkPartition(hand, hand.slice(1).map((card) => [card]), '2')).toBeNull();
    expect(checkPartition(hand, [...hand.map((card) => [card]), [hand[0]]], '2')).toBeNull();
    expect(checkPartition(hand, [[hand[0], hand[1]], [hand[2]]], '2')).toBeNull();
  });
});
