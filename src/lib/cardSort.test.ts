import { describe, expect, it } from 'vitest';
import { sortByPower } from './cardSort';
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

  it('keeps every physical card of a problem exactly once', () => {
    for (const problem of arrangeProblems) {
      const sorted = sortByPower(problem.cards, problem.level);
      expect(sorted.map((c) => c.id).sort()).toEqual(problem.cards.map((c) => c.id).sort());
    }
  });
});
