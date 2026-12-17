import { describe, expect, it } from 'vitest';
import { ARRANGE_HAND_SIZE, ARRANGE_WILDS, dealArrangeHand, reviewArrangement } from './arrangeDeal';
import { classifyHand, createDeck, getPreferredPattern, isWildCard } from './guandanRules';
import { solveHand } from './handSolver';
import type { Play } from './moveGenerator';
import { QUIZ_TIERS } from './quiz';
import type { Card } from '@/types/guandan';

const asPlay = (cards: Card[], level: string): Play => ({ cards, pattern: getPreferredPattern(classifyHand(cards, level).patterns, level)! });

describe('随机理牌发牌', () => {
  it('同种子同牌；27 张实体牌不重复；逢人配张数符合难度；入门至少有一个炸弹', () => {
    for (const tier of QUIZ_TIERS) {
      for (let seed = 1; seed <= 200; seed += 1) {
        const deal = dealArrangeHand(seed, tier);
        expect(deal).toEqual(dealArrangeHand(seed, tier));
        expect(deal.cards).toHaveLength(ARRANGE_HAND_SIZE);
        expect(new Set(deal.cards.map((card) => card.id)).size).toBe(ARRANGE_HAND_SIZE);
        expect(deal.cards.filter((card) => isWildCard(card, deal.level))).toHaveLength(ARRANGE_WILDS[tier]);
        if (tier === 1) {
          const counts = new Map<string, number>();
          deal.cards.filter((card) => card.suit !== null).forEach((card) => counts.set(card.rank, (counts.get(card.rank) ?? 0) + 1));
          expect([...counts.values()].some((count) => count >= 4)).toBe(true);
        }
      }
    }
  });
});

describe('理牌反馈', () => {
  const deck = createDeck();
  const used = new Set<string>();
  const pick = (rank: string, suit: Card['suit']) => {
    const card = deck.find((item) => item.rank === rank && item.suit === suit && !used.has(item.id))!;
    used.add(card.id);
    return card;
  };

  it('全拆成单张：不达标，并指出拆掉的炸弹、同花顺和过多的单牌', () => {
    const hand = [
      pick('5', 'spades'), pick('6', 'spades'), pick('7', 'spades'), pick('8', 'spades'), pick('9', 'spades'),
      pick('Q', 'hearts'), pick('Q', 'clubs'), pick('Q', 'diamonds'), pick('Q', 'spades'),
    ];
    const solution = solveHand(hand, '2');
    expect(solution.hands).toBe(2);
    const review = reviewArrangement(hand, '2', hand.map((card) => asPlay([card], '2')), solution);
    expect(review.passed).toBe(false);
    expect(review.userHands).toBe(9);
    expect(review.notes.some((note) => note.includes('4 张 Q'))).toBe(true);
    expect(review.notes.some((note) => note.includes('同花顺 ♠5–9'))).toBe(true);
    expect(review.notes.some((note) => note.includes('单牌'))).toBe(true);
  });

  it('按求解器的分法交上去：达标、没有提醒；多一手也算达标', () => {
    for (let seed = 1; seed <= 30; seed += 1) {
      const deal = dealArrangeHand(seed, 3);
      const solution = solveHand(deal.cards, deal.level);
      const review = reviewArrangement(deal.cards, deal.level, solution.plays, solution);
      expect(review.passed).toBe(true);
      expect(review.notes).toEqual([]);
    }
    const hand = [pick('3', 'spades'), pick('3', 'hearts'), pick('K', 'clubs')];
    const solution = solveHand(hand, '2');
    const split = reviewArrangement(hand, '2', hand.map((card) => asPlay([card], '2')), solution);
    expect(split.userHands).toBe(solution.hands + 1);
    expect(split.passed).toBe(true);
  });

  it('逢人配当本身用而参考分法用它补牌时，提醒更好的用法', () => {
    const level = '7';
    const wild = deck.find((card) => isWildCard(card, level) && !used.has(card.id))!;
    used.add(wild.id);
    const rest = [pick('8', 'clubs'), pick('9', 'diamonds'), pick('J', 'spades'), pick('Q', 'clubs')];
    const hand = [wild, ...rest];
    const solution = solveHand(hand, level);
    expect(solution.hands).toBe(1);
    const review = reviewArrangement(hand, level, hand.map((card) => asPlay([card], level)), solution);
    expect(review.notes.some((note) => note.includes('逢人配') && note.includes('顺子'))).toBe(true);
  });

  it('靠逢人配才能凑成的炸弹和同花顺，没组出来也会提醒', () => {
    const takeWild = (level: string) => {
      const wild = deck.find((card) => isWildCard(card, level) && !used.has(card.id))!;
      used.add(wild.id);
      return wild;
    };
    const bombHand = [pick('8', 'clubs'), pick('8', 'diamonds'), pick('8', 'spades'), takeWild('7')];
    const bombReview = reviewArrangement(bombHand, '7', bombHand.map((card) => asPlay([card], '7')), solveHand(bombHand, '7'));
    expect(bombReview.notes.some((note) => note.includes('3 张 8') && note.includes('加上逢人配就是 4 张炸弹'))).toBe(true);

    const flushHand = [pick('3', 'diamonds'), pick('4', 'diamonds'), pick('5', 'diamonds'), pick('6', 'diamonds'), takeWild('2')];
    const flushSolution = solveHand(flushHand, '2');
    expect(flushSolution.plays.map((play) => play.pattern.type)).toEqual(['straightFlush']);
    const flushReview = reviewArrangement(flushHand, '2', flushHand.map((card) => asPlay([card], '2')), flushSolution);
    expect(flushReview.notes.some((note) => note.includes('同花顺 ♦') && note.includes('用逢人配补一张'))).toBe(true);
  });
});
