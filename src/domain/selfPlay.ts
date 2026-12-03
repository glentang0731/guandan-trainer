import { applyGameAction, createTableGame, getDealResult, PARTNER, TURN_ORDER } from './guandanGame';
import type { TableGame } from './guandanGame';
import { decideAction, isBombLike } from './tableAI';

/** 一副正常打完远用不了这么多步；超过就算卡死。 */
export const MAX_STEPS = 1000;

export interface SelfPlayReport {
  game: TableGame;
  steps: number;
  /** 本副出现“接风”（出完的人那手没人压，由队友领出）的次数。 */
  jiefeng: number;
  /** 出现非法动作、卡死或牌数对不上时的说明；正常打完为 undefined。 */
  error?: string;
}

/** 打完后核对：每张实体牌恰好在“某家手里”或“出过的牌里”出现一次；名次连贯。 */
function auditFinished(game: TableGame): string | undefined {
  const { state } = game;
  const dealt = TURN_ORDER.flatMap((position) => game.initialHands[position].map((card) => card.id));
  const now = [
    ...TURN_ORDER.flatMap((position) => state.players[position].cards.map((card) => card.id)),
    ...state.history.flatMap((entry) => (entry.cards ?? []).map((card) => card.id)),
  ];
  if (new Set(dealt).size !== 108 || now.length !== 108 || new Set(now).size !== 108 || !now.every((id) => dealt.includes(id))) {
    return '实体牌数量对不上';
  }
  const result = getDealResult(state);
  if (!result) return '牌局没有结束';
  const expected = result.partnerFinish === 2 ? 2 : 4;
  if (result.order.length !== expected || result.order.some((position, index) => state.players[position].finishOrder !== index + 1)) {
    return '名次不连贯';
  }
  for (const position of TURN_ORDER) {
    const player = state.players[position];
    if (player.isOut !== (player.cards.length === 0 || player.finishOrder === 4)) return `${position} 的出完状态和手牌不一致`;
  }
  return undefined;
}

/** 四家都由电脑玩家出牌，把一副打完。每一步都经状态机校验。 */
export function selfPlay(seed: number): SelfPlayReport {
  const game = createTableGame(seed);
  let state = game.state;
  let jiefeng = 0;
  for (let steps = 0; steps < MAX_STEPS; steps += 1) {
    if (state.table.phase === 'gameOver') {
      const finished = { ...game, state };
      return { game: finished, steps, jiefeng, error: auditFinished(finished) };
    }
    const position = state.table.currentPlayer;
    const decision = decideAction(state, position);
    const result = applyGameAction(state, position, decision.action);
    if (!result.valid) {
      return { game: { ...game, state }, steps, jiefeng, error: `第 ${steps + 1} 步 ${position} 非法：${result.reason}（${decision.reason}）` };
    }
    const lastPlayer = state.table.lastValidPlayer;
    if (decision.action.type === 'pass' && result.state.table.lastHand === null && lastPlayer && result.state.players[lastPlayer].isOut) {
      jiefeng += 1;
      const leader = result.state.table.currentPlayer;
      if (result.state.table.phase === 'playing' && leader !== PARTNER[lastPlayer]) {
        return { game: { ...game, state: result.state }, steps: steps + 1, jiefeng, error: `第 ${steps + 1} 步接风给了 ${leader}，应该是 ${PARTNER[lastPlayer]}` };
      }
    }
    state = result.state;
  }
  return { game: { ...game, state }, steps: MAX_STEPS, jiefeng, error: `超过 ${MAX_STEPS} 步还没打完，判为卡死` };
}

export interface BatchStats {
  games: number;
  errors: string[];
  doubleDowns: number;
  jiefeng: number;
  bombs: number;
  wildSubstitutions: number;
  maxSteps: number;
}

/** 连打一批（种子 from..to），汇总错误和覆盖到的情形。 */
export function selfPlayBatch(from: number, to: number): BatchStats {
  const stats: BatchStats = { games: 0, errors: [], doubleDowns: 0, jiefeng: 0, bombs: 0, wildSubstitutions: 0, maxSteps: 0 };
  for (let seed = from; seed <= to; seed += 1) {
    const report = selfPlay(seed);
    stats.games += 1;
    if (report.error) stats.errors.push(`种子 ${seed}：${report.error}`);
    if (getDealResult(report.game.state)?.partnerFinish === 2) stats.doubleDowns += 1;
    stats.jiefeng += report.jiefeng;
    stats.maxSteps = Math.max(stats.maxSteps, report.steps);
    for (const entry of report.game.state.history) {
      if (!entry.pattern) continue;
      if (isBombLike(entry.pattern)) stats.bombs += 1;
      if (entry.pattern.wildAssignments.some((item) => !item.natural)) stats.wildSubstitutions += 1;
    }
  }
  return stats;
}
