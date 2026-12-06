import { describe, expect, it } from 'vitest';
import type { Card } from '@/types/guandan';
import type { PlayerPosition } from '@/types/simulation';
import { createTableGame, dealBySeed, TURN_ORDER } from './guandanGame';
import type { DealResult } from './guandanGame';
import { newMatch, tributeCandidates } from './guandanMatch';
import type { MatchState } from './guandanMatch';
import {
  chooseReturn,
  chooseTribute,
  newMatchSave,
  nextDeal,
  peekActiveMatch,
  prepareDeal,
  previewSettlement,
  resolveMatch,
  restoreMatch,
  startPlay,
} from './matchTable';
import type { MatchSave } from './matchTable';
import { playOut } from './selfPlay';

function result(order: PlayerPosition[]): DealResult {
  const winners = order[0] === 'self' || order[0] === 'teammate' ? 'us' : 'them';
  const partner = { self: 'teammate', teammate: 'self', enemy1: 'enemy2', enemy2: 'enemy1' }[order[0]] as PlayerPosition;
  const partnerFinish = (order.indexOf(partner) + 1 || 4) as 2 | 3 | 4;
  return { order, winners, partnerFinish, summary: '' };
}

function after(order: PlayerPosition[]): MatchState {
  const previous = result(order);
  return { ...newMatch(), levels: { us: '5', them: '7' }, playedFor: 'them', previous, dealNumber: 2 };
}

const jokers = (seed: number, positions: PlayerPosition[]) =>
  positions.reduce((sum, position) => sum + dealBySeed(seed).hands[position].filter((card) => card.rank === 'JK').length, 0);

const faces = (cards: Card[]) => new Set(cards.map((card) => `${card.rank}|${card.suit}`)).size;

function findSeed(test: (seed: number) => boolean): number {
  for (let seed = 1; seed < 2000; seed += 1) if (test(seed)) return seed;
  throw new Error('没找到合适的种子');
}

const countIs27 = (hands: Record<PlayerPosition, unknown[]>) => TURN_ORDER.every((position) => hands[position].length === 27);

describe('整局开一副', () => {
  it('第一副：打 2，不进贡，按种子定先出', () => {
    const prepared = prepareDeal(newMatch(), 11, 'self');
    expect(prepared).toMatchObject({ level: '2', plan: null, returns: [], pending: null });
    expect(prepared.start?.leader).toBe(dealBySeed(11).leader);
    expect(() => prepareDeal(newMatch(), 11, 'self', { returnId: 'x' })).toThrow('第一副不进贡');
  });

  it('你是末游、有几张一样大的牌：先停下让你挑，挑别的牌会被拒绝', () => {
    const match = after(['enemy1', 'teammate', 'enemy2', 'self']);
    const seed = findSeed((s) => jokers(s, ['self']) < 2 && faces(tributeCandidates(dealBySeed(s).hands.self, '7')) > 1);
    const waiting = prepareDeal(match, seed, 'self');
    expect(waiting.pending?.kind).toBe('tribute');
    expect(waiting.start).toBeNull();
    const candidates = waiting.pending?.kind === 'tribute' ? waiting.pending.candidates : [];
    expect(waiting.pending).toMatchObject({ to: 'enemy1' });
    const chosen = candidates[candidates.length - 1];
    const done = prepareDeal(match, seed, 'self', { tributeId: chosen.id });
    expect(done.plan?.tributes).toEqual([{ from: 'self', to: 'enemy1', card: chosen }]);
    expect(done.returns.map((item) => [item.from, item.to])).toEqual([['enemy1', 'self']]);
    expect(done.start?.leader).toBe('self');
    expect(countIs27(done.start!.hands)).toBe(true);
    const lowest = dealBySeed(seed).hands.self.find((card) => !candidates.some((item) => item.id === card.id));
    expect(() => prepareDeal(match, seed, 'self', { tributeId: lowest?.id })).toThrow('你交的不是手里最大的牌');
  });

  it('一样大的贡牌牌面完全相同（如两张小王）：不让你挑，直接替你交', () => {
    const match = after(['enemy1', 'teammate', 'enemy2', 'self']);
    const seed = findSeed((s) => {
      const candidates = tributeCandidates(dealBySeed(s).hands.self, '7');
      return jokers(s, ['self']) < 2 && candidates.length > 1 && faces(candidates) === 1;
    });
    const prepared = prepareDeal(match, seed, 'self');
    expect(prepared.pending).toBeNull();
    expect(prepared.plan?.tributes.map((item) => item.from)).toEqual(['self']);
    expect(prepared.start?.leader).toBe('self');
    const candidate = tributeCandidates(dealBySeed(seed).hands.self, '7')[0];
    expect(() => prepareDeal(match, seed, 'self', { tributeId: candidate.id })).toThrow('这一副不用你挑贡牌');
  });

  it('你收贡：停下让你还，2–10 以外的牌被拒绝，还好后开打', () => {
    const match = after(['self', 'enemy1', 'teammate', 'enemy2']);
    const seed = findSeed((s) => jokers(s, ['enemy2']) < 2 && dealBySeed(s).hands.self.some((card) => ['J', 'Q', 'K', 'A'].includes(card.rank)));
    const waiting = prepareDeal(match, seed, 'self');
    if (waiting.pending?.kind !== 'return') throw new Error('应等你还贡');
    expect(waiting.pending.to).toBe('enemy2');
    expect(waiting.pending.hand).toHaveLength(28);
    expect(waiting.pending.received).toEqual(waiting.plan?.tributes[0].card);
    const big = waiting.pending.hand.find((card) => ['J', 'Q', 'K', 'A'].includes(card.rank))!;
    expect(() => prepareDeal(match, seed, 'self', { returnId: big.id })).toThrow('还贡要还一张 2–10 的牌');
    const small = waiting.pending.hand.find((card) => ['3', '4', '6', '8', '9'].includes(card.rank))!;
    const done = prepareDeal(match, seed, 'self', { returnId: small.id });
    expect(done.start?.hands.enemy2.map((card) => card.id)).toContain(small.id);
    expect(done.start?.leader).toBe('enemy2');
    expect(countIs27(done.start!.hands)).toBe(true);
  });

  it('双下你是头游：队友的还贡由电脑定，你的等你挑', () => {
    const match = after(['self', 'teammate']);
    const seed = findSeed((s) => jokers(s, ['enemy1', 'enemy2']) < 2);
    const waiting = prepareDeal(match, seed, 'self');
    expect(waiting.plan?.kind).toBe('double');
    expect(waiting.returns.map((item) => item.from)).toEqual(['teammate']);
    expect(waiting.pending?.kind).toBe('return');
  });

  it('双下你是二游：收较小的那张贡牌，还给进贡的人', () => {
    const match = after(['teammate', 'self']);
    const seed = findSeed((s) => jokers(s, ['enemy1', 'enemy2']) < 2);
    const waiting = prepareDeal(match, seed, 'self');
    expect(waiting.plan?.kind).toBe('double');
    if (waiting.pending?.kind !== 'return') throw new Error('应等你还贡');
    const toMe = waiting.plan!.tributes.find((item) => item.to === 'self')!;
    expect(waiting.pending).toMatchObject({ to: toMe.from, received: toMe.card });
    expect(waiting.returns.map((item) => [item.from, item.to])).toEqual([['teammate', waiting.plan!.tributes.find((item) => item.to === 'teammate')!.from]]);
    const small = waiting.pending.hand.find((card) => ['3', '4', '6', '8', '9'].includes(card.rank))!;
    const done = prepareDeal(match, seed, 'self', { returnId: small.id });
    expect(done.returns).toContainEqual({ from: 'self', to: toMe.from, card: small });
    expect(done.start?.hands[toMe.from].map((card) => card.id)).toContain(small.id);
    expect(done.start?.hands.self.map((card) => card.id)).toContain(toMe.card.id);
    expect(countIs27(done.start!.hands)).toBe(true);
  });

  it('你们双下、你有花色不同的一样大的牌：停下让你挑，并标明是双贡', () => {
    const match = after(['enemy1', 'enemy2']);
    const seed = findSeed((s) => jokers(s, ['self', 'teammate']) < 2 && faces(tributeCandidates(dealBySeed(s).hands.self, '7')) > 1);
    const waiting = prepareDeal(match, seed, 'self');
    if (waiting.pending?.kind !== 'tribute') throw new Error('应等你挑贡牌');
    expect(waiting.pending.double).toBe(true);
    const chosen = waiting.pending.candidates[waiting.pending.candidates.length - 1];
    const done = prepareDeal(match, seed, 'self', { tributeId: chosen.id });
    expect(done.plan?.kind).toBe('double');
    expect(done.plan?.tributes.find((item) => item.from === 'self')?.card).toEqual(chosen);
    expect(done.returns).toHaveLength(2);
    expect(done.start?.hands.self.map((card) => card.id)).not.toContain(chosen.id);
    expect(countIs27(done.start!.hands)).toBe(true);
  });

  it('抗贡：不用你做任何事，头游先出', () => {
    const match = after(['self', 'enemy1', 'teammate', 'enemy2']);
    const seed = findSeed((s) => jokers(s, ['enemy2']) >= 2);
    const prepared = prepareDeal(match, seed, 'self');
    expect(prepared).toMatchObject({ pending: null, returns: [] });
    expect(prepared.plan?.kind).toBe('anti');
    expect(prepared.start?.leader).toBe('self');
    expect(() => prepareDeal(match, seed, 'self', { returnId: 'x' })).toThrow('这一副不用你还贡');
  });
});

describe('整局存档', () => {
  function playToEnd(save: MatchSave): MatchSave {
    const view = resolveMatch(save);
    if (!view.game) throw new Error('还没开打');
    return { ...save, state: playOut(view.game).game.state };
  }

  function settleChoices(save: MatchSave): MatchSave {
    let current = save;
    for (let guard = 0; guard < 3; guard += 1) {
      const pending = resolveMatch(current).prepared?.pending;
      if (!pending) return current;
      if (pending.kind === 'tribute') current = chooseTribute(current, pending.candidates[0].id!);
      else {
        const chosen = chooseReturn(current, pending.hand.find((card) => ['2', '3', '4', '5', '6', '7', '8', '9', '10'].includes(card.rank))?.id ?? pending.hand[0].id!);
        if ('error' in chosen) throw new Error(chosen.error);
        current = chosen.save;
      }
    }
    return current;
  }

  it('开打 → 打完 → 下一副：记一笔级数变化，存档每一步都能重算', () => {
    let save = newMatchSave(101);
    expect(resolveMatch(save).game).toBeNull();
    save = startPlay(save);
    expect(resolveMatch(save).game?.state.table.phase).toBe('playing');
    save = playToEnd(save);
    expect(resolveMatch(save).game?.state.table.phase).toBe('gameOver');
    save = nextDeal(save, 202);
    expect(save).toMatchObject({ seed: 202, choices: {}, state: null });
    expect(save.match.dealNumber).toBe(2);
    expect(save.log).toHaveLength(1);
    expect(save.log[0]).toMatchObject({ dealNumber: 1, level: '2', playedFor: null });
    expect(save.log[0].settlement).toMatch(/升 \d 级/);
    save = startPlay(settleChoices(save));
    expect(resolveMatch(save).game?.state.table.level).toBe(save.match.levels[save.match.playedFor!]);
  });

  it('还贡不合规时说明原因、不改存档；没进贡完不能开打', () => {
    const base: MatchSave = { ...newMatchSave(0), match: after(['self', 'enemy1', 'teammate', 'enemy2']) };
    const seed = findSeed((s) => jokers(s, ['enemy2']) < 2 && dealBySeed(s).hands.self.some((card) => card.rank === 'A'));
    const save = { ...base, seed };
    expect(() => startPlay(save)).toThrow('进贡还没做完，不能开打');
    const ace = resolveMatch(save).prepared?.pending?.kind === 'return' ? dealBySeed(seed).hands.self.find((card) => card.rank === 'A') : undefined;
    expect(chooseReturn(save, ace!.id!)).toEqual({ error: '还贡要还一张 2–10 的牌' });
  });

  it('存档被改过（规则版本、出牌进度对不上）就拒绝', () => {
    const save = startPlay(newMatchSave(5));
    expect(() => resolveMatch({ ...save, rulesetId: 'old' })).toThrow('规则版本');
    const game = resolveMatch(save).game!;
    const tampered = structuredClone(game.state);
    tampered.players.self.cards.pop();
    tampered.history.push({ player: 'self', action: 'pass' });
    expect(() => resolveMatch({ ...save, state: tampered })).toThrow();
    const otherDeal = createTableGame(6).state;
    expect(() => resolveMatch({ ...save, state: { ...otherDeal, history: [{ player: otherDeal.table.currentPlayer, action: 'play', cards: otherDeal.players[otherDeal.table.currentPlayer].cards.slice(0, 1) }] } })).toThrow();
  });

  it('打开整局：好存档接着打；这一副坏了保留级数重开这一副；规则版本不对才重开一局', () => {
    expect(restoreMatch(null, 9).save.seed).toBe(9);
    const good = startPlay(newMatchSave(5));
    expect(restoreMatch(good, 9).save).toBe(good);
    const progressed: MatchSave = { ...good, match: { ...good.match, levels: { us: '8', them: '4' } } };
    const broken = { ...progressed, state: { ...good.state!, history: [{ player: 'self' as const, action: 'pass' as const }] } };
    const restarted = restoreMatch(broken, 9);
    expect(restarted.save).toMatchObject({ seed: 5, state: null, choices: {}, match: { levels: { us: '8', them: '4' } } });
    expect(restoreMatch({ ...good, rulesetId: 'old' }, 9).save).toMatchObject({ seed: 9, log: [], match: { dealNumber: 1 } });
  });

  it('只是出牌进度坏了：保留你挑过的贡牌/还牌，回到开打前', () => {
    const base: MatchSave = { ...newMatchSave(0), match: after(['self', 'enemy1', 'teammate', 'enemy2']) };
    const seed = findSeed((s) => jokers(s, ['enemy2']) < 2);
    const chosen = settleChoices({ ...base, seed });
    expect(chosen.choices.returnId).toBeDefined();
    const started = startPlay(chosen);
    const broken = { ...started, state: { ...started.state!, history: [{ player: 'self' as const, action: 'pass' as const }] } };
    const restored = restoreMatch(broken, 9);
    expect(restored.save).toMatchObject({ seed, state: null, choices: chosen.choices });
    expect(restored.prepared?.pending).toBeNull();
  });

  it('存档结构被改坏（缺记录、级数不认识、副数不对）：拒绝并重开一局，不会崩', () => {
    const good = startPlay(newMatchSave(5));
    const broken = [
      { ...good, log: null },
      { ...good, match: { ...good.match, levels: { us: 'Z', them: '2' } } },
      { ...good, match: { ...good.match, dealNumber: 0 } },
      { ...good, match: { ...good.match, playedFor: 'us' } },
      { ...good, seed: 'x' },
      { ...good, log: [{ dealNumber: 1, level: { x: 1 }, playedFor: null, result: '', settlement: '' }] },
      { ...good, match: { ...after(['self', 'teammate']), previous: { ...result(['self', 'teammate']), order: ['self', 'self'] } } },
      { ...good, match: { ...after(['self', 'teammate']), previous: { ...result(['self', 'teammate']), partnerFinish: 3 } } },
      { ...good, match: { ...after(['self', 'teammate']), previous: { ...result(['self', 'teammate']), winners: 'them' } } },
      { ...good, match: { ...after(['self', 'teammate']), previous: { ...result(['self', 'teammate']), order: [] } } },
      null as unknown as MatchSave,
    ] as unknown as MatchSave[];
    for (const save of broken) {
      if (save) expect(() => resolveMatch(save)).toThrow('整局存档格式不对');
      expect(restoreMatch(save, 9).save).toMatchObject({ seed: 9, log: [], match: { dealNumber: 1 } });
    }
    for (const part of [{ choices: { tributeId: 3 } }, { choices: [] }, { state: {} }]) {
      const bad = { ...good, ...part } as unknown as MatchSave;
      expect(() => resolveMatch(bad)).toThrow('整局存档格式不对');
      expect(restoreMatch(bad, 9).save).toMatchObject({ seed: 5, choices: {}, state: null });
    }
  });

  it('打完一副先给出升级结算，进下一副后存进记录', () => {
    const save = playToEnd(startPlay(newMatchSave(101)));
    const preview = previewSettlement(save);
    expect(preview?.text).toMatch(/升 \d 级/);
    expect(nextDeal(save, 1).log[0].settlement).toBe(preview?.text);
    expect(previewSettlement(startPlay(newMatchSave(101)))).toBeNull();
  });

  it('训练页只读看存档：好存档给出整局状态，坏的、旧版本的、已过 A 的都当没有', () => {
    const good = startPlay(newMatchSave(5));
    expect(peekActiveMatch(good)).toBe(good.match);
    expect(peekActiveMatch(null)).toBeNull();
    expect(peekActiveMatch({ ...good, rulesetId: 'old' })).toBeNull();
    expect(peekActiveMatch({ ...good, match: { ...good.match, winner: 'us' } })).toBeNull();
    for (const broken of [{}, { match: null }, { ...good, log: null }, 'x']) {
      expect(peekActiveMatch(broken as unknown as MatchSave)).toBeNull();
    }
    const badState = { ...good, state: {} } as unknown as MatchSave;
    expect(peekActiveMatch(badState)).toBe(good.match);
    expect(restoreMatch(badState, 9).save.match).toBe(good.match);
  });

  it('空字符串也算做了选择；该你挑贡牌时先填还牌会被拒绝', () => {
    const giving = after(['enemy1', 'teammate', 'enemy2', 'self']);
    const seed = findSeed((s) => jokers(s, ['self']) < 2 && faces(tributeCandidates(dealBySeed(s).hands.self, '7')) > 1);
    expect(() => prepareDeal(giving, seed, 'self', { tributeId: '' })).toThrow();
    expect(() => prepareDeal(giving, seed, 'self', { returnId: 'x' })).toThrow('这一副不用你还贡');
    const receiving = after(['self', 'enemy1', 'teammate', 'enemy2']);
    const other = findSeed((s) => jokers(s, ['enemy2']) < 2);
    expect(chooseReturn({ ...newMatchSave(other), match: receiving }, '')).toHaveProperty('error');
    expect(() => prepareDeal(newMatch(), 1, 'self', { returnId: '' })).toThrow('第一副不进贡');
  });

  it('过 A 后整局结束：不再发牌', () => {
    const save: MatchSave = { ...newMatchSave(1), match: { ...newMatch(), winner: 'us' } };
    expect(resolveMatch(save)).toMatchObject({ prepared: null, game: null });
  });
});
