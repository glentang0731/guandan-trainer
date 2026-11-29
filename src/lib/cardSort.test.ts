import { describe, expect, it } from 'vitest';
import { orderForPattern, sortByPower } from './cardSort';
import { classifyHand } from '@/domain/guandanRules';
import { arrangeProblems } from '@/data/arrangeQuestions';
import type { Card } from '@/types/guandan';

const card = (id: string, rank: string, suit: Card['suit']): Card => ({ id, rank, suit });

describe('sortByPower', () => {
  it('puts jokers first, then the wild card, other level cards, A down to 2', () => {
    const cards = [
      card('2s', '2', 'spades'),
      card('5c', '5', 'clubs'),
      card('as', 'A', 'spades'),
      card('jk', 'jk', null),
      card('5h', '5', 'hearts'),
      card('JK', 'JK', null),
      card('3d', '3', 'diamonds'),
    ];
    expect(sortByPower(cards, '5').map((c) => c.id)).toEqual(['JK', 'jk', '5h', '5c', 'as', '3d', '2s']);
  });

  it('orders a play the way it is read: triple before pair, sequences low to high with the wild in place', () => {
    const twp = [card('3h', '3', 'hearts'), card('3s', '3', 'spades'), card('2h', '2', 'hearts'), card('2s', '2', 'spades'), card('2c', '2', 'clubs')];
    const twpPattern = classifyHand(twp, 'Q').patterns[0];
    expect(orderForPattern(twp, twpPattern, 'Q').map((c) => c.rank)).toEqual(['2', '2', '2', '3', '3']);
    const straight = [card('7h', '7', 'hearts'), card('6s', '6', 'spades'), card('4s', '4', 'spades'), card('3d', '3', 'diamonds'), card('2c', '2', 'clubs')];
    const pattern = classifyHand(straight, '7').patterns.find((item) => item.type === 'straight' && item.sequenceHigh === '6')!;
    expect(orderForPattern(straight, pattern, '7').map((c) => c.id)).toEqual(['2c', '3d', '4s', '7h', '6s']);
  });

  it('keeps every physical card of a problem exactly once', () => {
    for (const problem of arrangeProblems) {
      const sorted = sortByPower(problem.cards, problem.level);
      expect(sorted.map((c) => c.id).sort()).toEqual(problem.cards.map((c) => c.id).sort());
    }
  });
});
