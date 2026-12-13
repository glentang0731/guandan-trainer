import { describe, expect, it } from 'vitest';
import { returnCandidates } from './guandanMatch';
import { canBeat, classifyHand, isWildCard, rankPower } from './guandanRules';
import { solveHand } from './handSolver';
import { yieldToEventLoop } from './selfPlay.checks/runPart';
import type { Play } from './moveGenerator';
import { generateQuiz, quizSignature, QUIZ_TIERS } from './quiz';
import type { QuizTier } from './quiz';
import { chooseReturnCard, decideAction, isBombLike } from './tableAI';
import { flawsOf, returnFlaws, TEAMPLAY_CATEGORIES } from './teamplay';
import type { FlawId, TeamplayCategory } from './teamplay';
import { generateTeamplayQuiz, PASS_OPTION, RETURN_HAND_SIZE } from './teamplayQuiz';
import type { TeamplayQuiz } from './teamplayQuiz';
import type { Card, CardRank } from '@/types/guandan';
import type { GameState } from '@/types/simulation';

/**
 * 对照表：不调用出题代码和 teamplay.ts 的判断，只用规则引擎和独立的最少手数求解器复算。
 * 题量：队友配合每档 1000 道；拆不拆每档 300 道、还贡每档 100 道（28 张的求解较慢，按设计文档允许的降量）。
 */
const COUNTS: Record<TeamplayCategory, number> = { teammate: 1000, split: 300, return: 100 };

const ids = (cards: Card[]) => cards.map((card) => card.id).sort().join(',');
const hands = (cards: Card[], level: string) => (cards.length === 0 ? 0 : solveHand(cards, level).plays.length);
const without = (cards: Card[], used: Card[]) => {
  const gone = new Set(used.map((card) => card.id));
  return cards.filter((card) => !gone.has(card.id));
};
const extra = (cards: Card[], play: Play, level: string) => hands(without(cards, play.cards), level) + 1 - hands(cards, level);

function checkState(state: GameState) {
  const all = Object.values(state.players).flatMap((player) => player.cards);
  for (const player of Object.values(state.players)) expect(player.cardCount).toBe(player.cards.length);
  const table = state.table.lastHand?.cards ?? [];
  const every = [...all, ...table];
  expect(new Set(every.map((card) => card.id)).size, '实体牌 ID 不重复').toBe(every.length);
  expect(every.length).toBeLessThanOrEqual(108);
  expect(state.table.currentPlayer).toBe('self');
}

function checkPlayQuiz(quiz: TeamplayQuiz, seen: Set<FlawId>) {
  const state = quiz.state!;
  checkState(state);
  const level = state.table.level;
  const self = state.players.self.cards;
  const last = state.table.lastHand;
  const following = !!last && last.player !== 'self';
  const counts = { enemy1: state.players.enemy1.cardCount, teammate: state.players.teammate.cardCount, enemy2: state.players.enemy2.cardCount };

  quiz.optionPlays!.forEach((play, index) => {
    expect(play === null, quiz.options[index]).toBe(quiz.options[index] === PASS_OPTION);
    if (!play) return;
    const own = new Set(self.map((card) => card.id));
    expect(play.cards.every((card) => own.has(card.id)), '选项里的牌都在自己手里').toBe(true);
    expect(play.cards.length).toBeLessThan(self.length);
    const result = classifyHand(play.cards, level);
    expect(result.valid).toBe(true);
    if (following) expect(canBeat(play.pattern, last!.pattern!, level), quiz.options[index]).toBe(true);
  });

  const correct = quiz.optionPlays![quiz.correctIndex];
  const decision = decideAction(state, 'self');
  expect(correct ? ids(correct.cards) : null, '对的选项就是教练的那一手').toBe(decision.play ? ids(decision.play.cards) : null);
  expect(flawsOf(state, 'self', correct ?? undefined)).toEqual([]);
  quiz.optionPlays!.forEach((play, index) => {
    if (index === quiz.correctIndex) return;
    const found = flawsOf(state, 'self', play ?? undefined);
    expect(found.length, quiz.options[index]).toBeGreaterThan(0);
    found.forEach((flaw) => seen.add(flaw));
  });

  const wrong = quiz.optionPlays!.filter((_, index) => index !== quiz.correctIndex);
  const threat = last ? state.players[last.player as 'enemy1' | 'enemy2'].cardCount : 0;
  switch (quiz.band) {
    case 'split-wait':
      expect(threat).toBeGreaterThanOrEqual(10);
      expect(correct).toBeNull();
      for (const play of wrong) expect(isBombLike(play!.pattern) || extra(self, play!, level) >= 1).toBe(true);
      break;
    case 'split-stop':
      expect(threat).toBeLessThanOrEqual(2);
      expect(correct && !isBombLike(correct.pattern)).toBe(true);
      expect(wrong).toEqual([null]);
      break;
    case 'split-free':
      expect(threat).toBeGreaterThanOrEqual(3);
      expect(extra(self, correct!, level)).toBeLessThanOrEqual(0);
      for (const play of wrong) expect(play && extra(self, play, level) >= 1).toBe(true);
      break;
    case 'teammate-hold':
      expect(last!.player).toBe('teammate');
      expect(counts.enemy1).toBeGreaterThan(6);
      expect(correct).toBeNull();
      expect(wrong.every((play) => play !== null)).toBe(true);
      break;
    case 'teammate-gift': {
      expect(last).toBeNull();
      expect(counts.teammate).toBe(1);
      expect(correct!.pattern.type).toBe('single');
      const power = (play: Play) => rankPower(play.pattern.mainRank as CardRank, level);
      expect(power(correct!)).toBeLessThan(rankPower('A', level));
      for (const play of wrong) expect(play!.pattern.type !== 'single' || power(play!) >= rankPower('A', level)).toBe(true);
      break;
    }
    default:
      throw new Error(`出牌题不该有分段 ${quiz.band}`);
  }
  if (quiz.category === 'split') {
    const leader = last!.player;
    expect(['enemy1', 'enemy2']).toContain(leader);
  }
}

function checkReturnQuiz(quiz: TeamplayQuiz, seen: Set<FlawId>) {
  const hand = quiz.hand!;
  const level = quiz.level;
  expect(hand).toHaveLength(RETURN_HAND_SIZE);
  expect(new Set(hand.map((card) => card.id)).size).toBe(hand.length);
  const returnable = new Set(returnCandidates(hand, level).map((card) => card.id));
  const cards = quiz.optionCards!;
  for (const card of cards) expect(returnable.has(card.id), '选项都是能还的牌').toBe(true);
  const correct = cards[quiz.correctIndex];
  expect(correct.id).toBe(chooseReturnCard(hand, level).card.id);
  expect(isWildCard(correct, level)).toBe(false);
  const base = hands(hand, level);
  expect(hands(without(hand, [correct]), level), '对的那张是闲着的单张').toBe(base - 1);
  cards.forEach((card, index) => {
    if (index === quiz.correctIndex) return;
    const breaks = hands(without(hand, [card]), level) !== base - 1;
    const found = returnFlaws(hand, level, card);
    expect(found.length, quiz.options[index]).toBeGreaterThan(0);
    if (!isWildCard(card, level) && !breaks) expect(found, '手数没变时只能是拆了炸弹').toEqual(['breakForReturn']);
    found.forEach((flaw) => seen.add(flaw));
  });
  if (quiz.tier === 1) expect(cards.some((card) => isWildCard(card, level))).toBe(false);
}

describe('配合判断题', () => {
  const seen = new Set<FlawId>();
  const bands = new Set<string>();

  for (const category of TEAMPLAY_CATEGORIES) {
    for (const tier of QUIZ_TIERS) {
      it(`${category} · 第 ${tier} 档 ${COUNTS[category]} 道：局面合法、对的一手等于教练、错的都有不行的理由、对照表复算一致`, async () => {
        for (let seed = 1; seed <= COUNTS[category]; seed += 1) {
          if (seed % 20 === 0) await yieldToEventLoop();
          const quiz = generateTeamplayQuiz(seed, tier, category);
          expect(quiz.category).toBe(category);
          expect(new Set(quiz.options).size).toBe(quiz.options.length);
          expect(quiz.options.length).toBeGreaterThanOrEqual(2);
          expect(quiz.options.length).toBeLessThanOrEqual(tier === 1 ? 3 : 4);
          expect(quiz.correctIndex).toBeGreaterThanOrEqual(0);
          expect(quiz.explanation.startsWith('按教练思路：')).toBe(true);
          expect(quiz.takeaway).toBeTruthy();
          for (const text of [quiz.prompt, quiz.explanation, quiz.takeaway!, ...quiz.options]) {
            for (const banned of ['最优', '最佳', '保证', '必胜']) expect(text, banned).not.toContain(banned);
            expect(text.replaceAll('一种最少手数的分法', ''), text).not.toContain('最少手数');
          }
          bands.add(quiz.band);
          if (category === 'return') checkReturnQuiz(quiz, seen);
          else checkPlayQuiz(quiz, seen);
        }
      }, 300_000);
    }
  }

  it('每条“不行的理由”、每个分段都出现过', () => {
    expect([...seen].sort()).toEqual(['breakForReturn', 'extraHands', 'feedLast', 'giftTooBig', 'giftUnusable', 'giveWild', 'letThrough', 'pressPartner', 'wasteBomb']);
    expect([...bands].sort()).toEqual(['return', 'split-free', 'split-stop', 'split-wait', 'teammate-gift', 'teammate-hold']);
  });
});

describe('出题入口', () => {
  it('同一个种子出同一道题；不指定类别时由种子决定类别，经 generateQuiz 出的题也一样', () => {
    for (const tier of QUIZ_TIERS as readonly QuizTier[]) {
      for (let seed = 1; seed <= 30; seed += 1) {
        const a = generateTeamplayQuiz(seed, tier);
        const b = generateQuiz('teamplay', seed, tier) as TeamplayQuiz;
        expect(quizSignature(b)).toBe(quizSignature(a));
        expect(b.options).toEqual(a.options);
        expect(b.correctIndex).toBe(a.correctIndex);
      }
    }
  });

  it('不指定类别时三类都会出', () => {
    const categories = new Set(Array.from({ length: 60 }, (_, index) => generateTeamplayQuiz(index + 1, 2).category));
    expect([...categories].sort()).toEqual([...TEAMPLAY_CATEGORIES].sort());
  });

  it('还贡题一道在 200 毫秒内出好（测试机上；手机慢几倍也在 1 秒左右）', () => {
    const start = performance.now();
    for (let seed = 1; seed <= 20; seed += 1) generateTeamplayQuiz(seed, 3, 'return');
    expect((performance.now() - start) / 20).toBeLessThan(200);
  });
});
