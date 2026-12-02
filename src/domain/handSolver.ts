import { classifyHand, getPreferredPattern, isWildCard, STANDARD_RANKS, SUITS } from './guandanRules';
import type { HandPattern, PatternType, StandardRank } from './guandanRules';
import { generatePlays } from './moveGenerator';
import type { Play } from './moveGenerator';
import type { Card, GameLevel, Suit, WildAssignment } from '@/types/guandan';

/**
 * 最少手数求解器。
 *
 * 手数只和点数有关：同花顺本身也是顺子，花色不会让手数更少。所以先把手牌压成
 * “每个点数几张 + 几张逢人配”，用记忆化搜索精确求出最少手数；大小王只能单出、
 * 出对或组成四大天王，不和别的牌组合，单独计算。手数相同时，再尽量多留炸弹
 * （含同花顺）、少留单张。
 */

const RANK_COUNT = STANDARD_RANKS.length;
const A = RANK_COUNT - 1;
const MAX_BOMB = 10;
const MAX_WILDS_PER_PLAY = 2;

type CountType = 'single' | 'pair' | 'triple' | 'bomb' | 'tripleWithPair' | 'straight' | 'consecutivePairs' | 'plate';

/** 点数层面的一手：slots 是每张牌对应的点数下标，wildSlots 是其中由逢人配补上的点数。 */
interface CountGroup {
  type: CountType;
  natural: number[];
  wildSlots: number[];
}

interface Score {
  hands: number;
  bombs: number;
  singles: number;
}

interface Node {
  score: Score;
  group: CountGroup | null;
}

const ZERO: Score = { hands: 0, bombs: 0, singles: 0 };

function better(a: Score, b: Score): boolean {
  if (a.hands !== b.hands) return a.hands < b.hands;
  if (a.bombs !== b.bombs) return a.bombs > b.bombs;
  return a.singles < b.singles;
}

function add(score: Score, group: CountGroup): Score {
  return {
    hands: score.hands + 1,
    bombs: score.bombs + (group.type === 'bomb' ? 1 : 0),
    singles: score.singles + (group.type === 'single' ? 1 : 0),
  };
}

function sequenceWindows(length: number): number[][] {
  const result: number[][] = [[A, ...Array.from({ length: length - 1 }, (_, index) => index)]];
  for (let start = 0; start + length <= RANK_COUNT; start += 1) {
    result.push(Array.from({ length }, (_, index) => start + index));
  }
  return result;
}

const SEQUENCES: { type: CountType; copies: number; windows: number[][] }[] = [
  { type: 'straight', copies: 1, windows: sequenceWindows(5) },
  { type: 'consecutivePairs', copies: 2, windows: sequenceWindows(3) },
  { type: 'plate', copies: 3, windows: sequenceWindows(2) },
];

/** 从 counts 里取 copies 张 rank：尽量用本来的牌，不够的用逢人配补（多用配不会更好）。 */
function take(counts: number[], rank: number, copies: number, group: CountGroup): void {
  const natural = Math.min(counts[rank], copies);
  for (let i = 0; i < natural; i += 1) group.natural.push(rank);
  for (let i = natural; i < copies; i += 1) group.wildSlots.push(rank);
  counts[rank] -= natural;
}

/** 包含最小点数 low 的全部候选手（只列“以 low 开头”的，避免同一种分法被重复搜索）。 */
function candidates(counts: number[], wilds: number, low: number): { group: CountGroup; counts: number[]; wilds: number }[] {
  const result: { group: CountGroup; counts: number[]; wilds: number }[] = [];
  const build = (type: CountType, parts: [number, number][]) => {
    const next = [...counts];
    const group: CountGroup = { type, natural: [], wildSlots: [] };
    for (const [rank, copies] of parts) take(next, rank, copies, group);
    if (!group.natural.includes(low)) return;
    const used = group.wildSlots.length;
    if (used > wilds || used > MAX_WILDS_PER_PLAY) return;
    result.push({ group, counts: next, wilds: wilds - used });
  };
  const have = counts[low];
  build('single', [[low, 1]]);
  build('pair', [[low, 2]]);
  build('triple', [[low, 3]]);
  for (let size = 4; size <= Math.min(MAX_BOMB, have + wilds); size += 1) build('bomb', [[low, size]]);
  for (let other = 0; other < RANK_COUNT; other += 1) {
    if (other === low) continue;
    if (counts[other] > 0 || wilds >= 2) build('tripleWithPair', [[low, 3], [other, 2]]);
    if (counts[other] > 0) build('tripleWithPair', [[other, 3], [low, 2]]);
  }
  for (const { type, copies, windows } of SEQUENCES) {
    for (const window of windows) {
      if (window.includes(low)) build(type, window.map((rank) => [rank, copies]));
    }
  }
  return result;
}

function solveCounts(counts: number[], wilds: number, memo: Map<string, Node>): Score {
  const low = counts.findIndex((count) => count > 0);
  if (low < 0) {
    if (wilds === 0) return ZERO;
    const group: CountGroup = { type: wilds === 1 ? 'single' : 'pair', natural: [], wildSlots: Array(wilds).fill(-1) };
    return add(ZERO, group);
  }
  const key = `${counts.join(',')}|${wilds}`;
  const cached = memo.get(key);
  if (cached) return cached.score;
  let best: Node | null = null;
  for (const option of candidates(counts, wilds, low)) {
    const score = add(solveCounts(option.counts, option.wilds, memo), option.group);
    if (!best || better(score, best.score)) best = { score, group: option.group };
  }
  memo.set(key, best!);
  return best!.score;
}

function replay(counts: number[], wilds: number, memo: Map<string, Node>): CountGroup[] {
  const groups: CountGroup[] = [];
  let current = [...counts];
  let remaining = wilds;
  for (;;) {
    const low = current.findIndex((count) => count > 0);
    if (low < 0) {
      if (remaining > 0) groups.push({ type: remaining === 1 ? 'single' : 'pair', natural: [], wildSlots: Array(remaining).fill(-1) });
      return groups;
    }
    solveCounts(current, remaining, memo);
    const group = memo.get(`${current.join(',')}|${remaining}`)!.group!;
    groups.push(group);
    const next = [...current];
    for (const rank of group.natural) next[rank] -= 1;
    current = next;
    remaining -= group.wildSlots.length;
  }
}

export interface HandSolution {
  /** 最少手数（精确值）。 */
  hands: number;
  /** 一种达到最少手数的分法；每手都已由规则引擎复核。 */
  plays: Play[];
}

interface Pools {
  byRank: Card[][];
  wilds: Card[];
}

function pullRank(pools: Pools, rank: number, suit?: Suit): Card {
  const list = pools.byRank[rank];
  const index = suit ? list.findIndex((card) => card.suit === suit) : 0;
  return list.splice(index, 1)[0];
}

function flushSuit(pools: Pools, group: CountGroup): Suit | null {
  for (const suit of SUITS) {
    const need = new Map<number, number>();
    for (const rank of group.natural) need.set(rank, (need.get(rank) ?? 0) + 1);
    if ([...need].every(([rank, count]) => pools.byRank[rank].filter((card) => card.suit === suit).length >= count)) return suit;
  }
  return null;
}

const COUNT_TO_PATTERN: Record<CountType, PatternType[]> = {
  single: ['single'],
  pair: ['pair'],
  triple: ['triple'],
  bomb: ['bomb'],
  tripleWithPair: ['tripleWithPair'],
  straight: ['straightFlush', 'straight'],
  consecutivePairs: ['consecutivePairs'],
  plate: ['plate'],
};

function realize(group: CountGroup, pools: Pools, level: string): Play {
  const suit = group.type === 'straight' ? flushSuit(pools, group) : null;
  const cards = group.natural.map((rank) => pullRank(pools, rank, suit ?? undefined));
  const declarations: WildAssignment[] = group.wildSlots.map((rank) => {
    const wild = pools.wilds.shift()!;
    cards.push(wild);
    const asRank = (rank < 0 ? level : STANDARD_RANKS[rank]) as GameLevel;
    const asSuit: Suit = suit ?? 'hearts';
    return { cardId: wild.id ?? '', asRank, asSuit, natural: asRank === level && asSuit === 'hearts' };
  });
  const result = classifyHand(cards, level, declarations);
  const pattern = COUNT_TO_PATTERN[group.type]
    .map((type) => result.patterns.find((item) => item.type === type))
    .find((item): item is HandPattern => !!item);
  if (!pattern) throw new Error(`求解器给出的一手未通过规则引擎：${group.type}`);
  return { cards, pattern };
}

function jokerPlays(hand: Card[], level: string): Play[] {
  const big = hand.filter((card) => card.rank === 'JK');
  const small = hand.filter((card) => card.rank === 'jk');
  const groups: Card[][] = big.length === 2 && small.length === 2
    ? [[...big, ...small]]
    : [big, small].flatMap((list) => (list.length === 2 ? [list] : list.map((card) => [card])));
  return groups.map((cards) => ({ cards, pattern: getPreferredPattern(classifyHand(cards, level).patterns)! }));
}

function solveWithoutJokers(cards: Card[], level: string): { score: Score; plays: Play[] } {
  const wilds = cards.filter((card) => isWildCard(card, level));
  const counts = Array(RANK_COUNT).fill(0);
  const byRank: Card[][] = Array.from({ length: RANK_COUNT }, () => []);
  for (const card of cards) {
    if (isWildCard(card, level)) continue;
    const rank = STANDARD_RANKS.indexOf(card.rank as StandardRank);
    counts[rank] += 1;
    byRank[rank].push(card);
  }
  const memo = new Map<string, Node>();
  const score = solveCounts(counts, wilds.length, memo);
  const groups = replay(counts, wilds.length, memo);
  const pools: Pools = { byRank, wilds: [...wilds] };
  const order = [...groups].sort((a, b) => Number(b.type === 'straight') - Number(a.type === 'straight'));
  return { score, plays: order.map((group) => realize(group, pools, level)) };
}

function bombCount(plays: Play[]): number {
  return plays.filter((play) => ['bomb', 'straightFlush', 'fourJokers'].includes(play.pattern.type)).length;
}

/** 求一手牌的最少手数，并给出一种分法（手数相同时尽量多留炸弹和同花顺）。 */
export function solveHand(hand: Card[], level: string): HandSolution {
  const jokers = jokerPlays(hand, level);
  const rest = hand.filter((card) => card.suit !== null);
  let best = solveWithoutJokers(rest, level);
  let bestBombs = bombCount(best.plays);
  const flushes = generatePlays(rest, level).filter((play) => play.pattern.type === 'straightFlush');
  for (const flush of flushes) {
    const used = new Set(flush.cards.map((card) => card.id));
    const remainder = solveWithoutJokers(rest.filter((card) => !used.has(card.id)), level);
    if (remainder.score.hands + 1 !== best.score.hands) continue;
    const plays = [flush, ...remainder.plays];
    if (bombCount(plays) > bestBombs) {
      best = { score: { ...remainder.score, hands: remainder.score.hands + 1 }, plays };
      bestBombs = bombCount(plays);
    }
  }
  const plays = [...jokers, ...best.plays];
  return { hands: plays.length, plays };
}

/** 一种分法是否合法：恰好用完全部实体牌，每手都是合法牌型。返回手数，不合法返回 null。 */
export function checkPartition(hand: Card[], groups: Card[][], level: string): number | null {
  const ids = hand.map((card) => card.id);
  const used = groups.flat().map((card) => card.id);
  if (used.length !== ids.length || new Set(used).size !== used.length || !used.every((id) => ids.includes(id))) return null;
  return groups.every((cards) => classifyHand(cards, level).valid) ? groups.length : null;
}
