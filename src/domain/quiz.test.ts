import { beforeEach, describe, expect, it } from 'vitest';
import { canBeat, classifyHand, comparePatterns, getPreferredPattern, isWildCard } from './guandanRules';
import type { HandPattern } from './guandanRules';
import { solveHand } from './handSolver';
import { checkFind, evaluateBeatHands, evaluateCompareHands, FIND_HAND_SIZE, generateQuiz, NOT_A_PATTERN, QUIZ_TIERS, quizSignature, trickiness, typeLabel } from './quiz';
import type { ChoiceQuiz, FindQuiz, QuizKind, QuizTier } from './quiz';
import { yieldToEventLoop } from './selfPlay.checks/runPart';
import { SUIT_SYMBOLS } from '@/types/guandan';
import type { Card, Suit } from '@/types/guandan';

const COUNT = 1000;

beforeEach(yieldToEventLoop);

function each<T>(kind: QuizKind, tier: QuizTier, check: (quiz: T) => void, count = COUNT) {
  const signatures = new Set<string>();
  for (let seed = 1; seed <= count; seed += 1) {
    const quiz = generateQuiz(kind, seed, tier);
    expect(quiz.tier).toBe(tier);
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

const WILD_TARGETS: Record<string, string> = {
  三带二: 'tripleWithPair', 顺子: 'straight', 三连对: 'consecutivePairs', 钢板: 'plate', 同花顺: 'straightFlush', 炸弹: 'bomb',
};

/** 穷举子集太慢，张数多的难度只抽查前几道。 */
const EXHAUSTIVE_FIND: Record<QuizTier, number> = { 1: 150, 2: 30, 3: 8 };

describe('快速判断题：同种子同题', () => {
  it('同一个种子、同一难度总是出同一道题；不同题型、不同难度互不相同', () => {
    for (const tier of QUIZ_TIERS) {
      for (const kind of ['identify', 'compare', 'beat', 'find', 'wild'] as QuizKind[]) {
        for (const seed of [1, 42, 999]) {
          expect(JSON.stringify(generateQuiz(kind, seed, tier))).toBe(JSON.stringify(generateQuiz(kind, seed, tier)));
        }
      }
    }
    const strip = (signature: string) => signature.slice(signature.indexOf('|'));
    for (let seed = 1; seed <= 50; seed += 1) {
      expect(strip(quizSignature(generateQuiz('compare', seed)))).not.toBe(strip(quizSignature(generateQuiz('beat', seed))));
      expect(quizSignature(generateQuiz('identify', seed, 1))).not.toBe(quizSignature(generateQuiz('identify', seed, 3)));
    }
    expect(generateQuiz('wild', 7)).toEqual(generateQuiz('wild', 7, 1));
  });
});

describe.each(QUIZ_TIERS)('快速判断题（难度 %i，每种 1000 道，逐道由规则引擎复核）', (tier) => {
  it('认牌型：正确选项就是引擎判出的最大牌型，其余选项都不成立', () => {
    let illegal = 0;
    const signatures = each<ChoiceQuiz>('identify', tier, (quiz) => {
      expectWellFormed(quiz);
      const result = classifyHand(quiz.groups[0].cards, quiz.level);
      const valid = new Set(result.patterns.map((pattern) => typeLabel(pattern.type)));
      const preferred = getPreferredPattern(result.patterns, quiz.level);
      const expected = preferred ? typeLabel(preferred.type) : NOT_A_PATTERN;
      if (!preferred) illegal += 1;
      expect(quiz.options[quiz.correctIndex]).toBe(expected);
      quiz.options.forEach((option, index) => {
        if (index !== quiz.correctIndex) expect(valid.has(option) || option === expected).toBe(false);
      });
    });
    expect(illegal).toBeGreaterThan(COUNT * 0.2);
    expect(illegal).toBeLessThan(COUNT * 0.6);
    expect(signatures.size).toBeGreaterThan(COUNT * 0.95);
  }, 60_000);

  it('比大小：从原始实体牌用独立逐对支配过滤枚举合法读法，结果唯一且与答案一致，两手实体牌不重复，四种结论都出现', () => {
    const undominated = (cards: Card[], level: string) => {
      const patterns = classifyHand(cards, level).patterns;
      return patterns.filter((candidate) => !patterns.some((other) => canBeat(other, candidate, level)));
    };
    const answers = new Set<number>();
    each<ChoiceQuiz>('compare', tier, (quiz) => {
      expectWellFormed(quiz);
      const ids = quiz.groups.flatMap((group) => group.cards.map((card) => card.id));
      expect(new Set(ids).size, '两手实体牌不重复').toBe(ids.length);
      const leftMax = undominated(quiz.groups[0].cards, quiz.level);
      const rightMax = undominated(quiz.groups[1].cards, quiz.level);
      const outcomes = new Set(leftMax.flatMap((l) => rightMax.map((r) => comparePatterns(l, r, quiz.level))));
      expect(outcomes.size, `t${tier} s${quiz.seed} 存在多种不可互比读法导致多解`).toBe(1);
      const [result] = [...outcomes];
      expect(quiz.correctIndex, `seed ${quiz.seed}`).toBe(result === 1 ? 0 : result === -1 ? 1 : result === 0 ? 2 : 3);
      answers.add(quiz.correctIndex);
    });
    expect([...answers].sort()).toEqual([0, 1, 2, 3]);
  }, 60_000);

  it('能不能压：从原始实体牌遍历全部合法读法独立复算，两手实体牌不重复，两种结论都常见', () => {
    let yes = 0;
    each<ChoiceQuiz>('beat', tier, (quiz) => {
      expectWellFormed(quiz);
      const ids = quiz.groups.flatMap((group) => group.cards.map((card) => card.id));
      expect(new Set(ids).size, '两手实体牌不重复').toBe(ids.length);
      const table = getPreferredPattern(classifyHand(quiz.groups[0].cards, quiz.level).patterns, quiz.level)!;
      const myPatterns = classifyHand(quiz.groups[1].cards, quiz.level).patterns;
      const beats = myPatterns.some((pattern) => canBeat(pattern, table, quiz.level));
      expect(quiz.correctIndex, `seed ${quiz.seed}`).toBe(beats ? 0 : 1);
      if (beats) yes += 1;
    });
    expect(yes).toBeGreaterThan(COUNT * 0.25);
    expect(yes).toBeLessThan(COUNT * 0.75);
  }, 60_000);

  it('找出能压的牌：每个参考答案都能压，判定函数接受它们，“要不起”只在确实压不住时算对', () => {
    let passes = 0;
    each<FindQuiz>('find', tier, (quiz) => {
      expect(quiz.hand).toHaveLength(FIND_HAND_SIZE[tier]);
      const handIds = new Set(quiz.hand.map((card) => card.id));
      expect(handIds.size).toBe(quiz.hand.length);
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
    expect(passes).toBeGreaterThan(COUNT * 0.08);
    expect(passes).toBeLessThan(COUNT * 0.45);
  }, 60_000);

  it('找出能压的牌：与“穷举全部子集”核对“要不起”是否正确', () => {
    for (let seed = 1; seed <= EXHAUSTIVE_FIND[tier]; seed += 1) {
      const quiz = generateQuiz('find', seed, tier) as FindQuiz;
      let anyBeats = false;
      for (let mask = 1; mask < 1 << quiz.hand.length && !anyBeats; mask += 1) {
        const subset = quiz.hand.filter((_, index) => mask & (1 << index));
        anyBeats = classifyHand(subset, quiz.level).patterns.some((pattern) => canBeat(pattern, quiz.table.pattern, quiz.level));
      }
      expect(quiz.answers.length > 0, `seed ${seed}`).toBe(anyBeats);
    }
  }, 120_000);

  it('逢人配怎么用：单手补缺只有正确选项成立；8–12 张取舍题由求解器复算且答案严格更好', () => {
    let tradeoffCount = 0;
    const bombTypes = new Set(['bomb', 'straightFlush', 'fourJokers']);
    each<ChoiceQuiz>('wild', tier, (quiz) => {
      expectWellFormed(quiz);
      const cards = quiz.groups[0].cards;
      const wild = cards.filter((card) => isWildCard(card, quiz.level));
      expect(wild).toHaveLength(1);
      if (quiz.wildTradeoff) {
        tradeoffCount += 1;
        expect(cards.length).toBeGreaterThanOrEqual(8);
        expect(cards.length).toBeLessThanOrEqual(12);
        expect(new Set(cards.map((card) => card.id)).size).toBe(cards.length);
        expect(quiz.prompt + quiz.explanation).not.toContain('最优');
        const sol = solveHand(cards, quiz.level);
        const bestBombs = sol.plays.filter((play) => bombTypes.has(play.pattern.type)).length;
        expect(quiz.wildTradeoff.bestHands).toBe(sol.hands);
        expect(quiz.wildTradeoff.bestBombs).toBe(bestBombs);
        quiz.wildTradeoff.optionPlays.forEach((optPlay, index) => {
          const used = new Set(optPlay.cards.map((card) => card.id));
          const rest = cards.filter((card) => !used.has(card.id));
          const restSol = rest.length === 0 ? { hands: 0, plays: [] } : solveHand(rest, quiz.level);
          const hands = 1 + restSol.hands;
          const bombs = (bombTypes.has(optPlay.pattern.type) ? 1 : 0)
            + restSol.plays.filter((play) => bombTypes.has(play.pattern.type)).length;
          if (index === quiz.correctIndex) {
            expect(hands).toBe(sol.hands);
            expect(bombs).toBe(bestBombs);
          } else {
            expect(hands > sol.hands || (hands === sol.hands && bombs < bestBombs)).toBe(true);
          }
        });
        return;
      }
      const target = Object.entries(WILD_TARGETS).find(([label]) => quiz.prompt.includes(`组成${label}`))![1];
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
    if (tier === 1) expect(tradeoffCount).toBe(0);
    else expect(tradeoffCount).toBeGreaterThan(COUNT * 0.25);
  }, 60_000);
});

describe('难度越高，题目越不容易一眼看出', () => {
  const SAMPLE = 300;
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

  it('认牌型：进阶至少 4 张，挑战至少 5 张，挑战里易错牌更多', () => {
    const score: Record<QuizTier, number[]> = { 1: [], 2: [], 3: [] };
    for (const tier of QUIZ_TIERS) {
      each<ChoiceQuiz>('identify', tier, (quiz) => {
        const cards = quiz.groups[0].cards;
        if (tier === 2) expect(cards.length).toBeGreaterThanOrEqual(4);
        if (tier === 3) expect(cards.length).toBeGreaterThanOrEqual(5);
        const preferred = getPreferredPattern(classifyHand(cards, quiz.level).patterns, quiz.level);
        if (preferred) score[tier].push(trickiness(preferred, quiz.level));
      }, SAMPLE);
    }
    expect(mean(score[2])).toBeGreaterThan(mean(score[1]));
    expect(mean(score[3])).toBeGreaterThan(mean(score[2]));
  }, 60_000);

  it('比大小、能不能压：进阶起不出单张；牌型不同时张数一样', () => {
    for (const kind of ['compare', 'beat'] as QuizKind[]) {
      for (const tier of [2, 3] as QuizTier[]) {
        each<ChoiceQuiz>(kind, tier, (quiz) => {
          const [a, b] = quiz.groups.map((group) => group.pattern!);
          expect(a.type === 'single' && b.type === 'single').toBe(false);
          const bombA = ['bomb', 'straightFlush', 'fourJokers'].includes(a.type);
          const bombB = ['bomb', 'straightFlush', 'fourJokers'].includes(b.type);
          if (!bombA && !bombB && a.type !== b.type) expect(a.cardCount).toBe(b.cardCount);
        }, SAMPLE);
      }
    }
  }, 60_000);

  it('逢人配怎么用：挑战的单手补缺题只考连对、钢板、同花顺，并混入 10–12 张小手牌取舍题', () => {
    let single = 0;
    let tradeoff = 0;
    each<ChoiceQuiz>('wild', 3, (quiz) => {
      if (quiz.wildTradeoff) {
        tradeoff += 1;
        expect(quiz.groups[0].cards.length).toBeGreaterThanOrEqual(10);
        expect(quiz.groups[0].cards.length).toBeLessThanOrEqual(12);
      } else {
        single += 1;
        expect(['三连对', '钢板', '同花顺'].some((label) => quiz.prompt.includes(`组成${label}`))).toBe(true);
      }
    }, SAMPLE);
    expect(single).toBeGreaterThan(SAMPLE * 0.3);
    expect(tradeoff).toBeGreaterThan(SAMPLE * 0.3);
  }, 60_000);

  it('比大小与能不能压：固定反例 B3-1/B3-2/B3-3 及多重读法边界回归', () => {
    const c = (rank: Card['rank'], suit: Suit, id: string): Card => ({ id, rank, suit });

    // B3-1：同花顺 4–8 压普通顺子 10–A（固定牌面 + 原种子）
    const b31Table = [c('10', 'clubs', 't1'), c('J', 'hearts', 't2'), c('Q', 'hearts', 't3'), c('K', 'diamonds', 't4'), c('A', 'diamonds', 't5')];
    const b31Mine = [c('4', 'spades', 'm1'), c('5', 'spades', 'm2'), c('6', 'spades', 'm3'), c('7', 'spades', 'm4'), c('8', 'spades', 'm5')];
    const b31Eval = evaluateBeatHands(b31Table, b31Mine, '3');
    expect(b31Eval.beats).toBe(true);
    expect(b31Eval.mine.type).toBe('straightFlush');
    const b31Quiz = generateQuiz('beat', 300, 2) as ChoiceQuiz;
    expect(b31Quiz.options[b31Quiz.correctIndex]).toBe('能压');

    // B3-2：同花顺 A–5 大于普通顺子 8–Q（固定牌面 + 原种子）
    const b32Left = [c('8', 'diamonds', 'l1'), c('9', 'spades', 'l2'), c('10', 'spades', 'l3'), c('J', 'hearts', 'l4'), c('Q', 'clubs', 'l5')];
    const b32Right = [c('A', 'spades', 'r1'), c('2', 'spades', 'r2'), c('3', 'spades', 'r3'), c('4', 'spades', 'r4'), c('5', 'spades', 'r5')];
    const b32Eval = evaluateCompareHands(b32Left, b32Right, '8');
    expect(b32Eval.correctIndex).toBe(1);
    expect(b32Eval.right.type).toBe('straightFlush');
    expect(b32Eval.ambiguous).toBe(true);
    const b32Quiz = generateQuiz('compare', 80, 2) as ChoiceQuiz;
    expect(b32Quiz.options[b32Quiz.correctIndex]).toBe('下面大');

    // B3-3：打 K，红桃 K 配成三张 10 带一对 7，压住三张 8 带一对 9（固定牌面 + 原种子）
    const b33Table = [c('8', 'spades', 't1'), c('8', 'hearts', 't2'), c('8', 'clubs', 't3'), c('9', 'spades', 't4'), c('9', 'diamonds', 't5')];
    const b33Mine = [c('7', 'spades', 'm1'), c('7', 'clubs', 'm2'), c('10', 'hearts', 'm3'), c('10', 'spades', 'm4'), c('K', 'hearts', 'm5')];
    const b33Eval = evaluateBeatHands(b33Table, b33Mine, 'K');
    expect(b33Eval.beats).toBe(true);
    expect(b33Eval.mine.type).toBe('tripleWithPair');
    expect(b33Eval.mine.mainRank).toBe('10');
    const b33Quiz = generateQuiz('beat', 38, 3) as ChoiceQuiz;
    expect(b33Quiz.options[b33Quiz.correctIndex]).toBe('能压');
    expect(b33Quiz.explanation).toContain('逢人配当作 ♥10');

    // B4 固定反例：打 8，上面既可成三连对 7–9 又可成钢板 7–8，下面为钢板 10–J，存在多解，必须判为不唯一并被比大小过滤
    const b4Left = [c('7', 'hearts', 'l1'), c('7', 'clubs', 'l2'), c('8', 'diamonds', 'l3'), c('8', 'clubs', 'l4'), c('8', 'hearts', 'l5'), c('8', 'hearts', 'l6')];
    const b4Right = [c('10', 'spades', 'r1'), c('10', 'hearts', 'r2'), c('10', 'clubs', 'r3'), c('J', 'diamonds', 'r4'), c('J', 'hearts', 'r5'), c('J', 'spades', 'r6')];
    expect(evaluateCompareHands(b4Left, b4Right, '8').uniqueOutcome).toBe(false);

    // B4 全部 17 个原多解种子回归：现在每道题答案唯一且与所有非支配读法一致
    const b4Seeds: [QuizTier, number][] = [
      [1, 913],
      [2, 331], [2, 536], [2, 814], [2, 904],
      [3, 79], [3, 109], [3, 224], [3, 277], [3, 397], [3, 674], [3, 745], [3, 836], [3, 838], [3, 841], [3, 878], [3, 979],
    ];
    for (const [t, s] of b4Seeds) {
      const q = generateQuiz('compare', s, t) as ChoiceQuiz;
      const evalRes = evaluateCompareHands(q.groups[0].cards, q.groups[1].cards, q.level);
      expect(evalRes.uniqueOutcome, `t${t} s${s}`).toBe(true);
      expect(q.correctIndex, `t${t} s${s}`).toBe(evalRes.correctIndex);
    }
  });

  it('逢人配小手牌取舍题：独立 bitmask 记忆化暴力枚举完整复算（8–12 张全覆盖，不调用 solveHand）', async () => {
    const bombTypes = new Set(['bomb', 'straightFlush', 'fourJokers']);
    const solveExact = (cards: Card[], level: string): { hands: number; bombs: number } => {
      const n = cards.length;
      const totalMasks = 1 << n;
      // 预先用冻结规则引擎判断每个非空子集的合法性及是否为炸弹类
      const legalBomb = new Int8Array(totalMasks); // 0 = 非法, 1 = 普通合法, 2 = 炸弹类合法
      const byLowest: number[][] = Array.from({ length: n }, () => []);
      for (let mask = 1; mask < totalMasks; mask += 1) {
        const subset: Card[] = [];
        for (let i = 0; i < n; i += 1) if (mask & (1 << i)) subset.push(cards[i]);
        const res = classifyHand(subset, level);
        if (!res.valid) continue;
        legalBomb[mask] = res.patterns.some((pattern) => bombTypes.has(pattern.type)) ? 2 : 1;
        const lowBit = mask & -mask;
        const lowIdx = Math.clz32(lowBit) ^ 31;
        byLowest[lowIdx].push(mask);
      }
      const memoHands = new Int8Array(totalMasks).fill(-1);
      const memoBombs = new Int8Array(totalMasks);
      memoHands[0] = 0;
      memoBombs[0] = 0;
      const dfs = (mask: number): { hands: number; bombs: number } => {
        if (memoHands[mask] >= 0) return { hands: memoHands[mask], bombs: memoBombs[mask] };
        const lowBit = mask & -mask;
        const lowIdx = Math.clz32(lowBit) ^ 31;
        let bestH = 127;
        let bestB = -1;
        for (const sub of byLowest[lowIdx]) {
          if ((sub & mask) !== sub) continue;
          const rest = dfs(mask ^ sub);
          const h = rest.hands + 1;
          const b = rest.bombs + (legalBomb[sub] === 2 ? 1 : 0);
          if (h < bestH || (h === bestH && b > bestB)) {
            bestH = h;
            bestB = b;
          }
        }
        memoHands[mask] = bestH;
        memoBombs[mask] = bestB;
        return { hands: bestH, bombs: bestB };
      };
      return dfs(totalMasks - 1);
    };

    const bySize = new Map<number, number>();
    let verified = 0;
    for (const tier of [2, 3] as const) {
      for (let seed = 1; seed <= 200; seed += 1) {
        const quiz = generateQuiz('wild', seed, tier) as ChoiceQuiz;
        if (!quiz.wildTradeoff) continue;
        await yieldToEventLoop();
        const cards = quiz.groups[0].cards;
        verified += 1;
        bySize.set(cards.length, (bySize.get(cards.length) ?? 0) + 1);
        const exactWhole = solveExact(cards, quiz.level);
        expect(quiz.wildTradeoff.bestHands, `t${tier} s${seed} bestHands`).toBe(exactWhole.hands);
        expect(quiz.wildTradeoff.bestBombs, `t${tier} s${seed} bestBombs`).toBe(exactWhole.bombs);
        quiz.wildTradeoff.optionPlays.forEach((optPlay, index) => {
          const check = classifyHand(optPlay.cards, quiz.level, optPlay.pattern.wildAssignments.length > 0 ? optPlay.pattern.wildAssignments : undefined);
          expect(check.patterns.some((pattern) => pattern.type === optPlay.pattern.type), `t${tier} s${seed} opt ${index}`).toBe(true);
          const used = new Set(optPlay.cards.map((card) => card.id));
          const rest = cards.filter((card) => !used.has(card.id));
          const restExact = solveExact(rest, quiz.level);
          const hands = restExact.hands + 1;
          const bombs = restExact.bombs + (bombTypes.has(optPlay.pattern.type) ? 1 : 0);
          if (index === quiz.correctIndex) {
            expect(hands).toBe(exactWhole.hands);
            expect(bombs).toBe(exactWhole.bombs);
          } else {
            expect(hands > exactWhole.hands || (hands === exactWhole.hands && bombs < exactWhole.bombs)).toBe(true);
          }
        });
      }
    }
    expect(verified).toBeGreaterThanOrEqual(150);
    for (const size of [8, 9, 10, 11, 12]) {
      expect(bySize.get(size) ?? 0, `手牌数 ${size}`).toBeGreaterThan(0);
    }
  }, 120_000);
});
