import type { Card, GameLevel } from '@/types/guandan';
import type { GameState, PlayerPosition, SimPlayer, TableState } from '@/types/simulation';
import { POSITION_ORDER } from '@/types/simulation';
import {
  canBeat,
  classifyHand,
  createDeck as createRuleDeck,
  getPreferredPattern,
  RULESET_ID,
  type PatternType,
  type WildAssignment,
} from '@/domain/guandanRules';
import { applyGameAction, type GameActionResult } from '@/domain/guandanGame';

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function dealCards(level: GameLevel): Record<PlayerPosition, Card[]> {
  const deck = shuffle(createRuleDeck(level));
  return {
    self: deck.slice(0, 27),
    enemy1: deck.slice(27, 54),
    teammate: deck.slice(54, 81),
    enemy2: deck.slice(81, 108),
  };
}

export function createGame(level: GameLevel): GameState {
  const hands = dealCards(level);
  const players: Record<PlayerPosition, SimPlayer> = {
    self: { position: 'self', name: '你', cards: hands.self, cardCount: hands.self.length, isOut: false, finishOrder: 0 },
    teammate: { position: 'teammate', name: '队友', cards: hands.teammate, cardCount: hands.teammate.length, isOut: false, finishOrder: 0 },
    enemy1: { position: 'enemy1', name: '敌方A', cards: hands.enemy1, cardCount: hands.enemy1.length, isOut: false, finishOrder: 0 },
    enemy2: { position: 'enemy2', name: '敌方B', cards: hands.enemy2, cardCount: hands.enemy2.length, isOut: false, finishOrder: 0 },
  };

  const table: TableState = {
    phase: 'playing',
    rulesetId: RULESET_ID,
    currentPlayer: 'self',
    lastHand: null,
    lastValidPlayer: null,
    roundStarter: 'self',
    passCount: 0,
    level,
  };

  return { players, table, history: [], selfIndex: 0 };
}

export function getNextPlayer(current: PlayerPosition): PlayerPosition {
  const idx = POSITION_ORDER.indexOf(current);
  return POSITION_ORDER[(idx + 1) % 4];
}

/** A deliberately basic AI: lead the smallest legal single and follow singles when it can. */
export function aiPlay(state: GameState, playerPos: PlayerPosition): { action: 'play'; cards: Card[] } | { action: 'pass' } {
  const player = state.players[playerPos];
  if (!player || player.isOut || player.cards.length === 0) return { action: 'pass' };

  const sorted = [...player.cards].sort((a, b) => compareSingleCards(a, b, state.table.level));
  const lastHand = state.table.lastHand;
  if (!lastHand) return { action: 'play', cards: [sorted[0]] };

  const previous = lastHand.pattern ?? getPreferredPattern(classifyHand(lastHand.cards, state.table.level).patterns);
  if (!previous || previous.type !== 'single') return { action: 'pass' };
  const candidate = sorted.find((card) => {
    const current = getPreferredPattern(classifyHand([card], state.table.level).patterns);
    return current !== undefined && canBeat(current, previous, state.table.level);
  });
  return candidate ? { action: 'play', cards: [candidate] } : { action: 'pass' };
}

function compareSingleCards(a: Card, b: Card, level: string): number {
  const patternA = getPreferredPattern(classifyHand([a], level).patterns);
  const patternB = getPreferredPattern(classifyHand([b], level).patterns);
  if (!patternA || !patternB) return 0;
  if (canBeat(patternA, patternB, level)) return 1;
  if (canBeat(patternB, patternA, level)) return -1;
  return 0;
}

export function tryApplyAction(
  state: GameState,
  playerPos: PlayerPosition,
  action: 'play' | 'pass',
  cards?: Card[],
  patternType?: PatternType,
  wildAssignments?: WildAssignment[],
): GameActionResult {
  if (action === 'pass') return applyGameAction(state, playerPos, { type: 'pass' });
  return applyGameAction(state, playerPos, {
    type: 'play',
    cardIds: (cards ?? []).map((card) => card.id ?? ''),
    patternType,
    wildAssignments,
  });
}

/** Backward-compatible UI adapter. Invalid actions return the unchanged state and fail closed. */
export function applyAction(
  state: GameState,
  playerPos: PlayerPosition,
  action: 'play' | 'pass',
  cards?: Card[],
  patternType?: PatternType,
  wildAssignments?: WildAssignment[],
): GameState {
  const result = tryApplyAction(state, playerPos, action, cards, patternType, wildAssignments);
  return result.valid ? result.state : state;
}

export function getGameResult(state: GameState): { winner: string; teamScore: string; details: string } {
  const selfTeam = [state.players.self.finishOrder, state.players.teammate.finishOrder].sort((a, b) => a - b);
  const winner = selfTeam[0] === 1 ? '你们队取得头游' : '敌方队取得头游';
  const getFinisherName = (order: number) => Object.values(state.players).find((player) => player.finishOrder === order)?.name ?? '?';
  const details = `头游：${getFinisherName(1)} · 二游：${getFinisherName(2)} · 三游：${getFinisherName(3)} · 末游：${getFinisherName(4)}`;
  return { winner, teamScore: '本训练局不进行升级或赛事计分', details };
}
