import { describe, expect, it } from 'vitest';
import { POSITION_NAMES } from '@/types/simulation';
import type { CardRank } from '@/types/guandan';
import { cardText, planTribute, returnCandidates, settleDeal, TEAM_NAMES, tributeCandidates } from './guandanMatch';
import { isWildCard, rankPower } from './guandanRules';
import {
  ANTI_OPTIONS,
  DOUBLE_TIE_OPTION,
  generateTributeQuiz,
  generateUpgradeQuiz,
  orderText,
  PASS_A_OPTIONS,
  tributeLabel,
} from './matchQuiz';
import type { MatchQuiz } from './matchQuiz';
import { generateQuiz, QUIZ_TIERS, quizSignature } from './quiz';
import type { QuizTier } from './quiz';

const SEEDS = 300;
const SMALL = new Set(['2', '3', '4', '5', '6', '7', '8', '9', '10']);

function batch(make: (seed: number, tier: QuizTier) => MatchQuiz, tier: QuizTier): MatchQuiz[] {
  return Array.from({ length: SEEDS }, (_, seed) => make(seed, tier));
}

/** 用规则引擎重算这道题应选哪一项。 */
function expected(quiz: MatchQuiz): string | ((option: string) => boolean) {
  const { scenario } = quiz;
  switch (scenario.type) {
    case 'who': {
      const [tribute] = planTribute(scenario.previous, scenario.hands, scenario.level).tributes;
      return `${POSITION_NAMES[tribute.from]}进贡给${POSITION_NAMES[tribute.to]}`;
    }
    case 'double': {
      const plan = planTribute(scenario.previous, scenario.hands, scenario.level);
      if (plan.kind === 'anti') return ANTI_OPTIONS[0];
      const [a, b] = plan.tributes.map((item) => rankPower(item.card.rank as CardRank, scenario.level));
      if (a === b) return DOUBLE_TIE_OPTION;
      const toFirst = plan.tributes.find((item) => item.to === scenario.previous.order[0])!;
      return `${POSITION_NAMES[toFirst.from]}交的那张`;
    }
    case 'anti':
      return planTribute(scenario.previous, scenario.hands, scenario.level).kind === 'anti' ? ANTI_OPTIONS[0] : ANTI_OPTIONS[1];
    case 'card': {
      const labels = new Set(tributeCandidates(scenario.hand, scenario.level).map((card) => tributeLabel(card, scenario.level)));
      return (option) => labels.has(option);
    }
    case 'return': {
      const texts = new Set(returnCandidates(scenario.hand, scenario.level).map(cardText));
      return (option) => texts.has(option);
    }
    case 'steps': {
      const settlement = settleDeal(scenario.levels, scenario.playedFor, scenario.previous);
      return `${TEAM_NAMES[settlement.winners]}升 ${settlement.steps} 级`;
    }
    case 'next':
      return settleDeal(scenario.levels, scenario.playedFor, scenario.previous).nextLevel;
    case 'passA':
      return settleDeal(scenario.levels, scenario.playedFor, scenario.previous).passedA ? PASS_A_OPTIONS[0] : PASS_A_OPTIONS[1];
  }
}

function checkOne(quiz: MatchQuiz): void {
  expect(new Set(quiz.options).size).toBe(quiz.options.length);
  expect(quiz.options.length).toBeGreaterThanOrEqual(2);
  expect(quiz.options.length).toBeLessThanOrEqual(4);
  const rule = expected(quiz);
  const matches = (option: string) => (typeof rule === 'string' ? option === rule : rule(option));
  const right = quiz.options.filter(matches);
  expect(right, `${quiz.prompt} 选项 ${quiz.options.join('/')}`).toEqual([quiz.options[quiz.correctIndex]]);
  expect(quiz.explanation.length).toBeGreaterThan(10);
}

describe('整局判断题：每档批量出题，答案由规则引擎复核且唯一', () => {
  for (const tier of QUIZ_TIERS) {
    it(`进贡还贡 · ${tier} 档 ${SEEDS} 题`, () => batch(generateTributeQuiz, tier).forEach(checkOne));
    it(`升几级 · ${tier} 档 ${SEEDS} 题`, () => batch(generateUpgradeQuiz, tier).forEach(checkOne));
  }
});

describe('整局判断题：按条文直接核对（不调用被测的出题代码算答案）', () => {
  it('末游交的牌：红桃级牌永远不是答案；答案是红桃级牌以外单张最大的', () => {
    for (const tier of QUIZ_TIERS) {
      for (const quiz of batch(generateTributeQuiz, tier)) {
        if (quiz.scenario.type !== 'card') continue;
        const { hand, level } = quiz.scenario;
        expect(quiz.options[quiz.correctIndex]).not.toContain('配');
        const order = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'].filter((rank) => rank !== level);
        const strength = (rank: string) => (rank === 'JK' ? 100 : rank === 'jk' ? 99 : rank === level ? 98 : order.indexOf(rank));
        const best = Math.max(...hand.filter((card) => !isWildCard(card, level)).map((card) => strength(card.rank)));
        const answer = hand.find((card) => !isWildCard(card, level) && strength(card.rank) === best)!;
        expect(quiz.options[quiz.correctIndex]).toBe(tributeLabel(answer, level));
      }
    }
  });

  it('还贡：手里有 2–10 时答案一定是 2–10；没有时是最小的一张', () => {
    let none = 0;
    for (const tier of QUIZ_TIERS) {
      for (const quiz of batch(generateTributeQuiz, tier)) {
        if (quiz.scenario.type !== 'return') continue;
        const answer = quiz.scenario.hand.find((card) => cardText(card) === quiz.options[quiz.correctIndex])!;
        if (quiz.scenario.hand.some((card) => SMALL.has(card.rank))) expect(SMALL.has(answer.rank)).toBe(true);
        else none += 1;
      }
    }
    expect(none).toBeGreaterThan(0);
  });

  it('升几级：搭档二游 3 级、三游 2 级、末游 1 级；过 A 只在打自己的 A 且搭档不是末游', () => {
    for (const tier of QUIZ_TIERS) {
      for (const quiz of batch(generateUpgradeQuiz, tier)) {
        const { scenario } = quiz;
        if (scenario.type === 'steps') {
          const steps = { 2: 3, 3: 2, 4: 1 }[scenario.previous.partnerFinish];
          const team = scenario.previous.order[0] === 'self' || scenario.previous.order[0] === 'teammate' ? '你们队' : '对手';
          expect(quiz.options[quiz.correctIndex]).toBe(`${team}升 ${steps} 级`);
        }
        if (scenario.type === 'passA') {
          const winners = scenario.previous.winners;
          const passed = scenario.playedFor === winners && scenario.previous.partnerFinish !== 4;
          expect(quiz.options[quiz.correctIndex]).toBe(passed ? PASS_A_OPTIONS[0] : PASS_A_OPTIONS[1]);
          expect(quiz.options[quiz.correctIndex]).not.toBe(PASS_A_OPTIONS[2]);
        }
      }
    }
  });

  it('名次说法：头游的搭档按 partnerFinish 出现在对应名次', () => {
    const quiz = generateUpgradeQuiz(1, 1);
    const text = orderText(quiz.scenario.type === 'steps' || quiz.scenario.type === 'next' || quiz.scenario.type === 'passA' ? quiz.scenario.previous : { order: ['self', 'teammate'], winners: 'us', partnerFinish: 2, summary: '' });
    expect(text).toMatch(/头游/);
    expect(orderText({ order: ['enemy1', 'self', 'enemy2'], winners: 'them', partnerFinish: 3, summary: '' })).toBe('下家头游、你二游、上家三游、队友末游');
    expect(orderText({ order: ['self', 'teammate'], winners: 'us', partnerFinish: 2, summary: '' })).toBe('你头游、队友二游，下家和上家双下');
  });
});

describe('整局判断题：覆盖与可重现', () => {
  it('每档都出到设计里的各种情形', () => {
    const seen = (make: typeof generateTributeQuiz, tier: QuizTier) => new Set(batch(make, tier).map((quiz) => quiz.scenario.type));
    expect([...seen(generateTributeQuiz, 1)].sort()).toEqual(['card', 'return', 'who']);
    expect([...seen(generateTributeQuiz, 2)].sort()).toEqual(['anti', 'card', 'double', 'return', 'who']);
    expect([...seen(generateTributeQuiz, 3)].sort()).toEqual(['anti', 'card', 'double', 'return']);
    expect([...seen(generateUpgradeQuiz, 1)].sort()).toEqual(['next', 'steps']);
    expect([...seen(generateUpgradeQuiz, 3)].sort()).toEqual(['next', 'passA', 'steps']);
  });

  it('挑战档出到：双贡一样大、抗贡两种结果、在对手的级上到 A、升到 A 封顶、上游和下游是搭档', () => {
    const tribute = batch(generateTributeQuiz, 3);
    const upgrade = batch(generateUpgradeQuiz, 3);
    expect(tribute.some((quiz) => quiz.options[quiz.correctIndex] === DOUBLE_TIE_OPTION)).toBe(true);
    expect(tribute.some((quiz) => quiz.scenario.type === 'anti' && quiz.correctIndex === quiz.options.indexOf(ANTI_OPTIONS[0]))).toBe(true);
    expect(tribute.some((quiz) => quiz.scenario.type === 'anti' && quiz.correctIndex === quiz.options.indexOf(ANTI_OPTIONS[1]))).toBe(true);
    expect(upgrade.some((quiz) => quiz.scenario.type === 'passA' && quiz.scenario.playedFor !== quiz.scenario.previous.winners)).toBe(true);
    expect(upgrade.some((quiz) => quiz.scenario.type === 'next' && quiz.options[quiz.correctIndex] === 'A')).toBe(true);
    expect(batch(generateTributeQuiz, 1).some((quiz) => quiz.scenario.type === 'who' && quiz.scenario.previous.partnerFinish === 4)).toBe(true);
  });

  it('同一种子出同一道题；不同种子基本不重样；走 generateQuiz 入口也一样', () => {
    expect(generateTributeQuiz(7, 2)).toEqual(generateTributeQuiz(7, 2));
    expect(generateQuiz('upgrade', 9, 3)).toEqual(generateUpgradeQuiz(9, 3));
    const signatures = new Set(batch(generateTributeQuiz, 2).map(quizSignature));
    expect(signatures.size).toBeGreaterThan(SEEDS * 0.9);
  });
});
