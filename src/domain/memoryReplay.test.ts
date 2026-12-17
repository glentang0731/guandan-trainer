import { beforeAll, describe, expect, it } from 'vitest';
import type { Card } from '@/types/guandan';
import type { GameState, PlayerPosition } from '@/types/simulation';
import { applyGameAction, createTableGame, TURN_ORDER } from './guandanGame';
import { isWildCard } from './guandanRules';
import { generateReplay, lastQuizMark, memoryQuestion, REPLAY_PLAYS, TABLE_QUESTION_TYPES, TABLE_QUIZ_EVERY, tableQuestion } from './memoryReplay';
import type { MemoryQuestionType, MemoryReplay } from './memoryReplay';
import { createRng } from './random';
import type { QuizTier } from './quiz';
import { decideAction } from './tableAI';

const TIERS: QuizTier[] = [1, 2, 3];
const SEEDS = 50;

/** 从 deal 重新发牌，按回放步骤逐步走状态机：每步都必须合法，返回停下时的局面。 */
function replayState(replay: MemoryReplay): GameState {
  let state = createTableGame(replay.deal).state;
  for (const step of replay.steps) {
    const action = step.cards
      ? { type: 'play' as const, cardIds: step.cards.map((card) => card.id as string), patternType: step.pattern?.type, wildAssignments: step.pattern?.wildAssignments }
      : { type: 'pass' as const };
    const result = applyGameAction(state, step.player, action);
    expect(result.valid).toBe(true);
    state = result.state;
  }
  return state;
}

function matcher(type: MemoryQuestionType, level: string): (card: Card) => boolean {
  if (type.endsWith('BigJoker')) return (card) => card.rank === 'JK';
  if (type.endsWith('SmallJoker')) return (card) => card.rank === 'jk';
  if (type.endsWith('Wild')) return (card) => isWildCard(card, level);
  return (card) => card.rank === level;
}

/** 不用出题代码，直接从牌面数出答案：“外面还剩几张”就是另外三家此刻手里真有几张。 */
function expected(replay: MemoryReplay, state: GameState): number {
  const { type } = replay.question;
  const played = replay.steps.flatMap((step) => step.cards ?? []);
  if (type === 'bombs') {
    return replay.steps.filter((step) => step.label && /炸弹|同花顺|四大天王/.test(step.label)).length;
  }
  if (type === 'cardsLeft') return state.players[replay.question.target as PlayerPosition].cards.length;
  const matches = matcher(type, replay.level);
  if (type.startsWith('played')) return played.filter(matches).length;
  return TURN_ORDER.filter((position) => position !== 'self')
    .reduce((sum, position) => sum + state.players[position].cards.filter(matches).length, 0);
}

describe('记牌回放题', () => {
  let replays: MemoryReplay[] = [];
  beforeAll(() => {
    replays = TIERS.flatMap((tier) => Array.from({ length: SEEDS }, (_, seed) => generateReplay(seed, tier)));
  }, 120_000);

  it('回放每一步都是状态机认可的合法动作，停在规定的第几手，牌局没结束', () => {
    for (const replay of replays) {
      const state = replayState(replay);
      expect(state.table.phase).toBe('playing');
      expect(replay.steps.filter((step) => step.cards).length).toBe(REPLAY_PLAYS[replay.tier]);
      expect(replay.steps.at(-1)?.cards).toBeDefined();
      expect(replay.openingHand.map((card) => card.id)).toEqual(createTableGame(replay.deal).initialHands.self.map((card) => card.id));
      expect(replay.hand.map((card) => card.id).sort()).toEqual(state.players.self.cards.map((card) => card.id).sort());
    }
  });

  it('答案与直接数牌的结果一致，选项不重复且只有一个正确', () => {
    for (const replay of replays) {
      const { question } = replay;
      const state = replayState(replay);
      expect(question.answer).toBe(expected(replay, state));
      expect(new Set(question.options).size).toBe(question.options.length);
      expect(question.options.length).toBeGreaterThanOrEqual(3);
      expect(question.options[question.correctIndex]).toMatch(new RegExp(`^${question.answer} `));
      expect(question.options.filter((option) => option.startsWith(`${question.answer} `))).toHaveLength(1);
      expect(question.answer).toBeGreaterThanOrEqual(0);
    }
  });

  it('每个难度都出到了各自的题型（含单独记红桃级牌），多数非 0 且保留一定比例的 0 破除应试套路', () => {
    const expectedTypes: Record<QuizTier, MemoryQuestionType[]> = {
      1: ['playedBigJoker', 'playedSmallJoker', 'playedLevel', 'playedWild'],
      2: ['outsideBigJoker', 'outsideSmallJoker', 'playedLevel', 'outsideWild', 'bombs', 'cardsLeft'],
      3: ['outsideLevel', 'outsideWild', 'outsideBigJoker', 'outsideSmallJoker', 'bombs', 'cardsLeft'],
    };
    let zeroCount = 0;
    for (const tier of TIERS) {
      const ofTier = replays.filter((replay) => replay.tier === tier);
      expect(new Set(ofTier.map((replay) => replay.question.type))).toEqual(new Set(expectedTypes[tier]));
      expect(ofTier.filter((replay) => replay.question.answer > 0).length).toBeGreaterThan(ofTier.length / 2);
      zeroCount += ofTier.filter((replay) => replay.question.answer === 0).length;
    }
    expect(zeroCount, '答案是 0 的题也会以合理比例出现').toBeGreaterThanOrEqual(3);
  });

  it('同一个种子出同一道题', () => {
    expect(generateReplay(7, 2)).toEqual(generateReplay(7, 2));
  });

  it('红桃级牌当配打出去也算一张级牌；你手里的不算“外面”', () => {
    let checked = 0;
    for (let seed = 0; seed < 400 && checked < 5; seed += 1) {
      const game = createTableGame(seed);
      let state = game.state;
      while (state.table.phase === 'playing' && state.history.length < 400) {
        const position = state.table.currentPlayer;
        state = applyGameAction(state, position, decideAction(state, position).action).state;
        const last = state.history.at(-1);
        if (!last?.cards?.some((card) => isWildCard(card, state.table.level))) continue;
        const level = state.table.level;
        const played = state.history.flatMap((entry) => entry.cards ?? []).filter((card) => card.rank === level).length;
        const mine = state.players.self.cards.filter((card) => card.rank === level).length;
        expect(memoryQuestion(state, 'playedLevel', createRng(seed)).answer).toBe(played);
        expect(memoryQuestion(state, 'outsideLevel', createRng(seed)).answer).toBe(8 - played - mine);
        const playedWild = state.history.flatMap((entry) => entry.cards ?? []).filter((card) => isWildCard(card, level)).length;
        const myWild = state.players.self.cards.filter((card) => isWildCard(card, level)).length;
        expect(memoryQuestion(state, 'playedWild', createRng(seed)).answer).toBe(playedWild);
        expect(memoryQuestion(state, 'outsideWild', createRng(seed)).answer).toBe(2 - playedWild - myWild);
        checked += 1;
        break;
      }
    }
    expect(checked).toBe(5);
  });

  it('随堂提问按固定节点：退出时出了 11 手，回来后第 12 手就问；答过第 12 手那题，下一题要到第 24 手', () => {
    expect(TABLE_QUIZ_EVERY).toBe(12);
    expect(lastQuizMark(0)).toBe(0);
    expect(lastQuizMark(11)).toBe(0);
    expect(12 - lastQuizMark(11)).toBeGreaterThanOrEqual(TABLE_QUIZ_EVERY);
    expect(lastQuizMark(14)).toBe(12);
    expect(23 - lastQuizMark(14)).toBeLessThan(TABLE_QUIZ_EVERY);
    expect(24 - lastQuizMark(14)).toBeGreaterThanOrEqual(TABLE_QUIZ_EVERY);
  });

  it('牌桌随堂题不问剩几张牌（桌上看得到），包含红桃级牌剩余题，同一局面同一种子出同一题', () => {
    expect(TABLE_QUESTION_TYPES).not.toContain('cardsLeft');
    expect(TABLE_QUESTION_TYPES).toContain('outsideWild');
    let nonZero = 0;
    const sample = replays.filter((item) => item.tier === 3).slice(0, 30);
    for (const replay of sample) {
      const state = replayState(replay);
      const question = tableQuestion(state, replay.deal);
      expect(TABLE_QUESTION_TYPES).toContain(question.type);
      expect(tableQuestion(state, replay.deal)).toEqual(question);
      if (question.answer > 0) nonZero += 1;
      expect(question.answer).toBe(expected({ ...replay, question }, state));
    }
    expect(nonZero).toBeGreaterThan(sample.length / 2);
  });
});
