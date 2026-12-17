import { describe, expect, it } from 'vitest';
import type { Card, Suit } from '@/types/guandan';
import {
  canBeat,
  classifyHand,
  comparePatterns,
  createDeck,
  getPreferredPattern,
  isWildCard,
  type HandPattern,
  type PatternType,
} from './guandanRules';

function card(rank: string, suit: Suit | null, id: string): Card {
  return { id, rank, suit };
}

function sameRank(rank: string, count: number, prefix = rank): Card[] {
  const suits: Suit[] = ['hearts', 'spades', 'diamonds', 'clubs'];
  return Array.from({ length: count }, (_, index) => card(rank, suits[index % suits.length], `${prefix}-${index}`));
}

function best(cards: Card[], level: string, type?: PatternType): HandPattern {
  const result = classifyHand(cards, level);
  expect(result.valid, result.reason).toBe(true);
  const found = type ? result.patterns.find((pattern) => pattern.type === type) : getPreferredPattern(result.patterns, level);
  expect(found, `Expected pattern ${type ?? 'of any type'}`).toBeDefined();
  return found as HandPattern;
}

function pair(rank: string, level = '9'): HandPattern {
  return best([
    card(rank, 'hearts', `${rank}-h`),
    card(rank, 'spades', `${rank}-s`),
  ], level, 'pair');
}

describe('guandan-competition-2022-v2 card set', () => {
  it('creates 108 unique physical cards, including two of each joker and 2 wild level cards', () => {
    const deck = createDeck('5');
    expect(deck).toHaveLength(108);
    expect(new Set(deck.map((item) => item.id)).size).toBe(108);
    expect(deck.filter((item) => item.rank === 'JK')).toHaveLength(2);
    expect(deck.filter((item) => item.rank === 'jk')).toHaveLength(2);
    expect(deck.filter((item) => isWildCard(item, '5'))).toHaveLength(2);
    expect(deck.filter((item) => item.rank === '5' && item.suit !== 'hearts')).toHaveLength(6);
  });

  it('derives 逢人配 from heart suit and level, not the legacy isWild flag', () => {
    expect(isWildCard(card('5', 'hearts', 'wild'), '5')).toBe(true);
    expect(isWildCard(card('5', 'spades', 'plain'), '5')).toBe(false);
    const result = classifyHand([{ ...card('3', 'hearts', 'not-wild'), isWild: true }, card('4', 'spades', '4s')], '5');
    expect(result.valid).toBe(false);
  });

  it('rejects an empty play and duplicate physical IDs', () => {
    expect(classifyHand([], '5').reason).toBe('空手不能出牌');
    const duplicate = card('5', 'hearts', 'same-id');
    expect(classifyHand([duplicate, duplicate], '9').reason).toBe('同一张实体牌被重复选择');
  });

  it('rejects more than two copies of one physical face even when IDs differ', () => {
    expect(classifyHand([
      card('7', 'hearts', 'h1'), card('7', 'hearts', 'h2'), card('7', 'hearts', 'h3'),
      card('7', 'spades', 's1'),
    ], '9').reason).toContain('实体牌库存超过两副牌');
    expect(classifyHand([
      card('JK', null, 'j1'), card('JK', null, 'j2'), card('JK', null, 'j3'), card('JK', null, 'j4'),
    ], '9').reason).toContain('实体牌库存超过两副牌');
  });
});

describe('ordinary patterns and sequence boundaries', () => {
  it('recognizes single, pair, triple, full house, and five-card straight', () => {
    expect(best([card('A', 'clubs', 'a')], '9').type).toBe('single');
    expect(best([card('A', 'clubs', 'a2')], '9').rulesetId).toBe('guandan-competition-2022-v2');
    expect(pair('K').type).toBe('pair');
    expect(best(sameRank('6', 3), '9').type).toBe('triple');
    const fullHouse = [
      ...sameRank('Q', 3, 'q'),
      card('4', 'hearts', '4h'),
      card('4', 'spades', '4s'),
    ];
    expect(best(fullHouse, '9').type).toBe('tripleWithPair');
    const straight = ['2', '3', '4', '5', '6'].map((rank, index) => card(rank, ['hearts', 'spades', 'clubs', 'diamonds', 'spades'][index] as Suit, `s${index}`));
    expect(best(straight, '9').type).toBe('straight');
  });

  it('allows A2345, 23456, and 10JQKA but does not wrap around the ends', () => {
    const lowAce = ['A', '2', '3', '4', '5'].map((rank, index) => card(rank, 'clubs', `low-${index}`));
    const startsAtTwo = ['2', '3', '4', '5', '6'].map((rank, index) => card(rank, 'clubs', `two-${index}`));
    const highAce = ['10', 'J', 'Q', 'K', 'A'].map((rank, index) => card(rank, 'diamonds', `high-${index}`));
    const wrap = ['Q', 'K', 'A', '2', '3'].map((rank, index) => card(rank, 'clubs', `wrap-${index}`));
    expect(classifyHand(lowAce, '9').patterns.some((pattern) => pattern.type === 'straight' && pattern.sequenceHigh === '5')).toBe(true);
    expect(classifyHand(startsAtTwo, '9').patterns.some((pattern) => pattern.type === 'straight' && pattern.sequenceHigh === '6')).toBe(true);
    expect(classifyHand(highAce, '9').patterns.some((pattern) => pattern.type === 'straight' && pattern.sequenceHigh === 'A')).toBe(true);
    expect(classifyHand(wrap, '9').valid).toBe(false);
  });

  it('requires exactly three consecutive pairs and supports A-low/A-high without wrap', () => {
    const low = ['A', 'A', '2', '2', '3', '3'].map((rank, index) => card(rank, 'clubs', `low-pair-${index}`));
    const high = ['Q', 'Q', 'K', 'K', 'A', 'A'].map((rank, index) => card(rank, 'diamonds', `high-pair-${index}`));
    const wraps = ['K', 'K', 'A', 'A', '2', '2'].map((rank, index) => card(rank, 'clubs', `wrap-pair-${index}`));
    const fourPairs = ['3', '3', '4', '4', '5', '5', '6', '6'].map((rank, index) => card(rank, 'clubs', `four-pair-${index}`));
    expect(best(low, '9', 'consecutivePairs').sequenceHigh).toBe('3');
    expect(best(high, '9', 'consecutivePairs').sequenceHigh).toBe('A');
    expect(classifyHand(wraps, '9').valid).toBe(false);
    expect(classifyHand(fourPairs, '9').valid).toBe(false);
  });

  it('recognizes a two-triple steel plate at both natural boundaries', () => {
    const low = [...sameRank('A', 3, 'a'), ...sameRank('2', 3, '2')];
    const high = [...sameRank('K', 3, 'k'), ...sameRank('A', 3, 'a')];
    expect(best(low, '9', 'plate').sequenceHigh).toBe('2');
    expect(best(high, '9', 'plate').sequenceHigh).toBe('A');
  });

  it('recognizes a straight flush as a bomb-class pattern alongside an ordinary straight', () => {
    const flush = ['2', '3', '4', '5', '6'].map((rank, index) => card(rank, 'spades', `flush-${index}`));
    const result = classifyHand(flush, '9');
    expect(result.patterns.some((pattern) => pattern.type === 'straight')).toBe(true);
    expect(result.patterns.some((pattern) => pattern.type === 'straightFlush')).toBe(true);
    expect(getPreferredPattern(result.patterns, '5')?.type).toBe('straightFlush');
  });
});

describe('wildcards and jokers', () => {
  it('uses the level heart naturally or declares it as any non-joker rank including 2', () => {
    const wild = card('5', 'hearts', 'wild-5');
    const naturalPair = classifyHand([wild, card('5', 'spades', 'plain-5')], '5');
    expect(naturalPair.patterns.some((pattern) => pattern.type === 'pair' && pattern.mainRank === '5')).toBe(true);

    const pairOfTwos = classifyHand([wild, card('2', 'spades', 'plain-2')], '5');
    expect(pairOfTwos.patterns.some((pattern) => pattern.type === 'pair' && pattern.mainRank === '2' && pattern.wildAssignments[0]?.asRank === '2')).toBe(true);
  });

  it('allows a declared wild suit to complete a straight flush and preserves that declaration', () => {
    const cards = [
      card('5', 'hearts', 'wild'),
      card('6', 'spades', '6s'),
      card('7', 'spades', '7s'),
      card('8', 'spades', '8s'),
      card('9', 'spades', '9s'),
    ];
    const result = classifyHand(cards, '5');
    const flushes = result.patterns.filter((pattern) => pattern.type === 'straightFlush');
    expect(flushes.map((pattern) => pattern.sequenceHigh)).toEqual(['10', '9']);
    expect(flushes[0].wildAssignments[0]).toMatchObject({ asRank: '10', asSuit: 'spades', natural: false });
    expect(flushes[1].wildAssignments[0]).toMatchObject({ asRank: '5', asSuit: 'spades', natural: false });
  });

  it('prefers the stronger pattern of the same type when wildcards allow multiple readings', () => {
    // 顺子：红桃 5 + 6 7 8 9，默认优先 6–10（较大）而非自然当 5 的 5–9
    const straight = classifyHand([
      card('5', 'hearts', 'w'), card('6', 'spades', '6s'), card('7', 'clubs', '7c'),
      card('8', 'diamonds', '8d'), card('9', 'spades', '9s'),
    ], '5');
    expect(getPreferredPattern(straight.patterns, '5')?.sequenceHigh).toBe('10');

    // 三带二：红桃 2 + 8 8 9 9，默认优先三张 9 带一对 8
    const fullHouse = classifyHand([
      card('2', 'hearts', 'w'), card('8', 'spades', '8s'), card('8', 'clubs', '8c'),
      card('9', 'diamonds', '9d'), card('9', 'spades', '9s'),
    ], '2');
    expect(getPreferredPattern(fullHouse.patterns, '2')?.mainRank).toBe('9');

    // 三带二含级牌：打 5，红桃 5 + 5 5 9 9，5 是级牌比 9 大，默认优先三张 5 带一对 9
    const levelFullHouse = classifyHand([
      card('5', 'hearts', 'w'), card('5', 'spades', '5s'), card('5', 'clubs', '5c'),
      card('9', 'diamonds', '9d'), card('9', 'spades', '9s'),
    ], '5');
    expect(getPreferredPattern(levelFullHouse.patterns, '5')?.mainRank).toBe('5');
    expect(getPreferredPattern([...levelFullHouse.patterns].reverse(), '5')?.mainRank).toBe('5');
  });

  it('does not allow a wildcard to be played as a non-level single or substitute for a joker', () => {
    const wildSingle = classifyHand([card('5', 'hearts', 'wild')], '5');
    expect(wildSingle.patterns).toHaveLength(1);
    expect(wildSingle.patterns[0].mainRank).toBe('5');
    expect(classifyHand([card('5', 'hearts', 'wild'), card('JK', null, 'black')], '5').valid).toBe(false);
  });

  it('accepts only same-color joker pairs and all four physical jokers as the top bomb', () => {
    expect(classifyHand([card('JK', null, 'big-1'), card('JK', null, 'big-2')], '9').patterns[0]?.mainRank).toBe('JK');
    expect(classifyHand([card('JK', null, 'big'), card('jk', null, 'small')], '9').valid).toBe(false);
    const fourKings = [
      card('JK', null, 'big-1'), card('JK', null, 'big-2'),
      card('jk', null, 'small-1'), card('jk', null, 'small-2'),
    ];
    expect(best(fourKings, '9').type).toBe('fourJokers');
  });

  it('rejects impossible hands containing more than two wild cards', () => {
    const cards = [card('5', 'hearts', 'w1'), card('5', 'hearts', 'w2'), card('5', 'hearts', 'w3')];
    expect(classifyHand(cards, '5').reason).toContain('实体牌库存超过两副牌');
  });
});

describe('ruleset-v1 rank and bomb comparison', () => {
  it('orders joker, level rank, and natural ranks correctly for single and pair', () => {
    const levelSingle = best([card('7', 'spades', 'level')], '7');
    const aceSingle = best([card('A', 'spades', 'ace')], '7');
    const smallJoker = best([card('jk', null, 'small')], '7');
    const bigJoker = best([card('JK', null, 'big')], '7');
    const twoSingle = best([card('2', 'spades', 'two')], '7');
    const threeSingle = best([card('3', 'spades', 'three')], '7');
    expect(comparePatterns(levelSingle, aceSingle, '7')).toBe(1);
    expect(comparePatterns(bigJoker, smallJoker, '7')).toBe(1);
    expect(comparePatterns(smallJoker, levelSingle, '7')).toBe(1);
    expect(comparePatterns(twoSingle, threeSingle, '7')).toBe(-1);
    expect(comparePatterns(pair('A'), pair('K'), '9')).toBe(1);
    expect(comparePatterns(pair('7'), pair('A'), '7')).toBe(1);
  });

  it('compares pattern length and bomb tiers: 4 < 5 < straight flush < 6+ < four kings', () => {
    const bomb4 = best(sameRank('7', 4, 'b4'), '9', 'bomb');
    const bomb5 = best(sameRank('3', 5, 'b5'), '9', 'bomb');
    const bomb6 = best(sameRank('4', 6, 'b6'), '9', 'bomb');
    const bomb10 = best([
      ...sameRank('2', 8, 'b10'),
      card('9', 'hearts', 'wild-1'),
      card('9', 'hearts', 'wild-2'),
    ], '9', 'bomb');
    const flush = best(['2', '3', '4', '5', '6'].map((rank, index) => card(rank, 'hearts', `sf-${index}`)), '9', 'straightFlush');
    const kings = best([
      card('JK', null, 'k1'), card('JK', null, 'k2'),
      card('jk', null, 'k3'), card('jk', null, 'k4'),
    ], '9');
    expect(canBeat(bomb5, bomb4, '9')).toBe(true);
    expect(canBeat(flush, bomb5, '9')).toBe(true);
    expect(canBeat(bomb6, flush, '9')).toBe(true);
    expect(canBeat(bomb10, bomb6, '9')).toBe(true);
    expect(canBeat(kings, bomb10, '9')).toBe(true);
    expect(canBeat(bomb4, bomb5, '9')).toBe(false);
  });

  it('compares equal-size bombs by rank and six-plus bombs by size before rank', () => {
    const fourSeven = best(sameRank('7', 4, '4-seven'), '9', 'bomb');
    const fourEight = best(sameRank('8', 4, '4-eight'), '9', 'bomb');
    const sixAce = best(sameRank('A', 6, '6-ace'), '9', 'bomb');
    const sevenTwo = best([
      ...sameRank('2', 7, '7-two'),
    ], '9', 'bomb');
    expect(canBeat(fourEight, fourSeven, '9')).toBe(true);
    expect(canBeat(sevenTwo, sixAce, '9')).toBe(true);
  });

  it('compares a full house only by its triple rank, not by the attached pair', () => {
    const low = best([
      ...sameRank('6', 3, 'triple-6'),
      card('A', 'hearts', 'pair-a1'), card('A', 'spades', 'pair-a2'),
    ], '9', 'tripleWithPair');
    const high = best([
      ...sameRank('7', 3, 'triple-7'),
      card('2', 'hearts', 'pair-21'), card('2', 'spades', 'pair-22'),
    ], '9', 'tripleWithPair');
    expect(canBeat(high, low, '9')).toBe(true);
  });

  it('requires ordinary responses to match pattern type and size', () => {
    const single = best([card('A', 'spades', 'a')], '9');
    const pairOfFives = pair('5');
    const pairOfSixes = pair('6');
    expect(comparePatterns(pairOfSixes, pairOfFives, '9')).toBe(1);
    expect(comparePatterns(single, pairOfFives, '9')).toBeNull();
  });
});
