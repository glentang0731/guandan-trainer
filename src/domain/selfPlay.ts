import { applyGameAction, createTableGame, getDealResult, PARTNER, TURN_ORDER } from './guandanGame';
import type { DealResult, DealStart, TableGame } from './guandanGame';
import { advanceMatch, newMatch, TEAM_OF } from './guandanMatch';
import type { CardTransfer, DealSettlement, MatchState, TributePlan } from './guandanMatch';
import { isWildCard, rankPower, STANDARD_RANKS } from './guandanRules';
import { prepareDeal } from './matchTable';
import { decideAction, isBombLike } from './tableAI';
import type { Card, CardRank } from '@/types/guandan';
import type { PlayerPosition } from '@/types/simulation';

/** 一副正常打完远用不了这么多步；超过就算卡死。 */
export const MAX_STEPS = 1000;
/** 一局正常远打不到这么多副；超过就算整局卡死。 */
export const MAX_DEALS = 300;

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

/** 四家都由电脑玩家出牌，把这一副打完。每一步都经状态机校验。 */
export function playOut(game: TableGame): SelfPlayReport {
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

/** 单副练习：按种子随机级牌和先出的人，打完一副。 */
export function selfPlay(seed: number): SelfPlayReport {
  return playOut(createTableGame(seed));
}

const power = (card: Card, level: string) => rankPower(card.rank as CardRank, level);
const bigJokers = (cards: Card[]) => cards.filter((card) => card.rank === 'JK').length;

/** 不借用 planTribute 的写法，直接对照规则条文核对进贡、抗贡和首圈领出。 */
function auditTribute(previous: DealResult, dealt: Record<PlayerPosition, Card[]>, plan: TributePlan, level: string): string | undefined {
  const first = previous.order[0];
  const doubleDown = previous.partnerFinish === 2;
  const givers = doubleDown
    ? TURN_ORDER.filter((position) => TEAM_OF[position] !== TEAM_OF[first])
    : [previous.order[3]];
  const jokers = givers.reduce((sum, giver) => sum + bigJokers(dealt[giver]), 0);
  if ((jokers >= 2) !== (plan.kind === 'anti')) return `抗贡判断不对（进贡方大王 ${jokers} 张，判为 ${plan.kind}）`;
  if (plan.kind === 'anti') return plan.tributes.length === 0 && plan.leader === first ? undefined : '抗贡时不进贡，由头游先出';
  if (plan.kind !== (doubleDown ? 'double' : 'single')) return `应为${doubleDown ? '双贡' : '单贡'}`;
  if (plan.tributes.length !== givers.length || givers.some((giver) => !plan.tributes.some((item) => item.from === giver))) return '进贡的人不对';
  for (const { from, card } of plan.tributes) {
    if (!dealt[from].some((item) => item.id === card.id)) return '贡牌不在进贡者手里';
    if (isWildCard(card, level)) return '红桃级牌不能进贡';
    if (dealt[from].some((item) => !isWildCard(item, level) && power(item, level) > power(card, level))) return '贡牌不是最大的一张';
  }
  if (!doubleDown) {
    return plan.tributes[0].to === first && plan.leader === givers[0] ? undefined : '单贡应交给头游、由进贡者先出';
  }
  const [a, b] = plan.tributes;
  const tie = power(a.card, level) === power(b.card, level);
  for (const item of plan.tributes) {
    const other = item === a ? b : a;
    const upper = TURN_ORDER[(TURN_ORDER.indexOf(item.from) + 3) % 4];
    const expected = tie ? upper : power(item.card, level) > power(other.card, level) ? first : PARTNER[first];
    if (item.to !== expected) return `双贡交错了人（${item.from} 应交给 ${expected}）`;
  }
  const toFirst = plan.tributes.find((item) => item.to === first);
  return toFirst && plan.leader === toFirst.from ? undefined : '双贡后应由交给头游的人先出';
}

function auditReturn(hand: Card[], card: Card, level: string): string | undefined {
  const small = (item: Card) => ['2', '3', '4', '5', '6', '7', '8', '9', '10'].includes(item.rank);
  if (!hand.some((item) => item.id === card.id)) return '还的牌不在收贡者手里';
  if (small(card)) return undefined;
  if (hand.some(small)) return `手里有 2–10 的牌却还了 ${card.rank}`;
  return hand.some((item) => power(item, level) < power(card, level)) ? '没有 2–10 时应还最小的牌' : undefined;
}

type HandIds = Record<PlayerPosition, string[]>;

/** 按牌 ID 自己重放进贡、还贡（不调用 moveCards / completeTribute）；交出的牌不在手里时返回原因。 */
function replayTransfers(hands: HandIds, transfers: CardTransfer[]): HandIds | string {
  const next = Object.fromEntries(TURN_ORDER.map((position) => [position, [...hands[position]]])) as HandIds;
  for (const { from, to, card } of transfers) {
    const index = next[from].indexOf(card.id as string);
    if (index < 0) return `${from} 手里没有要交出的 ${card.rank}`;
    next[from].splice(index, 1);
    next[to].push(card.id as string);
  }
  return next;
}

const sameIds = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

/** 直接按条文重算升级结果（不调用 settleDeal），逐项对照。 */
function auditSettlement(before: MatchState, result: DealResult, after: MatchState): string | undefined {
  const winners = TEAM_OF[result.order[0]];
  const losers = winners === 'us' ? 'them' : 'us';
  const steps = result.partnerFinish === 2 ? 3 : result.partnerFinish === 3 ? 2 : 1;
  const playedFor = before.playedFor ?? winners;
  const from = STANDARD_RANKS.indexOf(before.levels[winners]);
  const passed = from === STANDARD_RANKS.length - 1 && playedFor === winners && result.partnerFinish !== 4;
  const level = STANDARD_RANKS[Math.min(from + steps, STANDARD_RANKS.length - 1)];
  if (after.levels[losers] !== before.levels[losers]) return '输的一队级数变了';
  if (after.levels[winners] !== level) return `赢家应升到 ${level}，实际 ${after.levels[winners]}`;
  if (after.winner !== (passed ? winners : null)) return passed ? '应判过 A' : '不应判过 A';
  if (after.playedFor !== winners) return '下一副应打赢家的级';
  if (after.previous !== result) return '没记下这一副的名次';
  if (after.dealNumber !== before.dealNumber + (passed ? 0 : 1)) return '副数不对';
  return undefined;
}

export interface MatchDealReport extends SelfPlayReport {
  dealNumber: number;
  plan: TributePlan | null;
  settlement?: DealSettlement;
  match: MatchState;
}

/** 电脑四家连打一整局：每副按整局规则进贡、还贡、开打、升级，一副产出一份报告，直到过 A。 */
export function* selfPlayMatch(matchSeed: number, maxDeals = MAX_DEALS): Generator<MatchDealReport> {
  let match = newMatch();
  while (!match.winner) {
    const dealNumber = match.dealNumber;
    const seed = matchSeed * 1000 + dealNumber;
    let plan: TributePlan | null = null;
    const fail = (error: string, game = createTableGame(seed)): MatchDealReport => ({ game, steps: 0, jiefeng: 0, error, dealNumber, plan, match });
    let start: DealStart;
    try {
      const prepared = prepareDeal(match, seed, null);
      plan = prepared.plan;
      if (!prepared.start || prepared.pending) return yield fail(`第 ${dealNumber} 副没有人挑牌却停住了`);
      if (prepared.level !== (match.playedFor ? match.levels[match.playedFor] : '2')) return yield fail(`第 ${dealNumber} 副打错了级`);
      if (prepared.start.level !== prepared.level) return yield fail(`第 ${dealNumber} 副开打的级牌不对`);
      const dealtIds = Object.fromEntries(TURN_ORDER.map((position) => [position, prepared.dealt[position].map((card) => card.id as string)])) as HandIds;
      let expected = dealtIds;
      if (match.previous) {
        if (!plan) return yield fail(`第 ${dealNumber} 副应该进贡`);
        const tributeError = auditTribute(match.previous, prepared.dealt, plan, prepared.level);
        if (tributeError) return yield fail(`第 ${dealNumber} 副进贡：${tributeError}`);
        const afterTributeIds = replayTransfers(dealtIds, plan.tributes);
        if (typeof afterTributeIds === 'string') return yield fail(`第 ${dealNumber} 副进贡：${afterTributeIds}`);
        const byId = new Map(TURN_ORDER.flatMap((position) => prepared.dealt[position]).map((card) => [card.id as string, card]));
        if (prepared.returns.length !== plan.tributes.length || new Set(prepared.returns.map((item) => item.from)).size !== prepared.returns.length) {
          return yield fail(`第 ${dealNumber} 副还贡张数不对`);
        }
        for (const item of prepared.returns) {
          const giver = plan.tributes.find((tribute) => tribute.to === item.from);
          if (!giver || giver.from !== item.to) return yield fail(`第 ${dealNumber} 副还贡还错了人`);
          const hand = afterTributeIds[item.from].map((id) => byId.get(id) as Card);
          const returnError = auditReturn(hand, item.card, prepared.level);
          if (returnError) return yield fail(`第 ${dealNumber} 副还贡：${returnError}`);
        }
        const afterReturnIds = replayTransfers(afterTributeIds, prepared.returns);
        if (typeof afterReturnIds === 'string') return yield fail(`第 ${dealNumber} 副还贡：${afterReturnIds}`);
        expected = afterReturnIds;
        if (prepared.start.leader !== plan.leader) return yield fail(`第 ${dealNumber} 副先出的人不对`);
      } else if (plan) {
        return yield fail('第一副不应进贡');
      }
      const opening = prepared.start;
      const wrongHand = TURN_ORDER.find((position) => !sameIds(opening.hands[position].map((card) => card.id as string), expected[position]));
      if (wrongHand) return yield fail(`第 ${dealNumber} 副开打时 ${wrongHand} 的手牌和进贡、还贡对不上`);
      start = prepared.start;
    } catch (error) {
      return yield fail(`第 ${dealNumber} 副进贡出错：${(error as Error).message}`);
    }

    const report = playOut(createTableGame(seed, start));
    const result = getDealResult(report.game.state);
    if (report.error || !result) return yield { ...report, error: `第 ${dealNumber} 副：${report.error ?? '没有名次'}`, dealNumber, plan, match };
    const advanced = advanceMatch(match, result);
    const settleError = auditSettlement(match, result, advanced.match);
    if (settleError) return yield { ...report, error: `第 ${dealNumber} 副升级结算不对：${settleError}`, dealNumber, plan, match };
    match = advanced.match;
    const stalled = !match.winner && dealNumber >= maxDeals ? `打了 ${maxDeals} 副还没有人过 A，判为整局卡死` : undefined;
    yield { ...report, error: stalled, dealNumber, plan, settlement: advanced.settlement, match };
    if (stalled) return;
  }
}

export interface BatchStats {
  games: number;
  errors: string[];
  doubleDowns: number;
  jiefeng: number;
  bombs: number;
  wildSubstitutions: number;
  maxSteps: number;
  singleTributes: number;
  doubleTributes: number;
  antiTributes: number;
  matchesWon: number;
}

export function emptyStats(): BatchStats {
  return { games: 0, errors: [], doubleDowns: 0, jiefeng: 0, bombs: 0, wildSubstitutions: 0, maxSteps: 0, singleTributes: 0, doubleTributes: 0, antiTributes: 0, matchesWon: 0 };
}

/** 把一副的报告计入汇总。 */
export function addReport(stats: BatchStats, report: SelfPlayReport & { plan?: TributePlan | null; match?: MatchState }, label: string): void {
  stats.games += 1;
  if (report.error) stats.errors.push(`${label}：${report.error}`);
  if (getDealResult(report.game.state)?.partnerFinish === 2) stats.doubleDowns += 1;
  stats.jiefeng += report.jiefeng;
  stats.maxSteps = Math.max(stats.maxSteps, report.steps);
  for (const entry of report.game.state.history) {
    if (!entry.pattern) continue;
    if (isBombLike(entry.pattern)) stats.bombs += 1;
    if (entry.pattern.wildAssignments.some((item) => !item.natural)) stats.wildSubstitutions += 1;
  }
  if (report.plan?.kind === 'single') stats.singleTributes += 1;
  if (report.plan?.kind === 'double') stats.doubleTributes += 1;
  if (report.plan?.kind === 'anti') stats.antiTributes += 1;
  if (report.match?.winner && !report.error) stats.matchesWon += 1;
}

/** 单副连打一批（种子 from..to），汇总错误和覆盖到的情形。 */
export function selfPlayBatch(from: number, to: number): BatchStats {
  const stats = emptyStats();
  for (let seed = from; seed <= to; seed += 1) addReport(stats, selfPlay(seed), `种子 ${seed}`);
  return stats;
}
