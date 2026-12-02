import type { Card } from '@/types/guandan';
import type { GameState, PlayerPosition } from '@/types/simulation';
import {
  canBeat,
  classifyHand,
  getPreferredPattern,
  patternLabel,
  RULES_OVERVIEW,
  RULESET_ID,
  type HandPattern,
  type PatternType,
  type WildAssignment,
} from './guandanRules';

export type GameAction =
  | { type: 'pass' }
  | { type: 'play'; cardIds: string[]; patternType?: PatternType; wildAssignments?: WildAssignment[] };

export type ActionValidation =
  | { valid: true; cards?: Card[]; pattern?: HandPattern }
  | { valid: false; reason: string };

export type GameActionResult =
  | { valid: true; state: GameState; pattern?: HandPattern }
  | { valid: false; state: GameState; reason: string };

/** 与下方 validateGameAction / applyGameAction 的行为逐条对应，供课程和速查展示。 */
export const PLAY_FLOW_RULES = [
  '四人按座位轮流出牌，你和对面的队友是一队。',
  '一圈的第一手叫“领出”：可以出任何合法牌型，但不能不出。',
  '轮到跟牌时，要么出能压过上一手的牌，要么“过”（不要）。',
  '跟牌必须同牌型、同张数且更大；一样大不算压过。炸弹可以压任何普通牌型。',
  `炸弹之间按大小比：${RULES_OVERVIEW.bombLadder.slice(1).map((step) => step.label).join(' < ')}。张数多的炸弹更大；张数一样的炸弹比点数，同花顺之间比最大的那张。`,
  '其余还在打的人都“过”了，最后出牌的人重新领出。',
  '如果最后出牌的人已经出完，由他的队友接着领出，这叫“接风”。',
] as const;

const TURN_ORDER: PlayerPosition[] = ['self', 'enemy1', 'teammate', 'enemy2'];
const PARTNER: Record<PlayerPosition, PlayerPosition> = {
  self: 'teammate',
  teammate: 'self',
  enemy1: 'enemy2',
  enemy2: 'enemy1',
};

function failure(reason: string): ActionValidation {
  return { valid: false, reason };
}

function nextActivePlayer(current: PlayerPosition, state: GameState): PlayerPosition {
  const currentIndex = TURN_ORDER.indexOf(current);
  for (let step = 1; step <= TURN_ORDER.length; step += 1) {
    const candidate = TURN_ORDER[(currentIndex + step) % TURN_ORDER.length];
    if (!state.players[candidate].isOut) return candidate;
  }
  return current;
}

function resolvePattern(cards: Card[], level: string, stored?: HandPattern): HandPattern | undefined {
  const result = classifyHand(cards, level, stored?.wildAssignments);
  if (stored) {
    const sameIds = (a: string[], b: string[]) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
    return result.patterns.find((candidate) =>
      candidate.rulesetId === stored.rulesetId && candidate.type === stored.type &&
      candidate.cardCount === stored.cardCount && candidate.mainRank === stored.mainRank &&
      candidate.sequenceHigh === stored.sequenceHigh && sameIds(candidate.cardIds, stored.cardIds),
    );
  }
  return getPreferredPattern(result.patterns);
}

/** Validate an action without changing game state. Every card is selected by physical ID. */
export function validateGameAction(
  state: GameState,
  playerPosition: PlayerPosition,
  action: GameAction,
): ActionValidation {
  if (state.table.rulesetId !== RULESET_ID) return failure('牌桌规则版本不匹配，已阻止该动作');
  if (state.table.phase !== 'playing') return failure('当前牌局已结束');
  if (state.table.currentPlayer !== playerPosition) return failure('还没有轮到该玩家行动');
  const player = state.players[playerPosition];
  if (!player || player.isOut) return failure('已出完牌的玩家不能行动');

  if (action.type === 'pass') {
    if (!state.table.lastHand || state.table.lastHand.player === playerPosition) {
      return failure('领出时不能过牌');
    }
    return { valid: true };
  }

  if (!Array.isArray(action.cardIds) || action.cardIds.length === 0) return failure('请先选择要出的牌');
  if (new Set(action.cardIds).size !== action.cardIds.length) return failure('不能重复选择同一张牌');
  const handById = new Map(player.cards.filter((card) => !!card.id).map((card) => [card.id as string, card]));
  const cards = action.cardIds.map((id) => handById.get(id));
  if (cards.some((card) => !card)) return failure('选择的牌不属于当前玩家或缺少实体牌 ID');
  const selected = cards as Card[];

  const classified = classifyHand(selected, state.table.level, action.wildAssignments);
  if (!classified.valid) return failure(classified.reason ?? '非法牌型');
  let candidates = classified.patterns;
  if (action.patternType) candidates = candidates.filter((pattern) => pattern.type === action.patternType);
  if (candidates.length === 0) return failure('逢人配声明与所选牌型不匹配');

  const previous = state.table.lastHand;
  if (previous) {
    if (previous.player === playerPosition) return failure('本轮尚未结束，不能连续出牌');
    const previousPattern = resolvePattern(previous.cards, state.table.level, previous.pattern);
    if (!previousPattern) return failure('无法确认上一手牌型，已阻止不安全的跟牌');
    candidates = candidates.filter((candidate) => canBeat(candidate, previousPattern, state.table.level));
    if (candidates.length === 0) return failure('必须压过上一手牌，或选择过牌');
  }

  const pattern = getPreferredPattern(candidates);
  if (!pattern) return failure('无法确认所选牌型');
  return { valid: true, cards: selected, pattern };
}

function completeGameIfNeeded(state: GameState): boolean {
  const outPlayers = Object.values(state.players).filter((player) => player.isOut).length;
  if (outPlayers < 3) return false;
  const finalPlayer = Object.values(state.players).find((player) => !player.isOut);
  if (finalPlayer) {
    finalPlayer.isOut = true;
    finalPlayer.finishOrder = 4;
  }
  state.table.phase = 'gameOver';
  return true;
}

/** Apply a previously validated action immutably; invalid actions return the exact original state. */
export function applyGameAction(
  state: GameState,
  playerPosition: PlayerPosition,
  action: GameAction,
): GameActionResult {
  const validation = validateGameAction(state, playerPosition, action);
  if (!validation.valid) return { valid: false, state, reason: validation.reason };

  const next = structuredClone(state) as GameState;
  const player = next.players[playerPosition];
  let playedPattern: HandPattern | undefined;

  if (action.type === 'pass') {
    next.table.passCount += 1;
    next.history.push({ player: playerPosition, action: 'pass' });
  } else {
    const ids = new Set(action.cardIds);
    const chosenCards = player.cards.filter((card) => card.id && ids.has(card.id));
    player.cards = player.cards.filter((card) => !card.id || !ids.has(card.id));
    player.cardCount = player.cards.length;
    playedPattern = validation.pattern;

    if (player.cards.length === 0) {
      player.isOut = true;
      player.finishOrder = Object.values(next.players).filter((item) => item.isOut).length;
    }

    next.table.lastHand = {
      cards: chosenCards,
      player: playerPosition,
      type: patternLabel(playedPattern as HandPattern),
      pattern: playedPattern,
    };
    next.table.lastValidPlayer = playerPosition;
    next.table.passCount = 0;
    next.history.push({ player: playerPosition, action: 'play', cards: chosenCards, pattern: playedPattern });
  }

  if (completeGameIfNeeded(next)) return { valid: true, state: next, pattern: playedPattern };

  if (action.type === 'pass') {
    const lastPlayer = next.table.lastValidPlayer;
    if (!lastPlayer) return { valid: false, state, reason: '无有效领出者，无法结束本轮' };
    const activeCount = Object.values(next.players).filter((item) => !item.isOut).length;
    const lastPlayerIsActive = !next.players[lastPlayer].isOut;
    const passesNeeded = activeCount - (lastPlayerIsActive ? 1 : 0);

    if (next.table.passCount >= passesNeeded) {
      const partner = PARTNER[lastPlayer];
      const leader = !next.players[lastPlayer].isOut
        ? lastPlayer
        : !next.players[partner].isOut
          ? partner
          : nextActivePlayer(lastPlayer, next);
      next.table.currentPlayer = leader;
      next.table.roundStarter = leader;
      next.table.lastHand = null;
      next.table.passCount = 0;
    } else {
      next.table.currentPlayer = nextActivePlayer(playerPosition, next);
    }
  } else {
    next.table.currentPlayer = nextActivePlayer(playerPosition, next);
  }

  return { valid: true, state: next, pattern: playedPattern };
}
