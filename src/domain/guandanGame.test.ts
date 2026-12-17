import { describe, expect, it } from 'vitest';
import type { Card } from '@/types/guandan';
import type { GameState, PlayerPosition } from '@/types/simulation';
import { applyGameAction, PLAY_FLOW_RULES, validateGameAction } from './guandanGame';
import { canBeat, classifyHand, getPreferredPattern, RULESET_ID } from './guandanRules';

function card(rank: string, suit: Card['suit'], id: string): Card {
  return { rank, suit, id };
}

function makeState(options: {
  current?: PlayerPosition;
  level?: string;
  selfCards?: Card[];
  lastCards?: Card[] | null;
  lastPlayer?: PlayerPosition;
  passCount?: number;
} = {}): GameState {
  const selfCards = options.selfCards ?? [card('5', 'clubs', 'self-5')];
  const lastCards = options.lastCards ?? null;
  const level = options.level ?? '9';
  const lastPattern = lastCards ? getPreferredPattern(classifyHand(lastCards, level).patterns, level) : undefined;
  return {
    players: {
      self: { position: 'self', name: '你', cards: selfCards, cardCount: selfCards.length, isOut: false, finishOrder: 0 },
      enemy1: { position: 'enemy1', name: '敌方A', cards: [card('6', 'clubs', 'enemy-6')], cardCount: 1, isOut: false, finishOrder: 0 },
      teammate: { position: 'teammate', name: '队友', cards: [card('7', 'clubs', 'team-7')], cardCount: 1, isOut: false, finishOrder: 0 },
      enemy2: { position: 'enemy2', name: '敌方B', cards: [card('8', 'clubs', 'enemy-8')], cardCount: 1, isOut: false, finishOrder: 0 },
    },
    table: {
      phase: 'playing',
      rulesetId: RULESET_ID,
      currentPlayer: options.current ?? 'self',
      lastHand: lastCards && options.lastPlayer ? { cards: lastCards, player: options.lastPlayer, type: '出牌', pattern: lastPattern } : null,
      lastValidPlayer: options.lastPlayer ?? null,
      roundStarter: options.lastPlayer ?? 'self',
      passCount: options.passCount ?? 0,
      level,
    },
    history: [],
    selfIndex: 0,
  };
}

describe('PLAY_FLOW_RULES', () => {
  it('炸弹大小顺序的说明与 canBeat 一致：每一级都能压前一级，反过来不行', () => {
    const level = '2';
    const ladder: [string, Card[]][] = [
      ['4 张炸弹', [...['spades', 'hearts', 'clubs', 'diamonds'] as const].map((suit, index) => card('A', suit, `a${index}`))],
      ['五张炸弹', [...['spades', 'hearts', 'clubs', 'diamonds', 'spades'] as const].map((suit, index) => card('3', suit, `t${index}`))],
      ['同花顺', ['3', '4', '5', '6', '7'].map((rank) => card(rank, 'clubs', `f${rank}`))],
      ['六至10张炸弹', [...['spades', 'hearts', 'clubs', 'diamonds', 'spades', 'hearts'] as const].map((suit, index) => card('4', suit, `x${index}`))],
      ['四大天王', [card('JK', null, 'J1'), card('JK', null, 'J2'), card('jk', null, 'j1'), card('jk', null, 'j2')]],
    ];
    const text = PLAY_FLOW_RULES.join('');
    const patterns = ladder.map(([label, cards]) => {
      expect(text).toContain(label);
      return getPreferredPattern(classifyHand(cards, level).patterns, level)!;
    });
    for (let i = 1; i < patterns.length; i += 1) {
      expect(canBeat(patterns[i], patterns[i - 1], level), ladder[i][0]).toBe(true);
      expect(canBeat(patterns[i - 1], patterns[i], level), ladder[i - 1][0]).toBe(false);
    }
  });

  it('“张数多的炸弹更大；张数一样比点数”与 canBeat 一致', () => {
    const level = '2';
    const suits = ['spades', 'hearts', 'clubs', 'diamonds'] as const;
    const bomb = (rank: string, size: number) => getPreferredPattern(classifyHand(
      Array.from({ length: size }, (_, index) => card(rank, suits[index % 4], `${rank}-${size}-${index}`)), level).patterns, level)!;
    expect(PLAY_FLOW_RULES.join('')).toContain('张数多的炸弹更大；张数一样的炸弹比点数');
    expect(canBeat(bomb('3', 7), bomb('A', 6), level)).toBe(true);
    expect(canBeat(bomb('3', 4), bomb('A', 5), level)).toBe(false);
    expect(canBeat(bomb('A', 6), bomb('3', 6), level)).toBe(true);
    const flush = (ranks: string[]) => getPreferredPattern(classifyHand(ranks.map((rank) => card(rank, 'clubs', `c${rank}`)), level).patterns, level)!;
    expect(canBeat(flush(['4', '5', '6', '7', '8']), flush(['3', '4', '5', '6', '7']), level)).toBe(true);
  });
});

describe('legal game actions', () => {
  it('rejects out-of-turn actions, leading passes, and cards not owned by the player', () => {
    const state = makeState({ current: 'enemy1' });
    expect(validateGameAction(state, 'self', { type: 'play', cardIds: ['self-5'] })).toMatchObject({ valid: false });
    expect(validateGameAction(state, 'enemy1', { type: 'pass' })).toMatchObject({ valid: false, reason: '领出时不能过牌' });
    expect(validateGameAction(makeState(), 'self', { type: 'play', cardIds: ['not-owned'] })).toMatchObject({ valid: false });
  });

  it('rejects action state created under a different ruleset version', () => {
    const state = makeState();
    state.table.rulesetId = 'legacy-rules';
    expect(validateGameAction(state, 'self', { type: 'play', cardIds: ['self-5'] })).toMatchObject({
      valid: false,
      reason: '牌桌规则版本不匹配，已阻止该动作',
    });
  });

  it('does not mutate state after a rejected lower or non-matching follow', () => {
    const last = [card('A', 'clubs', 'last-a')];
    const state = makeState({ current: 'self', lastCards: last, lastPlayer: 'enemy1' });
    const before = JSON.stringify(state);
    const result = applyGameAction(state, 'self', { type: 'play', cardIds: ['self-5'] });
    expect(result.valid).toBe(false);
    expect(JSON.stringify(state)).toBe(before);
    if (!result.valid) expect(result.reason).toBe('必须压过上一手牌，或选择过牌');
  });

  it('allows a higher matching single and permits passing only while following', () => {
    const last = [card('5', 'clubs', 'last-5')];
    const state = makeState({ current: 'self', selfCards: [card('6', 'spades', 'self-6')], lastCards: last, lastPlayer: 'enemy1' });
    expect(validateGameAction(state, 'self', { type: 'play', cardIds: ['self-6'] })).toMatchObject({ valid: true });
    expect(validateGameAction(state, 'self', { type: 'pass' })).toMatchObject({ valid: true });
  });

  it('requires an ordinary response to match the previous hand type', () => {
    const last = [card('5', 'clubs', 'last-5'), card('5', 'spades', 'last-5s')];
    const state = makeState({ current: 'self', selfCards: [card('A', 'spades', 'self-a')], lastCards: last, lastPlayer: 'enemy1' });
    const result = validateGameAction(state, 'self', { type: 'play', cardIds: ['self-a'] });
    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.reason).toBe('必须压过上一手牌，或选择过牌');
  });

  it('rejects a same-version cached pattern that contradicts its physical cards', () => {
    const last = [card('5', 'clubs', 'last-5'), card('5', 'spades', 'last-5s')];
    const state = makeState({ selfCards: [card('4', 'spades', 'self-4')], lastCards: last, lastPlayer: 'enemy1' });
    if (!state.table.lastHand?.pattern) throw new Error('missing fixture pattern');
    state.table.lastHand.pattern.type = 'single';
    state.table.lastHand.pattern.mainRank = '3';
    const result = applyGameAction(state, 'self', { type: 'play', cardIds: ['self-4'] });
    expect(result).toMatchObject({ valid: false, reason: '无法确认上一手牌型，已阻止不安全的跟牌' });
    expect(result.state).toBe(state);
  });

  it('removes only the selected physical duplicate and updates counts', () => {
    const first = card('7', 'hearts', 'same-face-copy-1');
    const second = card('7', 'hearts', 'same-face-copy-2');
    const other = card('3', 'clubs', 'other-card');
    const state = makeState({ selfCards: [first, second, other] });
    const result = applyGameAction(state, 'self', { type: 'play', cardIds: [second.id as string] });
    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.state.players.self.cards.map((item) => item.id)).toEqual([first.id, other.id]);
      expect(result.state.players.self.cardCount).toBe(2);
      expect(result.state.players.self.isOut).toBe(false);
    }
    expect(state.players.self.cards).toHaveLength(3);
  });

  it('closes a trick after every other active player passes and returns lead to the last player', () => {
    const last = [card('5', 'clubs', 'last-5')];
    let state = makeState({ current: 'enemy1', lastCards: last, lastPlayer: 'self' });
    const firstPass = applyGameAction(state, 'enemy1', { type: 'pass' });
    expect(firstPass.valid).toBe(true);
    if (!firstPass.valid) return;
    state = firstPass.state;
    expect(state.table.currentPlayer).toBe('teammate');

    const secondPass = applyGameAction(state, 'teammate', { type: 'pass' });
    expect(secondPass.valid).toBe(true);
    if (!secondPass.valid) return;
    state = secondPass.state;
    expect(state.table.currentPlayer).toBe('enemy2');

    const thirdPass = applyGameAction(state, 'enemy2', { type: 'pass' });
    expect(thirdPass.valid).toBe(true);
    if (!thirdPass.valid) return;
    expect(thirdPass.state.table.currentPlayer).toBe('self');
    expect(thirdPass.state.table.lastHand).toBeNull();
    expect(thirdPass.state.table.passCount).toBe(0);
  });
});
