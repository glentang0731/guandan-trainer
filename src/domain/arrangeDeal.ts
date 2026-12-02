import { createDeck, isWildCard, STANDARD_RANKS } from './guandanRules';
import type { StandardRank } from './guandanRules';
import type { HandSolution } from './handSolver';
import { generatePlays } from './moveGenerator';
import type { Play } from './moveGenerator';
import { describePattern } from './quiz';
import type { QuizTier } from './quiz';
import { createRng, randomLevel, shuffle } from './random';
import { SUIT_SYMBOLS } from '@/types/guandan';
import type { Card } from '@/types/guandan';

export const ARRANGE_HAND_SIZE = 27;

/** 每档发几张逢人配：入门不发，进阶 1 张，挑战 2 张。 */
export const ARRANGE_WILDS: Record<QuizTier, number> = { 1: 0, 2: 1, 3: 2 };

/** 达标线：手数不超过最少手数 + 1（需求文档第 9 节）。 */
export const ARRANGE_PASS_MARGIN = 1;

export interface ArrangeDeal {
  seed: number;
  tier: QuizTier;
  level: StandardRank;
  cards: Card[];
}

function naturalBombRanks(cards: Card[], level: string): StandardRank[] {
  const counts = new Map<string, number>();
  for (const card of cards) {
    if (card.suit === null || isWildCard(card, level)) continue;
    counts.set(card.rank, (counts.get(card.rank) ?? 0) + 1);
  }
  return STANDARD_RANKS.filter((rank) => (counts.get(rank) ?? 0) >= 4);
}

/** 按种子随机发一手 27 张：逢人配张数由难度决定，其余从两副牌里随机抽；入门保证至少有一个炸弹可找。 */
export function dealArrangeHand(seed: number, tier: QuizTier): ArrangeDeal {
  const rng = createRng(Math.imul(seed, 0x2545f491) + tier);
  const level = randomLevel(rng);
  const deck = createDeck();
  const wilds = deck.filter((card) => isWildCard(card, level));
  const others = deck.filter((card) => !isWildCard(card, level));
  let cards: Card[] = [];
  for (let attempt = 0; attempt < 100; attempt += 1) {
    cards = [...shuffle(rng, others).slice(0, ARRANGE_HAND_SIZE - ARRANGE_WILDS[tier]), ...wilds.slice(0, ARRANGE_WILDS[tier])];
    if (tier > 1 || naturalBombRanks(cards, level).length > 0) break;
  }
  return { seed, tier, level, cards };
}

export interface ArrangeReview {
  userHands: number;
  minHands: number;
  passed: boolean;
  notes: string[];
}

function wildLabel(level: string): string {
  return `逢人配（红桃 ${level}）`;
}

/** 对比使用者的分法和求解器的分法，指出漏掉的炸弹、同花顺、逢人配用法和单牌。 */
export function reviewArrangement(hand: Card[], level: string, userPlays: Play[], solution: HandSolution): ArrangeReview {
  const notes: string[] = [];
  const bombRanks = (plays: Play[]) => new Set(plays.filter((play) => play.pattern.type === 'bomb').map((play) => play.pattern.mainRank));
  const userBombRanks = bombRanks(userPlays);
  const referenceBombRanks = bombRanks(solution.plays);
  for (const rank of naturalBombRanks(hand, level)) {
    if (!userBombRanks.has(rank) && referenceBombRanks.has(rank)) {
      notes.push(`手里有 ${hand.filter((card) => card.rank === rank && !isWildCard(card, level)).length} 张 ${rank}，本身就是炸弹，这次被拆开了。`);
    }
  }

  const hasFlush = (plays: Play[]) => plays.some((play) => play.pattern.type === 'straightFlush');
  if (!hasFlush(userPlays) && hasFlush(solution.plays)) {
    const natural = hand.filter((card) => !isWildCard(card, level));
    const flush = generatePlays(natural, level).find((play) => play.pattern.type === 'straightFlush');
    if (flush) {
      const suit = flush.cards[0].suit;
      notes.push(`手里有同花顺 ${suit ? SUIT_SYMBOLS[suit] : ''}${describePattern(flush.pattern).replace('同花顺 ', '')}，这次没组出来；同花顺算炸弹，比 5 张炸弹还大。`);
    }
  }

  const solutionAssignment = new Map(solution.plays.flatMap((play) => play.pattern.wildAssignments.map((item) => [item.cardId, item])));
  for (const play of userPlays) {
    for (const item of play.pattern.wildAssignments) {
      const reference = solutionAssignment.get(item.cardId);
      if (item.natural && reference && !reference.natural && userPlays.length > solution.hands) {
        notes.push(`${wildLabel(level)}这次当级牌本身用了；参考分法里它当 ${reference.asRank} 用，帮着凑成了 ${describeUsing(solution, item.cardId)}。`);
      }
    }
  }

  const singles = (plays: Play[]) => plays.filter((play) => play.pattern.type === 'single').length;
  const userSingles = singles(userPlays);
  const referenceSingles = singles(solution.plays);
  if (userSingles > referenceSingles + 1) {
    notes.push(`你留了 ${userSingles} 张单牌，参考分法只有 ${referenceSingles} 张。单牌多，后面不好走。`);
  }

  return {
    userHands: userPlays.length,
    minHands: solution.hands,
    passed: userPlays.length <= solution.hands + ARRANGE_PASS_MARGIN,
    notes,
  };
}

function describeUsing(solution: HandSolution, cardId: string): string {
  const play = solution.plays.find((item) => item.cards.some((card) => card.id === cardId));
  return play ? describePattern(play.pattern) : '';
}
