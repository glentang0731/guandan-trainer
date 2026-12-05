import { describe, expect, it } from 'vitest';
import type { Card } from '@/types/guandan';
import type { PlayerPosition } from '@/types/simulation';
import { createTableGame, dealBySeed, openingState } from './guandanGame';
import { replayDeal } from './tableCoach';
import type { DealResult } from './guandanGame';
import { selfPlayMatch } from './selfPlay';
import { chooseReturnCard, chooseTributeCard, planHand } from './tableAI';
import {
  advanceMatch,
  completeTribute,
  expectedReturns,
  matchLevel,
  moveCards,
  newMatch,
  planTribute,
  returnCandidates,
  settleDeal,
  tributeCandidates,
  upperOf,
  validateReturn,
} from './guandanMatch';

function card(rank: string, suit: Card['suit'], id: string): Card {
  return { rank, suit, id };
}

function result(order: PlayerPosition[]): DealResult {
  const winners = order[0] === 'self' || order[0] === 'teammate' ? 'us' : 'them';
  const partner = { self: 'teammate', teammate: 'self', enemy1: 'enemy2', enemy2: 'enemy1' }[order[0]] as PlayerPosition;
  const partnerFinish = (order.indexOf(partner) + 1 || 4) as 2 | 3 | 4;
  return { order, winners, partnerFinish, summary: '' };
}

const filler = (prefix: string) => [card('3', 'clubs', `${prefix}-3`), card('4', 'clubs', `${prefix}-4`)];

function hands(overrides: Partial<Record<PlayerPosition, Card[]>>): Record<PlayerPosition, Card[]> {
  return {
    self: overrides.self ?? filler('s'),
    enemy1: overrides.enemy1 ?? filler('e1'),
    teammate: overrides.teammate ?? filler('t'),
    enemy2: overrides.enemy2 ?? filler('e2'),
  };
}

describe('升级结算', () => {
  it('队友二游、三游、末游分别升 3、2、1 级，只动赢家的级', () => {
    const levels = { us: '5', them: '9' } as const;
    expect(settleDeal(levels, 'us', result(['self', 'teammate'])).levels).toEqual({ us: '8', them: '9' });
    expect(settleDeal(levels, 'us', result(['teammate', 'enemy1', 'self', 'enemy2'])).levels).toEqual({ us: '7', them: '9' });
    const third = settleDeal(levels, 'us', result(['self', 'enemy1', 'enemy2', 'teammate']));
    expect(third.levels).toEqual({ us: '6', them: '9' });
    expect(third.steps).toBe(1);
    const them = settleDeal(levels, 'us', result(['enemy2', 'self', 'enemy1', 'teammate']));
    expect(them).toMatchObject({ winners: 'them', levels: { us: '5', them: 'J' }, nextLevel: 'J', passedA: false });
    expect(them.text).toBe('对手拿到头游、搭档三游，升 2 级：9 → J，下一副打 J。');
  });

  it('升级到 A 为止，不越过 A', () => {
    const settled = settleDeal({ us: 'Q', them: '2' }, 'us', result(['self', 'teammate']));
    expect(settled.levels.us).toBe('A');
    expect(settled.passedA).toBe(false);
    expect(settled.text).toContain('Q → A（升到 A 为止）');
  });

  it('打自己的 A：上游且队友不是末游才过 A', () => {
    const levels = { us: 'A', them: '7' } as const;
    expect(settleDeal(levels, 'us', result(['self', 'teammate'])).passedA).toBe(true);
    expect(settleDeal(levels, 'us', result(['self', 'enemy1', 'teammate', 'enemy2'])).passedA).toBe(true);
    const failed = settleDeal(levels, 'us', result(['self', 'enemy1', 'enemy2', 'teammate']));
    expect(failed).toMatchObject({ passedA: false, levels: { us: 'A', them: '7' }, nextLevel: 'A' });
    expect(failed.text).toContain('队友是末游，没过 A');
  });

  it('已到 A 的一队在对手的级上赢了不算过 A，下一副打自己的 A', () => {
    const settled = settleDeal({ us: 'A', them: '7' }, 'them', result(['teammate', 'self']));
    expect(settled).toMatchObject({ passedA: false, levels: { us: 'A', them: '7' }, nextLevel: 'A' });
    expect(settled.text).toContain('打的是对手的级，赢了也不算过 A');
  });
});

describe('进贡', () => {
  it('上家是出牌顺序的前一家', () => {
    expect(upperOf('self')).toBe('enemy2');
    expect(upperOf('enemy1')).toBe('self');
    expect(upperOf('teammate')).toBe('enemy1');
    expect(upperOf('enemy2')).toBe('teammate');
  });

  it('贡牌是红桃级牌以外最大的牌，级牌大过 A', () => {
    const hand = [card('7', 'hearts', 'h7'), card('A', 'spades', 'sA'), card('7', 'clubs', 'c7'), card('7', 'spades', 's7')];
    expect(tributeCandidates(hand, '7').map((item) => item.id)).toEqual(['c7', 's7']);
    expect(tributeCandidates([card('7', 'hearts', 'h7'), card('K', 'clubs', 'cK')], '7').map((item) => item.id)).toEqual(['cK']);
    expect(tributeCandidates([card('jk', null, 'small'), card('7', 'clubs', 'c7')], '7').map((item) => item.id)).toEqual(['small']);
  });

  it('单贡：末游交给头游，末游先出', () => {
    const plan = planTribute(result(['self', 'enemy1', 'teammate', 'enemy2']), hands({
      enemy2: [card('JK', null, 'big'), card('A', 'clubs', 'cA'), card('3', 'clubs', 'c3')],
    }), '5');
    expect(plan.kind).toBe('single');
    expect(plan.tributes).toEqual([{ from: 'enemy2', to: 'self', card: card('JK', null, 'big') }]);
    expect(plan.leader).toBe('enemy2');
    expect(plan.text).toBe('上家上一副末游，把最大的 大王 进贡给你；还贡后上家先出。');
  });

  it('单贡时末游一人两张大王就抗贡，头游先出', () => {
    const plan = planTribute(result(['enemy1', 'self', 'enemy2', 'teammate']), hands({
      teammate: [card('JK', null, 'big-0'), card('JK', null, 'big-1'), card('3', 'clubs', 'c3')],
    }), '5');
    expect(plan).toMatchObject({ kind: 'anti', tributes: [], leader: 'enemy1' });
  });

  it('双下：两人合计两张大王（一人一张）也抗贡', () => {
    const plan = planTribute(result(['self', 'teammate']), hands({
      enemy1: [card('JK', null, 'big-0'), card('3', 'clubs', 'c3')],
      enemy2: [card('JK', null, 'big-1'), card('4', 'clubs', 'c4')],
    }), '5');
    expect(plan).toMatchObject({ kind: 'anti', tributes: [], leader: 'self' });
  });

  it('双贡：大的给头游、小的给二游，交给头游的人先出', () => {
    const plan = planTribute(result(['teammate', 'self']), hands({
      enemy1: [card('A', 'clubs', 'cA'), card('3', 'clubs', 'c3')],
      enemy2: [card('JK', null, 'big'), card('4', 'clubs', 'c4')],
    }), '5');
    expect(plan.kind).toBe('double');
    expect(plan.tributes).toEqual([
      { from: 'enemy2', to: 'teammate', card: card('JK', null, 'big') },
      { from: 'enemy1', to: 'self', card: card('A', 'clubs', 'cA') },
    ]);
    expect(plan.leader).toBe('enemy2');
  });

  it('双贡两张一样大：各自交给自己的上家', () => {
    const plan = planTribute(result(['teammate', 'self']), hands({
      enemy1: [card('A', 'clubs', 'cA'), card('3', 'clubs', 'c3')],
      enemy2: [card('A', 'spades', 'sA'), card('4', 'clubs', 'c4')],
    }), '5');
    expect(plan.tributes).toEqual([
      { from: 'enemy1', to: 'self', card: card('A', 'clubs', 'cA') },
      { from: 'enemy2', to: 'teammate', card: card('A', 'spades', 'sA') },
    ]);
    expect(plan.leader).toBe('enemy2');
    expect(plan.text).toContain('两张一样大（A），各自交给自己的上家');
  });

  it('只有一人有一张大王时照常双贡', () => {
    const plan = planTribute(result(['enemy1', 'enemy2']), hands({
      self: [card('JK', null, 'big'), card('3', 'clubs', 'c3')],
      teammate: [card('K', 'clubs', 'cK')],
    }), '5');
    expect(plan.kind).toBe('double');
    expect(plan.tributes.map((item) => [item.from, item.to])).toEqual([['self', 'enemy1'], ['teammate', 'enemy2']]);
    expect(plan.leader).toBe('self');
  });

  it('一样大的牌之间由 pick 挑', () => {
    const plan = planTribute(result(['self', 'enemy1', 'teammate', 'enemy2']), hands({
      enemy2: [card('A', 'clubs', 'cA'), card('A', 'spades', 'sA')],
    }), '5', (_giver, candidates) => candidates[1]);
    expect(plan.tributes[0].card.id).toBe('sA');
  });
});

describe('还贡', () => {
  it('2–10 都能还，级牌和红桃级牌按牌面点数也能还', () => {
    const hand = [card('5', 'hearts', 'h5'), card('5', 'clubs', 'c5'), card('10', 'clubs', 'c10'), card('J', 'clubs', 'cJ'), card('JK', null, 'big')];
    expect(returnCandidates(hand, '5').map((item) => item.id)).toEqual(['h5', 'c5', 'c10']);
    expect(validateReturn(hand, 'h5', '5')).toEqual({ valid: true });
    expect(validateReturn(hand, 'cJ', '5')).toEqual({ valid: false, reason: '还贡要还一张 2–10 的牌' });
    expect(validateReturn(hand, 'nope', '5')).toEqual({ valid: false, reason: '这张牌不在你手里' });
  });

  it('没有 2–10 时还单张牌力最小的牌（级牌不算小）', () => {
    const hand = [card('J', 'clubs', 'cJ'), card('Q', 'clubs', 'cQ'), card('Q', 'spades', 'sQ'), card('K', 'clubs', 'cK')];
    expect(returnCandidates(hand, 'J').map((item) => item.id)).toEqual(['cQ', 'sQ']);
    expect(validateReturn(hand, 'cK', 'J')).toEqual({ valid: false, reason: '手里没有 2–10 的牌，要还最小的一张' });
    expect(returnCandidates(hand, '5').map((item) => item.id)).toEqual(['cJ']);
  });
});

describe('整局推进', () => {
  it('第一副打 2；之后打赢家的级；过 A 后整局结束，不能再推进', () => {
    let match = newMatch();
    expect(matchLevel(match)).toBe('2');
    ({ match } = advanceMatch(match, result(['enemy1', 'enemy2'])));
    expect(match).toMatchObject({ levels: { us: '2', them: '5' }, playedFor: 'them', dealNumber: 2, winner: null });
    expect(matchLevel(match)).toBe('5');
    ({ match } = advanceMatch(match, result(['self', 'enemy1', 'teammate', 'enemy2'])));
    expect(matchLevel(match)).toBe('4');
    match = { ...match, levels: { us: 'A', them: '5' }, playedFor: 'us' };
    const done = advanceMatch(match, result(['teammate', 'enemy2', 'self', 'enemy1']));
    expect(done.match.winner).toBe('us');
    expect(done.settlement.passedA).toBe(true);
    expect(() => advanceMatch(done.match, result(['self', 'teammate']))).toThrow('整局已经结束');
  });

  it('还贡按方向和规则校验，校验不过就拒绝', () => {
    const dealt = hands({
      enemy2: [card('JK', null, 'big'), card('9', 'clubs', 'c9')],
      self: [card('K', 'clubs', 'cK'), card('6', 'clubs', 'c6')],
    });
    const plan = planTribute(result(['self', 'enemy1', 'teammate', 'enemy2']), dealt, '5');
    expect(expectedReturns(plan)).toEqual([{ from: 'self', to: 'enemy2' }]);
    const after = completeTribute(dealt, plan, [{ from: 'self', to: 'enemy2', card: card('6', 'clubs', 'c6') }], '5');
    expect(after.self.map((item) => item.id)).toEqual(['cK', 'big']);
    expect(after.enemy2.map((item) => item.id)).toEqual(['c9', 'c6']);
    expect(() => completeTribute(dealt, plan, [{ from: 'self', to: 'enemy2', card: card('K', 'clubs', 'cK') }], '5')).toThrow('还贡要还一张 2–10 的牌');
    expect(() => completeTribute(dealt, plan, [{ from: 'teammate', to: 'enemy2', card: card('3', 'clubs', 't-3') }], '5')).toThrow('还贡的人或方向不对');
    expect(() => completeTribute(dealt, plan, [], '5')).toThrow('还贡的人或方向不对');
  });
});

describe('审查补充的边界', () => {
  it('单贡末游只有一张大王不抗贡；双下时两张大王在同一人手里也抗贡', () => {
    const single = planTribute(result(['self', 'enemy1', 'teammate', 'enemy2']), hands({
      enemy2: [card('JK', null, 'big'), card('3', 'clubs', 'c3')],
      enemy1: [card('JK', null, 'big-1')],
    }), '5');
    expect(single.kind).toBe('single');
    const double = planTribute(result(['self', 'teammate']), hands({
      enemy2: [card('JK', null, 'big-0'), card('JK', null, 'big-1'), card('3', 'clubs', 'c3')],
    }), '5');
    expect(double).toMatchObject({ kind: 'anti', leader: 'self' });
    expect(expectedReturns(double)).toEqual([]);
    expect(completeTribute(hands({}), double, [], '5')).toEqual(hands({}));
  });

  it('双贡两人各还一张给向自己进贡的人', () => {
    const dealt = hands({
      enemy1: [card('A', 'clubs', 'cA'), card('3', 'clubs', 'e1-3')],
      enemy2: [card('JK', null, 'big'), card('4', 'clubs', 'e2-4')],
      self: [card('9', 'clubs', 's9'), card('K', 'clubs', 'sK')],
      teammate: [card('8', 'clubs', 't8'), card('Q', 'clubs', 'tQ')],
    });
    const plan = planTribute(result(['teammate', 'self']), dealt, '5');
    expect(expectedReturns(plan)).toEqual([{ from: 'teammate', to: 'enemy2' }, { from: 'self', to: 'enemy1' }]);
    const after = completeTribute(dealt, plan, [
      { from: 'self', to: 'enemy1', card: card('9', 'clubs', 's9') },
      { from: 'teammate', to: 'enemy2', card: card('8', 'clubs', 't8') },
    ], '5');
    expect(after.teammate.map((item) => item.id)).toEqual(['tQ', 'big']);
    expect(after.self.map((item) => item.id)).toEqual(['sK', 'cA']);
    expect(after.enemy1.map((item) => item.id)).toEqual(['e1-3', 's9']);
    expect(after.enemy2.map((item) => item.id)).toEqual(['e2-4', 't8']);
  });

  it('收贡者手里只有刚收到的那张是 2–10 时，就还它', () => {
    const dealt = hands({
      enemy2: [card('9', 'clubs', 'c9'), card('8', 'clubs', 'c8')],
      self: [card('J', 'clubs', 'sJ'), card('K', 'clubs', 'sK')],
    });
    const plan = planTribute(result(['self', 'enemy1', 'teammate', 'enemy2']), dealt, '5');
    expect(plan.tributes[0].card.id).toBe('c9');
    const after = completeTribute(dealt, plan, [{ from: 'self', to: 'enemy2', card: card('9', 'clubs', 'c9') }], '5');
    expect(after.self.map((item) => item.id)).toEqual(['sJ', 'sK']);
    expect(() => completeTribute(dealt, plan, [{ from: 'self', to: 'enemy2', card: card('J', 'clubs', 'sJ') }], '5')).toThrow('还贡要还一张 2–10 的牌');
  });

  it('交的贡牌不是最大的就拒绝', () => {
    const dealt = hands({ enemy2: [card('A', 'clubs', 'cA'), card('3', 'clubs', 'c3'), card('5', 'hearts', 'h5')] });
    const previous = result(['self', 'enemy1', 'teammate', 'enemy2']);
    expect(() => planTribute(previous, dealt, '5', () => card('3', 'clubs', 'c3'))).toThrow('上家交的不是手里最大的牌');
    expect(() => planTribute(previous, dealt, '5', () => card('5', 'hearts', 'h5'))).toThrow('上家交的不是手里最大的牌');
    expect(() => planTribute(previous, dealt, '5', () => card('JK', null, 'fake'))).toThrow('上家交的不是手里最大的牌');
  });

  it('打 A 没过继续打 A、副数加一；过 A 后副数不变、整局结束', () => {
    const atA = { ...newMatch(), levels: { us: 'A', them: '9' } as const, playedFor: 'us' as const, dealNumber: 12 };
    const failed = advanceMatch(atA, result(['self', 'enemy1', 'enemy2', 'teammate'])).match;
    expect(failed).toMatchObject({ levels: { us: 'A', them: '9' }, playedFor: 'us', dealNumber: 13, winner: null });
    expect(matchLevel(failed)).toBe('A');
    const lost = advanceMatch(failed, result(['enemy1', 'self', 'teammate', 'enemy2'])).match;
    expect(lost).toMatchObject({ levels: { us: 'A', them: '10' }, playedFor: 'them', dealNumber: 14 });
    const wonElsewhere = advanceMatch(lost, result(['self', 'teammate'])).match;
    expect(wonElsewhere).toMatchObject({ levels: { us: 'A', them: '10' }, playedFor: 'us', winner: null, dealNumber: 15 });
    const passed = advanceMatch(wonElsewhere, result(['teammate', 'self'])).match;
    expect(passed).toMatchObject({ winner: 'us', dealNumber: 15 });
  });

  it('对手到 A、在你们队的级上赢了：文字说的是“你们队的级”，对手一方称搭档', () => {
    const settled = settleDeal({ us: '6', them: 'A' }, 'us', result(['enemy1', 'enemy2']));
    expect(settled.passedA).toBe(false);
    expect(settled.text).toBe('对手已经到 A，可这一副打的是你们队的级，赢了也不算过 A；下一副打对手的 A。');
    expect(settleDeal({ us: '6', them: 'A' }, 'them', result(['enemy1', 'self', 'teammate', 'enemy2'])).text)
      .toBe('对手打 A 拿到头游，但搭档是末游，没过 A；下一副打对手的 A。');
  });

  it('双下抗贡的说明分清“一人两张”和“一人一张”', () => {
    const one = planTribute(result(['self', 'teammate']), hands({ enemy2: [card('JK', null, 'b0'), card('JK', null, 'b1')] }), '5');
    expect(one.text).toBe('上一副双下，上家手里有两张大王，抗贡，不用进贡；你先出。');
    const each = planTribute(result(['self', 'teammate']), hands({ enemy1: [card('JK', null, 'b0')], enemy2: [card('JK', null, 'b1')] }), '5');
    expect(each.text).toBe('上一副双下，下家和上家各有一张大王，抗贡，不用进贡；你先出。');
  });

  it('整局开出的一副（进贡后的手牌、指定先出）也能从开局重放复盘', () => {
    const reports = selfPlayMatch(5);
    reports.next();
    const second = reports.next().value as { game: Parameters<typeof replayDeal>[0]; plan: unknown; error?: string };
    expect(second.error).toBeUndefined();
    expect(second.plan).not.toBeNull();
    expect(openingState(second.game).table.currentPlayer).toBe(second.game.leader);
    expect(replayDeal(second.game)).toHaveLength(second.game.state.history.length);
  });

  it('整局副数到上限只出一份报告，并在那份报告里报卡死', () => {
    const reports = [...selfPlayMatch(3, 1)];
    expect(reports).toHaveLength(1);
    expect(reports[0].error).toBe('打了 1 副还没有人过 A，判为整局卡死');
  });

  it('单副练习的发牌和改动前完全一样（固定种子对照）', () => {
    const golden = [
      { seed: 1, level: '2', leader: 'enemy1', self: ['deck-0:spades:K', 'deck-1:spades:10', 'deck-0:spades:2', 'deck-0:clubs:4', 'deck-1:spades:8'], enemy2Last: 'deck-0:clubs:5' },
      { seed: 7, level: '8', leader: 'enemy2', self: ['deck-1:spades:6', 'deck-0:diamonds:5', 'deck-1:diamonds:J', 'deck-1:clubs:K', 'deck-1:clubs:8'], enemy2Last: 'deck-1:diamonds:4' },
      { seed: 42, level: '8', leader: 'enemy1', self: ['deck-0:spades:3', 'deck-0:spades:7', 'deck-1:diamonds:K', 'deck-0:diamonds:Q', 'deck-1:spades:5'], enemy2Last: 'deck-1:clubs:5' },
      { seed: 999, level: '3', leader: 'enemy2', self: ['deck-0:spades:2', 'deck-1:hearts:10', 'deck-0:hearts:4', 'deck-0:spades:Q', 'deck-0:hearts:2'], enemy2Last: 'deck-1:hearts:9' },
    ];
    for (const expected of golden) {
      const game = createTableGame(expected.seed);
      expect({
        seed: expected.seed,
        level: game.level,
        leader: game.state.table.currentPlayer,
        self: game.initialHands.self.slice(0, 5).map((item) => item.id),
        enemy2Last: game.initialHands.enemy2[26].id,
      }).toEqual(expected);
    }
  });
});

describe('电脑挑贡牌和还贡', () => {
  it('还贡先还闲着的单张，不拆炸弹', () => {
    const hand = [
      card('6', 'clubs', 'c6a'), card('6', 'spades', 'c6b'), card('6', 'diamonds', 'c6c'), card('6', 'hearts', 'c6d'),
      card('9', 'clubs', 'c9'),
      card('K', 'clubs', 'cK'),
    ];
    const choice = chooseReturnCard(hand, '5');
    expect(choice.card.id).toBe('c9');
    expect(choice.reason).toBe('还 ♣9：在不拆组合的 2–10 单张里挑最小的一张。');
  });

  it('还贡不把逢人配还给对手', () => {
    const hand = [card('5', 'hearts', 'h5'), card('7', 'clubs', 'c7'), card('7', 'spades', 's7'), card('K', 'clubs', 'cK')];
    expect(['c7', 's7']).toContain(chooseReturnCard(hand, '5').card.id);
    expect(chooseReturnCard([card('5', 'hearts', 'h5'), card('K', 'clubs', 'cK')], '5').card.id).toBe('h5');
  });

  it('级牌不当小牌还：宁可拆一个对子', () => {
    const hand = [card('5', 'clubs', 'c5'), card('7', 'clubs', 'c7'), card('7', 'spades', 's7'), card('K', 'clubs', 'cK')];
    const choice = chooseReturnCard(hand, '5');
    expect(['c7', 's7']).toContain(choice.card.id);
    expect(choice.reason).toMatch(/^还 .7：2–10 里没有闲着的单张，只好从组合里拆最小的一张。$/);
  });

  it('2–10 里别的牌都在炸弹里时，还级牌而不拆炸弹', () => {
    const hand = [
      card('6', 'clubs', 'c6a'), card('6', 'spades', 'c6b'), card('6', 'diamonds', 'c6c'), card('6', 'hearts', 'c6d'),
      card('5', 'clubs', 'c5'), card('K', 'clubs', 'cK'),
    ];
    expect(chooseReturnCard(hand, '5')).toEqual({ card: card('5', 'clubs', 'c5'), reason: '还 ♣5：2–10 里没有不拆炸弹的普通牌，只好还一张级牌。' });
  });

  it('2–10 只有逢人配时按规则还它，并照实说', () => {
    expect(chooseReturnCard([card('5', 'hearts', 'h5'), card('K', 'clubs', 'cK')], '5').reason).toBe('手里 2–10 的牌只有逢人配 ♥5，按规则只能还它。');
  });

  it('没有 2–10 时按规则还最小的', () => {
    const choice = chooseReturnCard([card('J', 'clubs', 'cJ'), card('A', 'clubs', 'cA')], '5');
    expect(choice).toEqual({ card: card('J', 'clubs', 'cJ'), reason: '手里没有 2–10 的牌，按规则还最小的 ♣J。' });
  });

  it('一样大的贡牌里，不交同花顺里的那张', () => {
    const hand = [
      card('9', 'clubs', 'c9'), card('10', 'clubs', 'c10'), card('J', 'clubs', 'cJ'), card('Q', 'clubs', 'cQ'), card('K', 'clubs', 'cK'),
      card('K', 'spades', 'sK'), card('3', 'spades', 's3'),
    ];
    expect(planHand(hand, '5').some((play) => play.pattern.type === 'straightFlush')).toBe(true);
    expect(tributeCandidates(hand, '5').map((item) => item.id)).toEqual(['cK', 'sK']);
    expect(chooseTributeCard(hand, tributeCandidates(hand, '5'), '5').id).toBe('sK');
  });
});

describe('按实体牌移交', () => {
  it('同点同花的两张牌只移走指定 ID 的那张', () => {
    const before = hands({ enemy2: [card('A', 'clubs', 'deck-0:clubs:A'), card('A', 'clubs', 'deck-1:clubs:A')] });
    const after = moveCards(before, [{ from: 'enemy2', to: 'self', card: card('A', 'clubs', 'deck-1:clubs:A') }]);
    expect(after.enemy2.map((item) => item.id)).toEqual(['deck-0:clubs:A']);
    expect(after.self.map((item) => item.id)).toContain('deck-1:clubs:A');
    expect(before.enemy2).toHaveLength(2);
    expect(() => moveCards(before, [{ from: 'self', to: 'enemy1', card: card('A', 'clubs', 'deck-1:clubs:A') }])).toThrow('你手里没有要交出的牌');
  });

  it('整局开一副：用给定的级牌、手牌和先出的人；手牌不是 27 张就拒绝', () => {
    const dealt = dealBySeed(7);
    const plain = createTableGame(7);
    expect(plain.level).toBe(dealt.level);
    expect(plain.state.table.currentPlayer).toBe(dealt.leader);
    const game = createTableGame(7, { level: 'K', hands: dealt.hands, leader: 'teammate' });
    expect(game.state.table).toMatchObject({ level: 'K', currentPlayer: 'teammate', roundStarter: 'teammate' });
    const short = moveCards(dealt.hands, [{ from: 'self', to: 'enemy1', card: dealt.hands.self[0] }]);
    expect(() => createTableGame(7, { level: 'K', hands: short, leader: 'self' })).toThrow('开局每家必须是 27 张');
  });
});
