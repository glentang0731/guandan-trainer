import { canBeat, classifyHand, comparePatterns, isWildCard, rankPower, RULESET_CONFIG, STANDARD_RANKS, SUITS } from './guandanRules';
import type { HandPattern, PatternType, StandardRank } from './guandanRules';
import type { Card, GameLevel, Suit, WildAssignment } from '@/types/guandan';

export interface Play {
  cards: Card[];
  pattern: HandPattern;
}

/** 牌力意义上相同的出法共用一个签名（不区分具体用了哪几张实体牌）。 */
export function playSignature(pattern: HandPattern): string {
  return `${pattern.type}|${pattern.cardCount}|${pattern.mainRank ?? ''}|${pattern.sequenceHigh ?? ''}`;
}

function windows(length: number): StandardRank[][] {
  const result: StandardRank[][] = [['A', ...STANDARD_RANKS.slice(0, length - 1)] as StandardRank[]];
  for (let start = 0; start <= STANDARD_RANKS.length - length; start += 1) {
    result.push(STANDARD_RANKS.slice(start, start + length) as StandardRank[]);
  }
  return result;
}

const FIVE = windows(5);
const THREE = windows(3);
const TWO = windows(2);

interface Need {
  asRank: StandardRank;
  asSuit: Suit;
}

/**
 * 列出一手牌的全部合法出法（每个签名一种，尽量少用逢人配）。
 * 传入 previous 时只保留能压过它的出法。每一种出法都经 classifyHand 复核。
 */
export function generatePlays(hand: Card[], level: string, previous?: HandPattern): Play[] {
  const wilds = hand.filter((card) => isWildCard(card, level));
  const bigJokers = hand.filter((card) => card.rank === 'JK');
  const smallJokers = hand.filter((card) => card.rank === 'jk');
  const byRank = new Map<string, Card[]>();
  const bySuitRank = new Map<string, Card[]>();
  for (const card of hand) {
    if (card.suit === null || isWildCard(card, level)) continue;
    byRank.set(card.rank, [...(byRank.get(card.rank) ?? []), card]);
    const key = `${card.suit}:${card.rank}`;
    bySuitRank.set(key, [...(bySuitRank.get(key) ?? []), card]);
  }
  const count = (rank: string) => byRank.get(rank)?.length ?? 0;
  const found = new Map<string, Play>();

  const emit = (type: PatternType, natural: Card[], needs: Need[]) => {
    if (needs.length > wilds.length) return;
    const usedWilds = wilds.slice(0, needs.length);
    const declarations: WildAssignment[] = usedWilds.map((card, index) => ({
      cardId: card.id ?? '',
      asRank: needs[index].asRank as GameLevel,
      asSuit: needs[index].asSuit,
      natural: needs[index].asRank === card.rank && needs[index].asSuit === card.suit,
    }));
    const cards = [...natural, ...usedWilds];
    const result = classifyHand(cards, level, declarations.length > 0 ? declarations : undefined);
    const pattern = result.patterns.find((item) => item.type === type);
    if (!pattern) return;
    if (previous && !canBeat(pattern, previous, level)) return;
    const signature = playSignature(pattern);
    const existing = found.get(signature);
    if (!existing || existing.pattern.wildAssignments.length > pattern.wildAssignments.length) {
      found.set(signature, { cards, pattern });
    }
  };

  const ofRank = (rank: StandardRank, k: number) => {
    const natural = (byRank.get(rank) ?? []).slice(0, k);
    const needs = Array.from({ length: k - natural.length }, () => ({ asRank: rank, asSuit: 'hearts' as Suit }));
    return { natural, needs };
  };

  const pairPriority = (rank: StandardRank): number => {
    const copies = count(rank);
    const isLevel = rank === level;
    if (copies === 2) return isLevel ? 2 : 0;
    if (copies === 3) return isLevel ? 3 : 1;
    if (copies >= RULESET_CONFIG.minBombSize) return isLevel ? 5 : 4;
    if (copies === 1) return isLevel ? 7 : 6;
    return isLevel ? 9 : 8;
  };
  const pairRanks = [...STANDARD_RANKS].sort((a, b) =>
    pairPriority(a) - pairPriority(b) || rankPower(a, level) - rankPower(b, level));

  for (const rank of STANDARD_RANKS) {
    if (count(rank) > 0) emit('single', [byRank.get(rank)![0]], []);
    else if (rank === level && wilds.length > 0) emit('single', [], [{ asRank: rank, asSuit: 'hearts' }]);
    for (const [k, type] of [[2, 'pair'], [3, 'triple']] as const) {
      const { natural, needs } = ofRank(rank, k);
      emit(type, natural, needs);
    }
    const maxBomb = Math.min(RULESET_CONFIG.maxBombSize, count(rank) + wilds.length);
    for (let k = RULESET_CONFIG.minBombSize; k <= maxBomb; k += 1) {
      const { natural, needs } = ofRank(rank, k);
      emit('bomb', natural, needs);
    }
    for (const pairRank of pairRanks) {
      if (pairRank === rank) continue;
      const triple = ofRank(rank, 3);
      const pair = ofRank(pairRank, 2);
      emit('tripleWithPair', [...triple.natural, ...pair.natural], [...triple.needs, ...pair.needs]);
    }
  }

  for (const jokers of [bigJokers, smallJokers]) {
    if (jokers.length >= 1) emit('single', [jokers[0]], []);
    if (jokers.length >= 2) emit('pair', jokers.slice(0, 2), []);
  }
  if (bigJokers.length >= 2 && smallJokers.length >= 2) {
    emit('fourJokers', [...bigJokers.slice(0, 2), ...smallJokers.slice(0, 2)], []);
  }

  const sequence = (type: PatternType, ranks: StandardRank[], k: number) => {
    const parts = ranks.map((rank) => ofRank(rank, k));
    emit(type, parts.flatMap((part) => part.natural), parts.flatMap((part) => part.needs));
  };
  for (const ranks of FIVE) {
    sequence('straight', ranks, 1);
    for (const suit of SUITS) {
      const natural: Card[] = [];
      const needs: Need[] = [];
      for (const rank of ranks) {
        const card = bySuitRank.get(`${suit}:${rank}`)?.[0];
        if (card) natural.push(card);
        else needs.push({ asRank: rank, asSuit: suit });
      }
      emit('straightFlush', natural, needs);
    }
  }
  for (const ranks of THREE) sequence('consecutivePairs', ranks, 2);
  for (const ranks of TWO) sequence('plate', ranks, 3);

  return [...found.values()].sort((a, b) => comparePlays(a.pattern, b.pattern, level));
}

const DISPLAY_ORDER: PatternType[] = [
  'single', 'pair', 'triple', 'tripleWithPair', 'straight', 'consecutivePairs', 'plate', 'bomb', 'straightFlush', 'fourJokers',
];

/** 展示用排序：能比较的按牌力从小到大；不同牌型按牌型顺序。 */
export function comparePlays(a: HandPattern, b: HandPattern, level: string): number {
  const compared = comparePatterns(a, b, level);
  if (compared !== null && compared !== 0) return compared;
  if (compared === 0) return 0;
  return DISPLAY_ORDER.indexOf(a.type) - DISPLAY_ORDER.indexOf(b.type) || a.cardCount - b.cardCount;
}
