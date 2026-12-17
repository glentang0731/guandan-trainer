import { beforeEach, describe, expect, it } from 'vitest';
import { returnCandidates } from './guandanMatch';
import { applyGameAction } from './guandanGame';
import type { GameAction } from './guandanGame';
import { canBeat, classifyHand, createDeck, getPreferredPattern, isWildCard, rankPower } from './guandanRules';
import { solveHand } from './handSolver';
import { yieldToEventLoop } from './selfPlay.checks/runPart';
import { generatePlays, playSignature } from './moveGenerator';
import type { Play } from './moveGenerator';
import { generateQuiz, quizSignature, QUIZ_TIERS } from './quiz';
import type { QuizTier } from './quiz';
import { chooseReturnCard, decideAction, evaluateSignaturePlays, isBombLike } from './tableAI';
import { flawsOf, returnFlaws, TEAMPLAY_CATEGORIES } from './teamplay';
import type { FlawId, TeamplayCategory } from './teamplay';
import { allowedFallbackBands, generateTeamplayQuiz, PASS_OPTION, RETURN_HAND_SIZE, TEAMPLAY_BAND_SINCE, TEAMPLAY_BANDS, teamplayCategoryOf } from './teamplayQuiz';
import type { TeamplayQuiz } from './teamplayQuiz';
import type { Card, CardRank } from '@/types/guandan';
import type { GameState, PlayerPosition } from '@/types/simulation';

/**
 * 对照表：不调用出题代码和 teamplay.ts 的判断，只用规则引擎和独立的最少手数求解器复算。
 * 题量：队友配合每档 1000 道；拆不拆、顶牌、接风每档 300 道、还贡每档 100 道（求解较慢，按设计文档允许的降量）。
 */
const COUNTS: Record<TeamplayCategory, number> = { teammate: 1000, split: 300, return: 100, block: 300, jiefeng: 300 };

beforeEach(yieldToEventLoop);
const SMALL_RANK = /^(10|[2-9])$/;

const ids = (cards: Card[]) => cards.map((card) => card.id).sort().join(',');
const hands = (cards: Card[], level: string) => (cards.length === 0 ? 0 : solveHand(cards, level).plays.length);
const without = (cards: Card[], used: Card[]) => {
  const gone = new Set(used.map((card) => card.id));
  return cards.filter((card) => !gone.has(card.id));
};
const extra = (cards: Card[], play: Play, level: string) => hands(without(cards, play.cards), level) + 1 - hands(cards, level);
const bombs = (cards: Card[], level: string) => solveHand(cards, level).plays.filter((play) => isBombLike(play.pattern)).length;

/** 穷举手里所有张数对得上的组合：能用普通牌压上一手的组合里，最少多出几手（没有能压的返回 Infinity）。 */
function exhaustiveLeastExtra(cards: Card[], last: Card[], level: string): number {
  const lastPattern = getPreferredPattern(classifyHand(last, level).patterns, level)!;
  const base = hands(cards, level);
  let best = Infinity;
  const pick = (start: number, chosen: Card[]) => {
    if (chosen.length === last.length) {
      const beats = classifyHand(chosen, level).patterns.some((pattern) => !isBombLike(pattern) && canBeat(pattern, lastPattern, level));
      if (beats) best = Math.min(best, hands(without(cards, chosen), level) + 1 - base);
      return;
    }
    for (let index = start; index <= cards.length - (last.length - chosen.length); index += 1) pick(index + 1, [...chosen, cards[index]]);
  };
  pick(0, []);
  return best;
}
const EXHAUSTIVE_PER_TIER = 40;

/** 按两副牌每个点数的张数数一数：手里以外的牌能不能组出压得住这一单张或对子的同牌型。 */
function outsideBeats(self: Card[], play: Play, level: string): boolean {
  const total = (rank: string) => (rank === 'JK' || rank === 'jk' ? 2 : 8);
  const left = (rank: string) => total(rank) - self.filter((card) => card.rank === rank).length;
  const wildsLeft = 2 - self.filter((card) => isWildCard(card, level)).length;
  const main = rankPower(play.pattern.mainRank as CardRank, level);
  const ranks = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', 'jk', 'JK'].filter((rank) => rankPower(rank as CardRank, level) > main);
  if (play.pattern.type === 'single') return ranks.some((rank) => left(rank) > 0);
  return ranks.some((rank) => (rank === 'JK' || rank === 'jk' || rank === level
    ? left(rank) >= 2
    : left(rank) >= 1 && left(rank) + wildsLeft >= 2));
}

function checkState(state: GameState) {
  const all = Object.values(state.players).flatMap((player) => player.cards);
  for (const player of Object.values(state.players)) expect(player.cardCount).toBe(player.cards.length);
  const table = state.table.lastHand?.cards ?? [];
  const every = [...all, ...table];
  expect(new Set(every.map((card) => card.id)).size, '实体牌 ID 不重复').toBe(every.length);
  expect(every.length).toBeLessThanOrEqual(108);
  expect(state.table.currentPlayer).toBe('self');
}

function checkPlayQuiz(quiz: TeamplayQuiz, seen: Set<FlawId>, exhaustive: { wait: number; free: number }) {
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
    const line = quiz.explanation.split('\n').find((text) => text.startsWith(`「${quiz.options[index]}」`));
    if (play && line?.includes('多出')) expect(line, '解析里多出的手数就是这个选项本身的').toContain(`多出 ${extra(self, play, level)} 手`);
  });

  const wrong = quiz.optionPlays!.filter((_, index) => index !== quiz.correctIndex);
  const threat = last ? state.players[last.player as 'enemy1' | 'enemy2'].cardCount : 0;
  switch (quiz.band) {
    case 'split-wait':
      expect(threat).toBeGreaterThanOrEqual(10);
      expect(correct).toBeNull();
      for (const play of wrong) expect(isBombLike(play!.pattern) || extra(self, play!, level) >= 1).toBe(true);
      if (exhaustive.wait > 0) {
        exhaustive.wait -= 1;
        expect(exhaustiveLeastExtra(self, last!.cards, level), '任何普通牌的压法都要多出手数').toBeGreaterThanOrEqual(1);
      }
      break;
    case 'split-stop':
      expect(threat).toBeLessThanOrEqual(2);
      expect(last!.player, '你是最后一个能拦的').toBe('enemy1');
      expect(correct && !isBombLike(correct.pattern)).toBe(true);
      expect(wrong).toEqual([null]);
      break;
    case 'split-free':
      expect(threat).toBeGreaterThanOrEqual(3);
      expect(extra(self, correct!, level)).toBeLessThanOrEqual(0);
      expect(bombs(without(self, correct!.cards), level), '对的那一手不拆炸弹').toBeGreaterThanOrEqual(bombs(self, level));
      for (const play of wrong) expect(play && extra(self, play, level) >= 1).toBe(true);
      if (exhaustive.free > 0) {
        exhaustive.free -= 1;
        for (const play of wrong) {
          const sameStrength = (cards: Card[]) => classifyHand(cards, level).patterns.some((pattern) => playSignature(pattern) === playSignature(play!.pattern));
          let best = Infinity;
          const pick = (start: number, chosen: Card[]) => {
            if (chosen.length === play!.cards.length) {
              if (sameStrength(chosen)) best = Math.min(best, extra(self, { cards: chosen, pattern: play!.pattern }, level));
              return;
            }
            for (let index = start; index <= self.length - (play!.cards.length - chosen.length); index += 1) pick(index + 1, [...chosen, self[index]]);
          };
          pick(0, []);
          expect(best, `${quiz.options[quiz.optionPlays!.indexOf(play)]} 换哪种组法都要多出手数`).toBeGreaterThanOrEqual(1);
        }
      }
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
    case 'teammate-gift-pair': {
      expect(last).toBeNull();
      expect(counts.teammate).toBe(2);
      expect(counts.enemy1).toBeGreaterThan(2);
      expect(counts.enemy2).toBeGreaterThan(2);
      expect(correct!.pattern.type).toBe('pair');
      const power = (play: Play) => rankPower(play.pattern.mainRank as CardRank, level);
      expect(power(correct!)).toBeLessThan(rankPower('A', level));
      expect(bombs(without(self, correct!.cards), level), '送对子不拆炸弹').toBeGreaterThanOrEqual(bombs(self, level));
      // 断言送的是不拆规划炸弹、不用逢人配硬凑的最小小对子
      const plan = solveHand(self, level).plays;
      const baseBombs = plan.filter((item) => isBombLike(item.pattern)).length;
      const bombCardIds = new Set(plan.filter((item) => isBombLike(item.pattern)).flatMap((item) => item.cards.map((card) => card.id)));
      const smallerNaturalPairs = self.filter((card) => !bombCardIds.has(card.id) && !isWildCard(card, level) && card.suit !== null)
        .reduce((map, card) => map.set(card.rank, [...(map.get(card.rank) ?? []), card]), new Map<string, Card[]>());
      for (const [rank, cardsOfRank] of smallerNaturalPairs) {
        if (cardsOfRank.length < 2) continue;
        if (rankPower(rank as CardRank, level) >= power(correct!)) continue;
        const pairCards = cardsOfRank.slice(0, 2);
        expect(bombs(without(self, pairCards), level), `有更小且不拆炸弹的对 ${rank} 没送`).toBeLessThan(baseBombs);
      }
      for (const play of wrong) expect(play!.cards.length >= 3 || (play!.pattern.type === 'pair' && power(play!) >= rankPower('A', level))).toBe(true);
      break;
    }
    case 'block': {
      const power = (play: Play) => rankPower(play.pattern.mainRank as CardRank, level);
      const aPower = rankPower('A', level);
      const type = last!.pattern!.type;
      expect(last!.player, '上家出的').toBe('enemy2');
      expect(['single', 'pair']).toContain(type);
      expect(last!.cards.every((card) => SMALL_RANK.test(card.rank) && card.rank !== level), '2–10 的小牌，不是级牌').toBe(true);
      expect(counts.enemy1, '下家快出完').toBeLessThanOrEqual(5);
      expect(counts.enemy1, '下家张数够接这一手').toBeGreaterThanOrEqual(last!.cards.length);
      expect(counts.teammate, '队友不是只剩 1、2 张').toBeGreaterThanOrEqual(3);
      expect(correct!.pattern.type).toBe(type);
      expect(power(correct!), '用 A 以上顶').toBeGreaterThanOrEqual(aPower);
      expect(correct!.cards.some((card) => isWildCard(card, level)), '不用逢人配').toBe(false);
      expect(bombs(without(self, correct!.cards), level), '不拆炸弹').toBeGreaterThanOrEqual(bombs(self, level));
      expect(extra(self, correct!, level), '拆普通组合最多多出 1 手').toBeLessThanOrEqual(1);
      const bombIds = new Set(solveHand(self, level).plays.filter((play) => isBombLike(play.pattern)).flatMap((play) => play.cards.map((card) => card.id)));
      expect(correct!.cards.some((card) => bombIds.has(card.id)), '不动组好的炸弹').toBe(false);
      const correctCost = extra(self, correct!, level);
      const pick = (start: number, chosen: Card[]) => {
        if (chosen.length === last!.cards.length) {
          const pattern = classifyHand(chosen, level).patterns.find((item) => item.type === type);
          if (!pattern || rankPower(pattern.mainRank as CardRank, level) < aPower) return;
          const cost = extra(self, { cards: chosen, pattern }, level);
          if (cost > 1 || bombs(without(self, chosen), level) < bombs(self, level)) return;
          const better = cost < correctCost || (cost === correctCost && rankPower(pattern.mainRank as CardRank, level) < power(correct!));
          expect(better, `${chosen.map((card) => card.id).join(',')} 比教练的顶法拆得少，或拆得一样多但更小`).toBe(false);
          return;
        }
        for (let index = start; index < self.length; index += 1) {
          const card = self[index];
          if (!isWildCard(card, level) && !bombIds.has(card.id)) pick(index + 1, [...chosen, card]);
        }
      };
      pick(0, []);
      for (const play of wrong) {
        if (play === null) expect(counts.enemy1, '“过”只在下家剩 1、2 张时放进选项').toBeLessThanOrEqual(2);
        else {
          expect(play.pattern.type).toBe(type);
          expect(power(play), '错的是小牌跟').toBeLessThan(aPower);
        }
      }
      break;
    }
    case 'jiefeng': {
      expect(last).toBeNull();
      expect(state.players.teammate.isOut, '队友已出完').toBe(true);
      expect(state.table.lastValidPlayer, '上一手是队友出的').toBe('teammate');
      expect(correct!.cards.length).toBeLessThan(self.length);
      {
        const used = new Set(Object.values(state.players).flatMap((player) => player.cards.map((card) => card.id)));
        const lastCard = createDeck().find((card) => !used.has(card.id))!;
        let replay: GameState = {
          ...state,
          players: { ...state.players, teammate: { ...state.players.teammate, cards: [lastCard], cardCount: 1, isOut: false } },
          table: { ...state.table, currentPlayer: 'teammate', lastHand: null, lastValidPlayer: null, roundStarter: 'teammate', passCount: 0 },
          history: [],
        };
        const steps: [PlayerPosition, GameAction][] = [
          ['teammate', { type: 'play', cardIds: [lastCard.id!] }], ['enemy2', { type: 'pass' }], ['self', { type: 'pass' }], ['enemy1', { type: 'pass' }],
        ];
        for (const [seat, action] of steps) {
          const result = applyGameAction(replay, seat, action);
          expect(result.valid, `${seat} ${action.type}`).toBe(true);
          replay = result.state;
        }
        expect(replay.table, '状态机走到的就是题目局面').toMatchObject({ currentPlayer: 'self', lastHand: null, lastValidPlayer: 'teammate' });
        expect(replay.players.teammate.isOut).toBe(true);
        expect(applyGameAction(replay, 'self', decision.action).valid, '对的那一手可以接风领出').toBe(true);
      }
      expect(counts.enemy2, '上家不急，只看下家').toBeGreaterThanOrEqual(3);
      const urgent = counts.enemy1 <= 2;
      const fed = (play: Play) => (play.pattern.type === 'single' && counts.enemy1 === 1) || (play.pattern.type === 'pair' && counts.enemy1 === 2);
      const early = (play: Play) => isBombLike(play.pattern) && hands(self, level) >= 4 && !urgent;
      if (fed(correct!)) expect(outsideBeats(self, correct!, level), '对的那一手下家压不住').toBe(false);
      if (!urgent) expect(extra(self, correct!, level), '对的那一手不多出手数').toBeLessThanOrEqual(0);
      expect(early(correct!), '对的那一手不是早用的炸弹').toBe(false);
      for (const play of wrong) {
        const reasons = [!urgent && extra(self, play!, level) >= 1, early(play!), fed(play!) && outsideBeats(self, play!, level)];
        expect(reasons.some(Boolean), `${quiz.options[quiz.optionPlays!.indexOf(play)]} 独立复算也有不行的理由`).toBe(true);
        const bigJokers = !!play && (play.pattern.type === 'single' || play.pattern.type === 'pair') && play.cards.every((card) => card.rank === 'JK');
        if (bigJokers) expect(flawsOf(state, 'self', play), '大王单张、对大王没人压得住').not.toContain('feedLast');
        if (play && isBombLike(play.pattern) && flawsOf(state, 'self', play).includes('wasteBomb')) {
          expect(hands(self, level), '组好的牌还有 4 手以上才算炸弹用早了').toBeGreaterThanOrEqual(4);
          expect(Math.min(counts.enemy1, counts.enemy2), '对手不急').toBeGreaterThan(2);
        }
      }
      break;
    }
    default:
      throw new Error(`出牌题不该有分段 ${quiz.band}`);
  }
  if (quiz.category === 'split') {
    const leader = last!.player;
    expect(['enemy1', 'enemy2']).toContain(leader);
    expect(quiz.explanation, '拆不拆的题不是顶牌局面').not.toMatch(/顶住|走小牌的口子/);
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
  expect(quiz.explanation, '教练理由与要点一致：还的是闲着的单张').toContain('在不拆组合的 2–10 单张里挑最小的一张');
  cards.forEach((card, index) => {
    if (index === quiz.correctIndex) return;
    const breaks = hands(without(hand, [card]), level) !== base - 1;
    const found = returnFlaws(hand, level, card);
    expect(found.length, quiz.options[index]).toBeGreaterThan(0);
    if (!isWildCard(card, level) && !breaks) {
      expect(found, '手数照样少一手时只能是拆了炸弹').toEqual(['breakForReturn']);
      expect(bombs(without(hand, [card]), level), '独立求解：炸弹真的少了').toBeLessThan(bombs(hand, level));
    }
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
        const exhaustive = { wait: EXHAUSTIVE_PER_TIER, free: EXHAUSTIVE_PER_TIER };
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
          else checkPlayQuiz(quiz, seen, exhaustive);
        }
      }, 300_000);
    }
  }

  it('每条“不行的理由”、每个分段都出现过', () => {
    expect([...seen].sort()).toEqual(['breakForReturn', 'extraHands', 'feedLast', 'giftTooBig', 'giftUnusable', 'giveWild', 'letThrough', 'pressPartner', 'tooSmallBlock', 'wasteBomb']);
    expect([...bands].sort()).toEqual(['block', 'jiefeng', 'return', 'split-free', 'split-stop', 'split-wait', 'teammate-gift', 'teammate-gift-pair', 'teammate-hold']);
  });

  it('拆牌题解析不自相矛盾：三档各 600 道及固定种子 32/19/26/57/115/401/521 不误写“只有炸弹能压”且教练理由与选项多出手数一致', async () => {
    let checkedAny = 0;
    let easyBreakBombHits = 0;
    let coachExtraChecked = 0;
    const checkSplit = (quiz: TeamplayQuiz) => {
      checkedAny += 1;
      const state = quiz.state!;
      const hand = state.players.self.cards;
      const level = state.table.level;
      const prev = state.table.lastHand!.pattern!;
      expect(quiz.explanation).not.toContain('都要拆炸弹');
      if (quiz.explanation.includes('只有炸弹能压')) {
        const normalBeats = generatePlays(hand, level, prev).filter((item) => !isBombLike(item.pattern));
        expect(normalBeats, `t${quiz.tier} s${quiz.seed} 存在普通合法压法却写只有炸弹能压`).toEqual([]);
      }
      if (quiz.explanation.includes('容易拆炸弹')) {
        easyBreakBombHits += 1;
        const plan = solveHand(hand, level).plays;
        const bombIds = new Set(plan.filter((item) => isBombLike(item.pattern)).flatMap((item) => item.cards.map((card) => card.id)));
        const nonBomb = hand.filter((card) => !bombIds.has(card.id));
        const nonBombBeats = generatePlays(nonBomb, level, prev).filter((item) => !isBombLike(item.pattern));
        expect(nonBombBeats, `t${quiz.tier} s${quiz.seed} 存在不动规划炸弹的普通压法却说拆炸弹`).toEqual([]);
      }
      // R6：核对教练理由里的“能用 X 压，但要拆开手里组好的牌，会多出 N 手”与选项解析里同一牌型的“要多出 M 手”严格一致
      const coachMatch = quiz.explanation.match(/能用 (.+?) 压，但要拆开手里组好的牌，会多出 (\d+) 手/);
      if (coachMatch) {
        const [, coachDesc, coachExtra] = coachMatch;
        const lines = quiz.explanation.split('\n').slice(1);
        for (const line of lines) {
          const optMatch = line.match(/「用 (.+?) 压」不行：.+?要多出 (\d+) 手/);
          if (!optMatch) continue;
          const [, optLabel, optExtra] = optMatch;
          const cleanOpt = optLabel.replace(/（级牌）/g, '').replace(/（逢人配[^）]*）/g, '');
          const sameLead = cleanOpt === coachDesc || (coachDesc.startsWith('三带二（') && cleanOpt.startsWith(coachDesc.slice(0, -1)));
          if (sameLead) {
            coachExtraChecked += 1;
            expect(optExtra, `t${quiz.tier} s${quiz.seed} 教练写多出 ${coachExtra} 手，选项写多出 ${optExtra} 手：${line}`).toBe(coachExtra);
          }
        }
      }
    };
    for (const [seed, tier] of [[32, 1], [19, 2], [26, 3], [57, 3], [115, 3], [401, 3], [480, 3], [521, 3]] as const) {
      checkSplit(generateTeamplayQuiz(seed, tier, 'split'));
    }
    // R7 固定回归：split 480/3 三张 J 带对 6（♥6♣6）应找到保炸弹且多出 2 手的组法，且与手牌顺序无关
    const q480 = generateTeamplayQuiz(480, 3, 'split');
    const s480 = q480.state!;
    const jFullHouse = generatePlays(s480.players.self.cards, s480.table.level, s480.table.lastHand!.pattern!)
      .find((item) => item.pattern.type === 'tripleWithPair' && item.pattern.mainRank === 'J');
    if (jFullHouse) {
      const fwd = evaluateSignaturePlays(s480.players.self.cards, jFullHouse, s480.table.level);
      const rev = evaluateSignaturePlays([...s480.players.self.cards].reverse(), jFullHouse, s480.table.level);
      expect(fwd.bestSafe?.extra).toBe(2);
      expect(rev.bestSafe?.extra).toBe(2);
    }
    for (const tier of QUIZ_TIERS) {
      for (let seed = 0; seed < 600; seed += 1) {
        if (seed % 50 === 0) await yieldToEventLoop();
        checkSplit(generateTeamplayQuiz(seed, tier, 'split'));
      }
    }
    expect(checkedAny).toBe(1808);
    expect(easyBreakBombHits, '拆炸弹文案分支实际命中').toBeGreaterThan(0);
    expect(coachExtraChecked, '同牌型手数一致性实际命中').toBeGreaterThan(50);
  }, 180_000);

  it('R3 强制回退不越级：首选分段的版本门槛封顶，低版本分段回退列表绝不包含更高版本分段', () => {
    for (const tier of QUIZ_TIERS) {
      for (const bands of Object.values(TEAMPLAY_BANDS).map((byTier) => byTier[tier])) {
        for (const first of bands) {
          const order = allowedFallbackBands(bands, first);
          expect(order[0]).toBe(first);
          for (const candidate of order) {
            expect(TEAMPLAY_BAND_SINCE[candidate]).toBeLessThanOrEqual(TEAMPLAY_BAND_SINCE[first]);
          }
        }
      }
    }
    expect(allowedFallbackBands(TEAMPLAY_BANDS.teammate[1], 'teammate-hold')).not.toContain('teammate-gift-pair');
    expect(allowedFallbackBands(TEAMPLAY_BANDS.teammate[1], 'teammate-gift')).not.toContain('teammate-gift-pair');
  });
});

describe('出题入口', () => {
  it('同一个种子出同一道题；不指定类别时由种子决定类别，经 generateQuiz 出的题也一样', async () => {
    for (const tier of QUIZ_TIERS as readonly QuizTier[]) {
      for (let seed = 1; seed <= 30; seed += 1) {
        if (seed % 10 === 0) await yieldToEventLoop();
        const a = generateTeamplayQuiz(seed, tier);
        const b = generateQuiz('teamplay', seed, tier) as TeamplayQuiz;
        expect(quizSignature(b)).toBe(quizSignature(a));
        expect(b.options).toEqual(a.options);
        expect(b.correctIndex).toBe(a.correctIndex);
      }
    }
  }, 180_000);

  it('不指定类别时五类都会出', () => {
    const categories = new Set(Array.from({ length: 60 }, (_, index) => generateTeamplayQuiz(index + 1, 2).category));
    expect([...categories].sort()).toEqual([...TEAMPLAY_CATEGORIES].sort());
  });

  it('指定类别时，种子本来就出这一类的话出的是同一道题（练习页和每日训练、复习一致）', async () => {
    for (const tier of QUIZ_TIERS) {
      for (let seed = 1; seed <= 30; seed += 1) {
        if (seed % 10 === 0) await yieldToEventLoop();
        const plain = generateTeamplayQuiz(seed, tier);
        expect(plain.category).toBe(teamplayCategoryOf(seed, tier));
        expect(quizSignature(generateTeamplayQuiz(seed, tier, plain.category))).toBe(quizSignature(plain));
      }
    }
  }, 180_000);

  it('还贡题平均 100 毫秒、最慢一道 600 毫秒内出好（测试机上；CI 同时跑自动对打，只要求每道 8 秒内）', async () => {
    let total = 0;
    let slowest = 0;
    for (let seed = 1; seed <= 40; seed += 1) {
      if (seed % 10 === 0) await yieldToEventLoop();
      for (const tier of QUIZ_TIERS) {
        const start = performance.now();
        generateTeamplayQuiz(seed, tier, 'return');
        const ms = performance.now() - start;
        total += ms;
        slowest = Math.max(slowest, ms);
      }
    }
    const busy = process.env.CI === 'true';
    expect(total / 120).toBeLessThan(busy ? 2000 : 100);
    expect(slowest).toBeLessThan(busy ? 8000 : 600);
  }, 180_000);
});
