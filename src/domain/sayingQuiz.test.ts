import { describe, expect, it } from 'vitest';
import { applyGameAction, PARTNER, TURN_ORDER } from './guandanGame';
import { classifyHand } from './guandanRules';
import { solveHand } from './handSolver';
import { generatePlays } from './moveGenerator';
import { generateQuiz, quizSignature } from './quiz';
import { generateSayingQuiz, SAYING_BRANCHES } from './sayingQuiz';
import type { SayingBranch, SayingQuiz } from './sayingQuiz';
import { getSaying, matchSayings } from './sayings';
import type { GameState } from '@/types/simulation';

const SEEDS = 1000;
/** 进阶、挑战档要造局面，分几组跑，免得单个用例超时。 */
const PARTS = 4;

function batch(tier: 1 | 2 | 3): SayingQuiz[] {
  return Array.from({ length: SEEDS }, (_, seed) => generateSayingQuiz(seed, tier));
}

function slice(tier: 2 | 3, part: number): SayingQuiz[] {
  const size = SEEDS / PARTS;
  return Array.from({ length: size }, (_, index) => generateSayingQuiz(part * size + index, tier));
}

/** 入门档：分支 → 口诀怎么说（照设计第 4、5 节手写，不读出题代码）。 */
const INTRO_ANSWERS: Record<SayingBranch, string> = {
  'bomb5not4-5': '用炸弹压',
  'bomb5not4-4': '不用炸弹，先过',
  lead5pair: '对子',
  'six-lead': '三张或三带二',
  'six-follow': '用炸弹压',
  lead78: '照常出三带二、顺子就行',
  'bomb7not8-7': '用炸弹压',
  'bomb7not8-8': '不用炸弹，先过',
  lead9: '单张',
  lead10: '对子',
  unclearPair: '对子',
  'jokerSingle-joker': '小单张',
  'jokerSingle-none': '三带二',
  smallSingles: '小单张',
  firstStraight: '用炸弹压',
  partner: '不用炸弹，先过',
  lastOne: '单张',
  lastTwo: '对子',
};

type Rule = 'avoidSingle' | 'avoidPair' | 'leadPair' | 'leadThree' | 'leadSingle' | 'leadSmall' | 'stop' | 'hold' | 'pass';

/** 领出：对手正好剩几张 → 口诀怎么说。 */
const LEAD_BY_COUNT: Record<number, Rule> = { 1: 'avoidSingle', 2: 'avoidPair', 5: 'leadPair', 6: 'leadThree', 9: 'leadSingle', 10: 'leadPair' };
/** 跟牌（只有炸弹压得住）：不压就拿到出牌权的人剩几张 → 炸不炸。 */
const FOLLOW_BY_COUNT: Record<number, Rule> = { 4: 'hold', 5: 'stop', 6: 'stop', 7: 'stop', 8: 'hold' };

/** 只看局面上公开的张数、谁出的牌、桌上的牌型，独立推出口诀怎么说。 */
function ruleFor(state: GameState): Rule {
  const last = state.table.lastHand;
  const enemies = (['enemy1', 'enemy2'] as const).filter((seat) => !state.players[seat].isOut);
  if (!last) {
    const hits = [...new Set(enemies.map((seat) => state.players[seat].cardCount).filter((count) => count in LEAD_BY_COUNT))];
    expect(hits.length).toBeLessThanOrEqual(1);
    return hits.length === 1 ? LEAD_BY_COUNT[hits[0]] : 'leadSmall';
  }
  if (last.player === 'teammate') return 'pass';
  const partner = last.player === 'enemy1' ? 'enemy2' : 'enemy1';
  const taker = state.players[last.player].isOut ? partner : last.player;
  if (last.pattern?.type === 'straight') {
    expect(state.players[last.player].isOut, '头一顺：出顺子的人还没出完').toBe(false);
    expect(state.players[last.player].cardCount, '头一顺：还剩 5 张以上').toBeGreaterThanOrEqual(5);
  }
  const rule = last.pattern?.type === 'straight' ? 'stop' : FOLLOW_BY_COUNT[state.players[taker].cardCount];
  expect(rule).toBeTruthy();
  if (rule === 'stop') expect(last.player, '要拦的题：队友已经在你前面过了，不会在你后面再管').toBe('enemy1');
  return rule;
}

const TIER2_ANSWERS: Record<Rule, string> = {
  avoidSingle: '单张', avoidPair: '对子', leadPair: '对子', leadThree: '三张或三带二', leadSingle: '单张', leadSmall: '小单张',
  stop: '用炸弹压', hold: '不用炸弹，先过', pass: '不用炸弹，先过',
};

const SMALL = new Set(['2', '3', '4', '5', '6', '7', '8', '9', '10']);

function allCardIds(state: GameState): string[] {
  const inHands = Object.values(state.players).flatMap((player) => player.cards.map((card) => card.id ?? ''));
  const played = state.history.flatMap((entry) => (entry.cards ?? []).map((card) => card.id ?? ''));
  return [...inHands, ...played];
}

function checkCommon(quiz: SayingQuiz): void {
  expect(new Set(quiz.options).size).toBe(quiz.options.length);
  expect(quiz.correctIndex).toBeGreaterThanOrEqual(0);
  expect(quiz.prompt).toMatch(/按口诀|按这条口诀/);
  for (const banned of ['应该', '正确打法', '最优', '必胜', '保证']) {
    expect(quiz.prompt + quiz.explanation, banned).not.toContain(banned);
  }
  expect(quiz.prompt, '最少手数').not.toContain('最少手数');
  expect(quiz.explanation.replaceAll('一种最少手数的分法', ''), '最少手数').not.toContain('最少手数');
  expect(quiz.explanation).toContain('别照搬');
}

function checkState(quiz: SayingQuiz): Rule {
  const state = quiz.state!;
  const ids = allCardIds(state);
  expect(new Set(ids).size, '实体牌不重复').toBe(ids.length);
  for (const player of Object.values(state.players)) expect(player.cardCount).toBe(player.cards.length);
  const last = state.table.lastHand;
  if (last) {
    const after = TURN_ORDER.slice(TURN_ORDER.indexOf(last.player) + 1).filter((seat) => !state.players[seat].isOut);
    const tail = state.history.slice(state.history.map((entry) => entry.action).lastIndexOf('play') + 1);
    expect(tail, '出牌那家之后、轮到你之前的人都过了').toEqual(after.map((seat) => ({ player: seat, action: 'pass' })));
    expect(state.table.passCount).toBe(after.length);
    const taker = state.players[last.player].isOut ? PARTNER[last.player] : last.player;
    let replay = applyGameAction(state, 'self', { type: 'pass' });
    expect(replay.valid).toBe(true);
    for (let step = 0; step < 3 && replay.state.table.lastHand; step += 1) {
      replay = applyGameAction(replay.state, replay.state.table.currentPlayer, { type: 'pass' });
      expect(replay.valid).toBe(true);
    }
    expect(replay.state.table.lastHand, '你过以后，其余的人过完一圈就清桌').toBeNull();
    expect(replay.state.table.currentPlayer).toBe(taker);
  }
  const scenes = matchSayings(state, 'self');
  expect(scenes.map((scene) => scene.id), quiz.prompt).toEqual([quiz.saying]);
  const rule = ruleFor(state);
  if (rule === 'stop' && !state.players.teammate.isOut) expect(quiz.prompt).toContain('队友已经过了');
  return rule;
}

describe('口诀题（每档 1000 道）', () => {
  it('入门：点名口诀，答案按手写对照表；选项已打乱（七张八张不总在第 1 项）；每个分支都出得到', () => {
    const quizzes = batch(1);
    const lead78Positions = new Set<number>();
    for (const quiz of quizzes) {
      checkCommon(quiz);
      expect(quiz.groups).toEqual([]);
      expect(quiz.state).toBeUndefined();
      expect(quiz.options[quiz.correctIndex], quiz.prompt).toBe(INTRO_ANSWERS[quiz.branch]);
      expect(quiz.options.filter((option) => option === INTRO_ANSWERS[quiz.branch])).toHaveLength(1);
      if (quiz.branch === 'lead78') lead78Positions.add(quiz.correctIndex);
    }
    expect(new Set(quizzes.map((quiz) => quiz.branch))).toEqual(new Set(Object.keys(INTRO_ANSWERS)));
    expect(lead78Positions.size).toBe(4);
  });

  const tier2Branches = new Set<SayingBranch>();
  for (let part = 0; part < PARTS; part += 1) {
    it(`进阶第 ${part + 1} 组：只给局面不点名；用题目带的局面独立重算答案；局面恰好命中一条口诀`, () => {
      for (const quiz of slice(2, part)) {
        checkCommon(quiz);
        const rule = checkState(quiz);
        expect(quiz.options[quiz.correctIndex], quiz.prompt).toBe(TIER2_ANSWERS[rule]);
        expect(quiz.prompt).not.toContain(getSaying(quiz.saying).name);
        tier2Branches.add(quiz.branch);
      }
    }, 60_000);
  }

  it('进阶：每个分支都出得到；不出开局口诀和“七张八张”', () => {
    expect(tier2Branches).toEqual(new Set(SAYING_BRANCHES[2]));
    for (const branch of ['lead78', 'unclearPair', 'jokerSingle-joker', 'jokerSingle-none']) {
      expect(SAYING_BRANCHES[2]).not.toContain(branch);
    }
  });

  const tier3Branches = new Set<SayingBranch>();
  for (let part = 0; part < PARTS; part += 1) {
    it(`挑战第 ${part + 1} 组：每个选项都是手牌里的合法出法，恰好一个符合口诀`, () => {
      for (const quiz of slice(3, part)) checkChallenge(quiz, tier3Branches);
    }, 60_000);
  }

  it('挑战：每个分支都出得到', () => {
    expect(tier3Branches).toEqual(new Set(SAYING_BRANCHES[3]));
  });

  it('同种子同题；走 generateQuiz 入口结果一样；签名带上题面', () => {
    for (const tier of [1, 2, 3] as const) {
      for (const seed of [0, 7, 123456]) {
        const quiz = generateSayingQuiz(seed, tier);
        expect(generateSayingQuiz(seed, tier)).toEqual(quiz);
        expect(generateQuiz('saying', seed, tier)).toEqual(quiz);
        expect(quizSignature(quiz)).toContain(quiz.prompt);
      }
    }
  });
});

const BOMB_TYPES = ['bomb', 'straightFlush', 'fourJokers'];

/** 挑战档：选项都是手牌里的合法出法、牌型互不相同，按手写规则恰好一个符合口诀。 */
function checkChallenge(quiz: SayingQuiz, branches: Set<SayingBranch>): void {
  branches.add(quiz.branch);
  checkCommon(quiz);
  const rule = checkState(quiz);
  const state = quiz.state!;
  const level = state.table.level;
  const hand = state.players.self.cards;
  expect(hand.length).toBeGreaterThanOrEqual(10);
  expect(hand.length).toBeLessThanOrEqual(15);
  const plays = quiz.optionPlays!;
  expect(plays).toHaveLength(quiz.options.length);
  const handIds = new Set(hand.map((card) => card.id));
  for (const play of plays) {
    if (!play) continue;
    expect(play.cards.every((card) => handIds.has(card.id))).toBe(true);
    expect(play.cards.length).toBeLessThan(hand.length);
    expect(classifyHand(play.cards, level, play.pattern.wildAssignments).patterns.some((pattern) => pattern.type === play.pattern.type)).toBe(true);
  }
  plays.forEach((play, index) => {
    if (play?.pattern.type === 'tripleWithPair') expect(quiz.options[index]).toMatch(/^三带二（三张 \S+ 带一对 \S+）/);
    if (play && play.pattern.wildAssignments.some((item) => !item.natural)) expect(quiz.options[index]).toContain('逢人配当作');
  });
  const types = plays.filter((play) => play).map((play) => play!.pattern.type);
  expect(new Set(types).size).toBe(types.length);
  if (!state.table.lastHand) {
    const plan = solveHand(hand, level).plays;
    const bombIds = new Set(plan.filter((play) => BOMB_TYPES.includes(play.pattern.type)).flatMap((play) => play.cards.map((card) => card.id)));
    for (const play of plays) expect(play!.cards.some((card) => bombIds.has(card.id)), `${quiz.prompt} 选项拆了炸弹`).toBe(false);
    const loose = hand.filter((card) => !bombIds.has(card.id));
    expect(generatePlays(loose, level).some((play) => BOMB_TYPES.includes(play.pattern.type)), '分法外不能还藏着炸弹').toBe(false);
    expect(quiz.explanation.includes('没拆你手里的炸弹')).toBe(bombIds.size > 0);
    if (rule === 'avoidSingle' || rule === 'avoidPair') expect(plays[quiz.correctIndex]!.pattern.mainRank, '大王压不住，不拿它当“先别出”').not.toBe('JK');
    if (rule === 'leadSmall') {
      const answer = plays[quiz.correctIndex]!;
      const plannedSingles = plan.filter((play) => play.pattern.type === 'single').map((play) => play.cards[0].id);
      expect(plannedSingles, '小单张要是分法里的单张').toContain(answer.cards[0].id);
    }
  }
  const matches = plays.map((play) => {
    const type = play?.pattern.type;
    switch (rule) {
      case 'avoidSingle': return type === 'single';
      case 'avoidPair': return type === 'pair';
      case 'leadPair': return type === 'pair';
      case 'leadThree': return type === 'triple' || type === 'tripleWithPair';
      case 'leadSingle': return type === 'single';
      case 'leadSmall': return type === 'single' && SMALL.has(play!.pattern.mainRank ?? '') && play!.pattern.mainRank !== level;
      case 'stop': return !!type && BOMB_TYPES.includes(type);
      default: return play === null;
    }
  });
  expect(matches.filter(Boolean), quiz.prompt).toHaveLength(1);
  expect(matches.indexOf(true)).toBe(quiz.correctIndex);
  expect(quiz.options).toHaveLength(state.table.lastHand ? 2 : 4);
}
