import { describe, expect, it } from 'vitest';
import { canBeat, classifyHand, comparePatterns, getPreferredPattern, isWildCard } from './guandanRules';
import type { HandPattern } from './guandanRules';
import { checkFind, generateQuiz, NOT_A_PATTERN, quizSignature, typeLabel } from './quiz';
import type { ChoiceQuiz, FindQuiz, QuizKind } from './quiz';
import { SUIT_SYMBOLS } from '@/types/guandan';
import type { Card, Suit } from '@/types/guandan';

const COUNT = 1000;

function each<T>(kind: QuizKind, check: (quiz: T) => void) {
  const signatures = new Set<string>();
  for (let seed = 1; seed <= COUNT; seed += 1) {
    const quiz = generateQuiz(kind, seed);
    check(quiz as T);
    signatures.add(quizSignature(quiz));
  }
  return signatures;
}

function recheck(cards: Card[], pattern: HandPattern, level: string): HandPattern {
  const result = classifyHand(cards, level, pattern.wildAssignments);
  const same = result.patterns.find((item) => item.type === pattern.type && item.mainRank === pattern.mainRank
    && item.sequenceHigh === pattern.sequenceHigh && item.cardCount === pattern.cardCount);
  expect(same).toBeDefined();
  return same!;
}

function expectWellFormed(quiz: ChoiceQuiz) {
  expect(new Set(quiz.options).size).toBe(quiz.options.length);
  expect(quiz.correctIndex).toBeGreaterThanOrEqual(0);
  expect(quiz.correctIndex).toBeLessThan(quiz.options.length);
  expect(quiz.explanation.length).toBeGreaterThan(5);
}

describe('快速判断题（每种 1000 道，逐道由规则引擎复核）', () => {
  it('同一个种子总是出同一道题', () => {
    for (const kind of ['identify', 'compare', 'beat', 'find', 'wild'] as QuizKind[]) {
      for (const seed of [1, 42, 999]) {
        expect(JSON.stringify(generateQuiz(kind, seed))).toBe(JSON.stringify(generateQuiz(kind, seed)));
      }
    }
    const strip = (signature: string) => signature.slice(signature.indexOf('|'));
    for (let seed = 1; seed <= 50; seed += 1) {
      expect(strip(quizSignature(generateQuiz('compare', seed)))).not.toBe(strip(quizSignature(generateQuiz('beat', seed))));
    }
  });

  it('认牌型：正确选项就是引擎判出的最大牌型，其余选项都不成立', () => {
    let illegal = 0;
    const signatures = each<ChoiceQuiz>('identify', (quiz) => {
      expectWellFormed(quiz);
      const result = classifyHand(quiz.groups[0].cards, quiz.level);
      const valid = new Set(result.patterns.map((pattern) => typeLabel(pattern.type)));
      const preferred = getPreferredPattern(result.patterns);
      const expected = preferred ? typeLabel(preferred.type) : NOT_A_PATTERN;
      if (!preferred) illegal += 1;
      expect(quiz.options[quiz.correctIndex]).toBe(expected);
      quiz.options.forEach((option, index) => {
        if (index !== quiz.correctIndex) expect(valid.has(option) || option === expected).toBe(false);
      });
    });
    expect(illegal).toBeGreaterThan(COUNT * 0.2);
    expect(illegal).toBeLessThan(COUNT * 0.5);
    expect(signatures.size).toBeGreaterThan(COUNT * 0.95);
  }, 60_000);

  it('比大小：答案与 comparePatterns 一致，四种结论都出现', () => {
    const answers = new Set<number>();
    each<ChoiceQuiz>('compare', (quiz) => {
      expectWellFormed(quiz);
      const [left, right] = quiz.groups.map((group) => recheck(group.cards, group.pattern!, quiz.level));
      const result = comparePatterns(left, right, quiz.level);
      expect(quiz.correctIndex).toBe(result === 1 ? 0 : result === -1 ? 1 : result === 0 ? 2 : 3);
      answers.add(quiz.correctIndex);
    });
    expect([...answers].sort()).toEqual([0, 1, 2, 3]);
  }, 60_000);

  it('能不能压：答案与 canBeat 一致，两种结论都常见', () => {
    let yes = 0;
    each<ChoiceQuiz>('beat', (quiz) => {
      expectWellFormed(quiz);
      const [table, mine] = quiz.groups.map((group) => recheck(group.cards, group.pattern!, quiz.level));
      const beats = canBeat(mine, table, quiz.level);
      expect(quiz.correctIndex).toBe(beats ? 0 : 1);
      if (beats) yes += 1;
    });
    expect(yes).toBeGreaterThan(COUNT * 0.25);
    expect(yes).toBeLessThan(COUNT * 0.75);
  }, 60_000);

  it('找出能压的牌：每个参考答案都能压，判定函数接受它们，“要不起”只在确实压不住时算对', () => {
    let passes = 0;
    each<FindQuiz>('find', (quiz) => {
      const handIds = new Set(quiz.hand.map((card) => card.id));
      expect(quiz.table.cards.some((card) => handIds.has(card.id))).toBe(false);
      recheck(quiz.table.cards, quiz.table.pattern, quiz.level);
      for (const answer of quiz.answers) {
        expect(answer.cards.every((card) => handIds.has(card.id))).toBe(true);
        expect(canBeat(recheck(answer.cards, answer.pattern, quiz.level), quiz.table.pattern, quiz.level)).toBe(true);
        expect(checkFind(quiz, answer.cards.map((card) => card.id!)).correct).toBe(true);
      }
      expect(checkFind(quiz, []).correct).toBe(quiz.answers.length === 0);
      if (quiz.answers.length === 0) passes += 1;
    });
    expect(passes).toBeGreaterThan(COUNT * 0.1);
    expect(passes).toBeLessThan(COUNT * 0.4);
  }, 60_000);

  it('找出能压的牌：前 150 道与“穷举全部子集”核对“要不起”是否正确', () => {
    for (let seed = 1; seed <= 150; seed += 1) {
      const quiz = generateQuiz('find', seed) as FindQuiz;
      let anyBeats = false;
      for (let mask = 1; mask < 1 << quiz.hand.length && !anyBeats; mask += 1) {
        const subset = quiz.hand.filter((_, index) => mask & (1 << index));
        anyBeats = classifyHand(subset, quiz.level).patterns.some((pattern) => canBeat(pattern, quiz.table.pattern, quiz.level));
      }
      expect(quiz.answers.length > 0, `seed ${seed}`).toBe(anyBeats);
    }
  }, 60_000);

  it('逢人配怎么用：只有正确选项能组成题目要求的牌型', () => {
    each<ChoiceQuiz>('wild', (quiz) => {
      expectWellFormed(quiz);
      const cards = quiz.groups[0].cards;
      const wild = cards.filter((card) => isWildCard(card, quiz.level));
      expect(wild).toHaveLength(1);
      const target = Object.entries({
        三带二: 'tripleWithPair', 顺子: 'straight', 三连对: 'consecutivePairs', 钢板: 'plate', 同花顺: 'straightFlush', 炸弹: 'bomb',
      }).find(([label]) => quiz.prompt.includes(`组成${label}`))![1];
      quiz.options.forEach((option, index) => {
        const suitSymbol = Object.entries(SUIT_SYMBOLS).find(([, symbol]) => option.startsWith(symbol));
        const asSuit = (suitSymbol?.[0] ?? 'hearts') as Suit;
        const asRank = (suitSymbol ? option.slice(1) : option) as never;
        const works = classifyHand(cards, quiz.level, [{
          cardId: wild[0].id!, asRank, asSuit, natural: asRank === quiz.level && asSuit === 'hearts',
        }]).patterns.some((pattern) => pattern.type === target);
        expect(works, `${quiz.seed} ${option}`).toBe(index === quiz.correctIndex);
      });
    });
  }, 60_000);
});
