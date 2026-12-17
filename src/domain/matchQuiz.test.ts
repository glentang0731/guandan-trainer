import { describe, expect, it } from 'vitest';
import { POSITION_NAMES } from '@/types/simulation';
import type { PlayerPosition } from '@/types/simulation';
import type { CardRank } from '@/types/guandan';
import { TURN_ORDER } from './guandanGame';
import { cardText, planTribute, returnCandidates, settleDeal, TEAM_NAMES, TEAM_OF, tributeCandidates } from './guandanMatch';
import { isWildCard, rankPower } from './guandanRules';
import {
  ANTI_OPTIONS,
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
      // 按座位和牌面推：两人合起来两张大王抗贡；否则大的给头游，一样大时头游收到“上家是头游”的那个人的牌。
      const first = scenario.previous.order[0];
      const losers = TURN_ORDER.filter((position) => TEAM_OF[position] !== TEAM_OF[first]);
      const jokers = losers.reduce((sum, position) => sum + scenario.hands[position].filter((card) => card.rank === 'JK').length, 0);
      if (jokers >= 2) return ANTI_OPTIONS[0];
      const best = (position: PlayerPosition) => Math.max(...scenario.hands[position]
        .filter((card) => !isWildCard(card, scenario.level)).map((card) => rankPower(card.rank as CardRank, scenario.level)));
      const [a, b] = losers.map(best);
      const upper = (position: PlayerPosition) => TURN_ORDER[(TURN_ORDER.indexOf(position) + 3) % 4];
      const giver = a === b ? losers.find((position) => upper(position) === first)! : a > b ? losers[0] : losers[1];
      return `${POSITION_NAMES[giver]}交的那张`;
    }
    case 'anti':
      return planTribute(scenario.previous, scenario.hands, scenario.level).kind === 'anti' ? ANTI_OPTIONS[0] : ANTI_OPTIONS[1];
    case 'leader': {
      // 独立按规则推算领出人（不直接读取 planTribute(...).leader）：
      const { previous, hands, level } = scenario;
      const [first] = previous.order;
      const doubleDown = previous.partnerFinish === 2;
      const losers = doubleDown
        ? TURN_ORDER.filter((seat) => TEAM_OF[seat] !== TEAM_OF[first])
        : [TURN_ORDER.find((seat) => !previous.order.includes(seat)) ?? previous.order[previous.order.length - 1]];
      const totalBigJokers = losers.reduce((sum, seat) => sum + hands[seat].filter((card) => card.rank === 'JK').length, 0);
      if (totalBigJokers >= 2) return POSITION_NAMES[first];
      if (!doubleDown) return POSITION_NAMES[losers[0]];
      const topPower = (seat: PlayerPosition) => Math.max(
        ...hands[seat].filter((card) => !isWildCard(card, level)).map((card) => rankPower(card.rank as CardRank, level)),
      );
      const [a, b] = losers;
      const pa = topPower(a);
      const pb = topPower(b);
      if (pa > pb) return POSITION_NAMES[a];
      if (pb > pa) return POSITION_NAMES[b];
      // 同大时各自交给自己的上家：谁的上家是头游就由谁先出
      const upperOf = (seat: PlayerPosition) => TURN_ORDER[(TURN_ORDER.indexOf(seat) + TURN_ORDER.length - 1) % TURN_ORDER.length];
      return POSITION_NAMES[upperOf(a) === first ? a : b];
    }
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
        expect(hand.filter((card) => card.rank === 'JK').length, '两张大王该抗贡，不该问交哪张').toBeLessThan(2);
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
        const { hand, level } = quiz.scenario;
        if (hand.some((card) => SMALL.has(card.rank))) {
          expect(SMALL.has(answer.rank)).toBe(true);
        } else {
          const weakest = Math.min(...hand.map((card) => rankPower(card.rank as CardRank, level)));
          expect(rankPower(answer.rank as CardRank, level)).toBe(weakest);
          none += 1;
        }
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
    expect([...seen(generateTributeQuiz, 1)].sort()).toEqual(['card', 'leader', 'return', 'who']);
    expect([...seen(generateTributeQuiz, 2)].sort()).toEqual(['anti', 'card', 'double', 'leader', 'return', 'who']);
    expect([...seen(generateTributeQuiz, 3)].sort()).toEqual(['anti', 'card', 'double', 'leader', 'return']);
    expect([...seen(generateUpgradeQuiz, 1)].sort()).toEqual(['next', 'steps']);
    expect([...seen(generateUpgradeQuiz, 3)].sort()).toEqual(['next', 'passA', 'steps']);
  });

  it('进贡/抗贡后谁先出与抗贡发牌完整性：四家各 27 张共 108 个唯一实体 ID，单贡/双贡(含同大)/抗贡全覆盖', () => {
    const all = QUIZ_TIERS.flatMap((tier) => batch(generateTributeQuiz, tier));
    const leaders = all.filter((quiz) => quiz.scenario.type === 'leader');
    const kinds = new Set<string>();
    let doubleTieCount = 0;
    let singleAntiCount = 0;
    let doubleAntiCount = 0;

    const assertFullDeck = (hands: Record<PlayerPosition, { id?: string; rank: string; suit: string | null }[]>, label: string) => {
      const allCards = TURN_ORDER.flatMap((seat) => {
        expect(hands[seat], `${label} ${seat} 张数`).toHaveLength(27);
        return hands[seat];
      });
      expect(allCards, `${label} 总张数`).toHaveLength(108);
      expect(new Set(allCards.map((card) => card.id)).size, `${label} ID 唯一`).toBe(108);
      expect(allCards.filter((card) => card.rank === 'JK')).toHaveLength(2);
      expect(allCards.filter((card) => card.rank === 'jk')).toHaveLength(2);
      for (const rank of ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']) {
        expect(allCards.filter((card) => card.rank === rank), `${label} 点数 ${rank}`).toHaveLength(8);
      }
    };

    for (const quiz of all) {
      if (quiz.scenario.type === 'anti' || quiz.scenario.type === 'leader') {
        assertFullDeck(quiz.scenario.hands, `${quiz.scenario.type} t${quiz.tier} s${quiz.seed}`);
      }
    }

    for (const quiz of leaders) {
      if (quiz.scenario.type !== 'leader') continue;
      const { previous, hands, level } = quiz.scenario;
      const plan = planTribute(previous, hands, level);
      kinds.add(plan.kind);
      if (plan.kind === 'anti') {
        if (previous.partnerFinish === 2) doubleAntiCount += 1;
        else singleAntiCount += 1;
      }
      if (plan.kind === 'double' && rankPower(plan.tributes[0].card.rank as CardRank, level) === rankPower(plan.tributes[1].card.rank as CardRank, level)) {
        doubleTieCount += 1;
      }
    }
    expect(kinds).toEqual(new Set(['single', 'double', 'anti']));
    expect(doubleTieCount).toBeGreaterThan(0);
    expect(singleAntiCount).toBeGreaterThan(0);
    expect(doubleAntiCount).toBeGreaterThan(0);
  });

  it('还贡解析细节：不出现“级牌 A 比 A 还大”，7 个解析分支各自独立覆盖验证', () => {
    // 固定反例：208 / 242 挑战档打 A 时不再出现“级牌 A 比 A 还大”
    for (const seed of [208, 242]) {
      const q = generateTributeQuiz(seed, 3);
      checkOne(q);
      expect(q.explanation).not.toContain('级牌 A 比 A 还大');
    }

    const returns = QUIZ_TIERS.flatMap((tier) => Array.from({ length: 500 }, (_, seed) => generateTributeQuiz(seed, tier)))
      .filter((quiz) => quiz.scenario.type === 'return');
    const counts = {
      noneJqkWithLevel: 0,
      noneJqkWithoutLevel: 0,
      noneAWithA: 0,
      noneAWithoutA: 0,
      smallLevel: 0,
      smallWild: 0,
      smallPlain: 0,
    };
    for (const quiz of returns) {
      if (quiz.scenario.type !== 'return') continue;
      const { hand, level } = quiz.scenario;
      expect(quiz.explanation).not.toContain('级牌 A 比 A 还大');
      const hasSmall = hand.some((card) => SMALL.has(card.rank));
      if (!hasSmall) {
        const hasLevel = hand.some((card) => card.rank === level);
        if (level === 'A') {
          if (hasLevel) {
            counts.noneAWithA += 1;
            expect(quiz.explanation).toContain('A 是级牌，比 K 还大');
          } else {
            counts.noneAWithoutA += 1;
            expect(quiz.explanation).not.toContain('A 是级牌');
            expect(quiz.explanation).not.toContain('比 A 还大');
          }
        } else if (!SMALL.has(level)) {
          if (hasLevel) {
            counts.noneJqkWithLevel += 1;
            expect(quiz.explanation).toContain(`级牌 ${level} 比 A 还大`);
          } else {
            counts.noneJqkWithoutLevel += 1;
            expect(quiz.explanation).not.toContain('比 A 还大');
          }
        } else {
          expect(quiz.explanation).not.toContain('比 A 还大');
        }
      } else {
        const correctOption = quiz.options[quiz.correctIndex];
        const chosenCard = hand.find((card) => cardText(card) === correctOption);
        if (chosenCard && isWildCard(chosenCard, level)) {
          counts.smallWild += 1;
          expect(quiz.explanation).toContain('逢人配');
        } else if (chosenCard && chosenCard.rank === level) {
          counts.smallLevel += 1;
          expect(quiz.explanation).toContain('它是级牌');
        } else {
          counts.smallPlain += 1;
          expect(quiz.explanation).not.toContain('逢人配');
        }
      }
    }
    expect(counts.noneJqkWithLevel, '无 2–10 打 J/Q/K 含级牌').toBeGreaterThan(0);
    expect(counts.noneJqkWithoutLevel, '无 2–10 打 J/Q/K 不含级牌').toBeGreaterThan(0);
    expect(counts.noneAWithA, '无 2–10 打 A 含 A').toBeGreaterThan(0);
    expect(counts.noneAWithoutA, '无 2–10 打 A 不含 A').toBeGreaterThan(0);
    expect(counts.smallLevel, '有 2–10 普通级牌').toBeGreaterThan(0);
    expect(counts.smallWild, '有 2–10 红桃级牌').toBeGreaterThan(0);
    expect(counts.smallPlain, '有 2–10 普通非级牌').toBeGreaterThan(0);
  });

  it('挑战档出到：双贡一样大、抗贡两种结果、在对手的级上到 A、升到 A 封顶、上游和下游是搭档', () => {
    const tribute = batch(generateTributeQuiz, 3);
    const upgrade = batch(generateUpgradeQuiz, 3);
    const ties = tribute.filter((quiz) => {
      if (quiz.scenario.type !== 'double') return false;
      const plan = planTribute(quiz.scenario.previous, quiz.scenario.hands, quiz.scenario.level);
      const level = quiz.scenario.level;
      return plan.kind === 'double' && rankPower(plan.tributes[0].card.rank as CardRank, level) === rankPower(plan.tributes[1].card.rank as CardRank, level);
    });
    expect(ties.length).toBeGreaterThan(0);
    expect(ties.every((quiz) => quiz.explanation.startsWith('两张一样大'))).toBe(true);
    expect(tribute.some((quiz) => quiz.scenario.type === 'anti' && quiz.correctIndex === quiz.options.indexOf(ANTI_OPTIONS[0]))).toBe(true);
    expect(tribute.some((quiz) => quiz.scenario.type === 'anti' && quiz.correctIndex === quiz.options.indexOf(ANTI_OPTIONS[1]))).toBe(true);
    expect(upgrade.some((quiz) => quiz.scenario.type === 'passA' && quiz.scenario.playedFor !== quiz.scenario.previous.winners)).toBe(true);
    expect(upgrade.some((quiz) => quiz.scenario.type === 'next' && quiz.options[quiz.correctIndex] === 'A')).toBe(true);
    expect(batch(generateTributeQuiz, 1).some((quiz) => quiz.scenario.type === 'who' && quiz.scenario.previous.partnerFinish === 4)).toBe(true);
  });

  it('题干不给手牌的题（谁向谁进贡、要不要进贡），解析里也不说具体交哪张牌', () => {
    for (const tier of QUIZ_TIERS) {
      for (const quiz of batch(generateTributeQuiz, tier)) {
        const answer = quiz.options[quiz.correctIndex];
        const hidden = quiz.scenario.type === 'who' || (quiz.scenario.type === 'anti' && answer === ANTI_OPTIONS[1]);
        if (hidden) expect(quiz.explanation, quiz.prompt).not.toMatch(/最大的 |大的 |小的 /);
      }
    }
    const upgrade = batch(generateUpgradeQuiz, 3).filter((quiz) => quiz.scenario.type === 'passA' && quiz.scenario.playedFor !== quiz.scenario.previous.winners);
    expect(upgrade.every((quiz) => quiz.options[quiz.correctIndex] === '没过 A，下一副打 A')).toBe(true);
  });

  it('审查找到的反例：种子 10577 入门档不再让手握两张大王的末游进贡；种子 42 进阶档双贡只有一个对的选项', () => {
    for (const [seed, tier] of [[10577, 1], [42, 2]] as const) {
      const quiz = generateTributeQuiz(seed, tier);
      checkOne(quiz);
      if (quiz.scenario.type === 'card') expect(quiz.scenario.hand.filter((card) => card.rank === 'JK').length).toBeLessThan(2);
      expect(quiz.options).not.toContain('两人各自交给自己的上家');
    }
  });

  it('同一种子出同一道题；不同种子基本不重样；走 generateQuiz 入口也一样', () => {
    expect(generateTributeQuiz(7, 2)).toEqual(generateTributeQuiz(7, 2));
    expect(generateQuiz('upgrade', 9, 3)).toEqual(generateUpgradeQuiz(9, 3));
    const signatures = new Set(batch(generateTributeQuiz, 2).map(quizSignature));
    expect(signatures.size).toBeGreaterThan(SEEDS * 0.9);
  });
});
