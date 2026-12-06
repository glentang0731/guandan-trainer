import type { Card } from '@/types/guandan';
import type { GameState, PlayerPosition } from '@/types/simulation';
import { createTableGame, dealBySeed, getDealResult, PARTNER, TURN_ORDER } from './guandanGame';
import type { DealStart, TableGame } from './guandanGame';
import {
  advanceMatch,
  completeTribute,
  expectedReturns,
  matchLevel,
  moveCards,
  newMatch,
  planTribute,
  settleDeal,
  TEAM_OF,
  tributeCandidates,
  validateReturn,
} from './guandanMatch';
import type { CardTransfer, DealSettlement, MatchState, Team, TributePlan } from './guandanMatch';
import { RULESET_ID, STANDARD_RANKS } from './guandanRules';
import type { StandardRank } from './guandanRules';
import { chooseReturnCard, chooseTributeCard } from './tableAI';
import { replayFinalState } from './tableCoach';

/** 你在这一副开打前要做的事；null 表示不用做或已经做完。 */
export type PendingChoice =
  | { kind: 'tribute'; to: PlayerPosition; candidates: Card[]; double: boolean }
  | { kind: 'return'; to: PlayerPosition; received: Card; hand: Card[] };

export interface PreparedDeal {
  level: StandardRank;
  dealt: Record<PlayerPosition, Card[]>;
  /** 第一副没有进贡，为 null。 */
  plan: TributePlan | null;
  /** 已经定下的还贡（电脑的，加上你已挑好的）。 */
  returns: CardTransfer[];
  pending: PendingChoice | null;
  /** 进贡、还贡都定好后才有：开打时的级牌、手牌和先出的人。 */
  start: DealStart | null;
}

export interface HumanChoices {
  tributeId?: string;
  returnId?: string;
}

/**
 * 按整局规则开一副：发牌 → 定进贡（或抗贡）→ 还贡 → 得到开打局面。
 * human 是由人来挑贡牌/还牌的座位（null 表示四家都是电脑）；人还没挑时停在 pending。
 * 一样大的贡牌只有花色不同才让人挑；牌面完全相同（如两张小王）直接替他交。
 */
export function prepareDeal(match: MatchState, seed: number, human: PlayerPosition | null, choices: HumanChoices = {}): PreparedDeal {
  const level = matchLevel(match);
  const initial = dealBySeed(seed);
  const dealt = initial.hands;
  if (!match.previous) {
    if (choices.tributeId !== undefined || choices.returnId !== undefined) throw new Error('第一副不进贡');
    return { level, dealt, plan: null, returns: [], pending: null, start: { level, hands: dealt, leader: initial.leader } };
  }

  const previous = match.previous;
  const aiPick = (giver: PlayerPosition, candidates: Card[]) => chooseTributeCard(dealt[giver], candidates, level);
  const preview = planTribute(previous, dealt, level, aiPick);
  const humanGives = human ? preview.tributes.find((item) => item.from === human) : undefined;
  const humanCandidates = human && humanGives ? tributeCandidates(dealt[human], level) : [];
  const humanPicks = new Set(humanCandidates.map((card) => `${card.rank}|${card.suit}`)).size > 1;
  if (choices.tributeId !== undefined && !humanPicks) throw new Error('这一副不用你挑贡牌');
  if (humanGives && humanPicks && choices.tributeId === undefined) {
    if (choices.returnId !== undefined) throw new Error('这一副不用你还贡');
    return { level, dealt, plan: null, returns: [], pending: { kind: 'tribute', to: humanGives.to, candidates: humanCandidates, double: preview.kind === 'double' }, start: null };
  }
  const plan = choices.tributeId !== undefined
    ? planTribute(previous, dealt, level, (giver, candidates) =>
      giver === human ? (candidates.find((card) => card.id === choices.tributeId) as Card) : aiPick(giver, candidates))
    : preview;

  const afterTribute = moveCards(dealt, plan.tributes);
  const expected = expectedReturns(plan);
  const returns: CardTransfer[] = expected
    .filter(({ from }) => from !== human)
    .map(({ from, to }) => ({ from, to, card: chooseReturnCard(afterTribute[from], level).card }));
  const humanReturn = expected.find(({ from }) => from === human);
  if (choices.returnId !== undefined && !humanReturn) throw new Error('这一副不用你还贡');
  if (humanReturn) {
    if (choices.returnId === undefined) {
      const received = plan.tributes.find((item) => item.to === human)?.card as Card;
      return { level, dealt, plan, returns, pending: { kind: 'return', to: humanReturn.to, received, hand: afterTribute[humanReturn.from] }, start: null };
    }
    const check = validateReturn(afterTribute[humanReturn.from], choices.returnId, level);
    if (!check.valid) throw new Error(check.reason);
    const card = afterTribute[humanReturn.from].find((item) => item.id === choices.returnId) as Card;
    returns.push({ ...humanReturn, card });
  }
  return { level, dealt, plan, returns, pending: null, start: { level, hands: completeTribute(dealt, plan, returns, level), leader: plan.leader } };
}

export interface MatchLogEntry {
  dealNumber: number;
  level: StandardRank;
  playedFor: Team | null;
  /** 这一副的名次一句话。 */
  result: string;
  /** 升级结算一句话。 */
  settlement: string;
}

/** 本地存的一整局：只存种子和你的选择，打开时重算并重放校验。 */
export interface MatchSave {
  rulesetId: string;
  match: MatchState;
  /** 当前这一副的发牌种子。 */
  seed: number;
  choices: HumanChoices;
  /** 还没开打为 null。 */
  state: GameState | null;
  log: MatchLogEntry[];
}

export function newMatchSave(seed: number): MatchSave {
  return { rulesetId: RULESET_ID, match: newMatch(), seed, choices: {}, state: null, log: [] };
}

export interface MatchView {
  save: MatchSave;
  prepared: PreparedDeal | null;
  /** 开打后（含这一副已打完）才有。 */
  game: TableGame | null;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const TEAMS: readonly (Team | null)[] = ['us', 'them', null];
const isRank = (value: unknown) => STANDARD_RANKS.includes(value as StandardRank);
const isTeam = (value: unknown) => TEAMS.includes(value as Team | null);
const isDealNumber = (value: unknown) => Number.isSafeInteger(value) && (value as number) >= 1;

/** 上一副名次要能按规则算进贡：座位不重复、头游定赢家、搭档名次和 order 对得上。 */
function isDealResult(value: unknown): boolean {
  if (!isObject(value) || !Array.isArray(value.order)) return false;
  const order = value.order as PlayerPosition[];
  const finish = value.partnerFinish;
  if (finish !== 2 && finish !== 3 && finish !== 4) return false;
  if (!order.every((position) => TURN_ORDER.includes(position)) || new Set(order).size !== order.length) return false;
  if (order.length < (finish === 2 ? 2 : 3)) return false;
  if (value.winners !== TEAM_OF[order[0]]) return false;
  const partnerIndex = order.indexOf(PARTNER[order[0]]);
  return finish === 4 ? partnerIndex === -1 || partnerIndex === 3 : partnerIndex === finish - 1;
}

/** 本地存档可能被改坏：先核对结构和整局状态的基本不变量。 */
function checkSaveShape(save: MatchSave): void {
  if (!isObject(save)) throw new Error('整局存档格式不对');
  const { match, choices, log, state } = save as unknown as Record<string, unknown>;
  const ok = Number.isSafeInteger(save.seed)
    && isObject(choices)
    && Object.values(choices).every((id) => id === undefined || typeof id === 'string')
    && Array.isArray(log)
    && log.every((entry) => isObject(entry) && isDealNumber(entry.dealNumber) && isRank(entry.level) && isTeam(entry.playedFor)
      && typeof entry.result === 'string' && typeof entry.settlement === 'string')
    && (state === null || (isObject(state) && isObject(state.table) && Array.isArray(state.history)))
    && isObject(match)
    && isObject(match.levels)
    && isRank(match.levels.us)
    && isRank(match.levels.them)
    && isTeam(match.playedFor)
    && isTeam(match.winner)
    && isDealNumber(match.dealNumber)
    && (match.previous === null) === (match.playedFor === null)
    && (match.previous === null || isDealResult(match.previous));
  if (!ok) throw new Error('整局存档格式不对');
}

/**
 * 训练页只读看一眼：有一局能接着打（整局部分完好、规则版本对、还没人过 A）就返回它的整局状态。
 * 只坏了选择或出牌进度时 restoreMatch 仍会接着这一局，所以这里不看这两项。
 */
export function peekActiveMatch(saved: MatchSave | null | undefined): MatchState | null {
  try {
    if (!saved) return null;
    checkSaveShape({ ...saved, choices: {}, state: null });
    return saved.rulesetId === RULESET_ID && !saved.match.winner ? saved.match : null;
  } catch {
    return null;
  }
}

/** 从存档重算当前局面；存档格式或规则版本不对、选择不合规、出牌重放不通都会抛错。 */
export function resolveMatch(save: MatchSave): MatchView {
  checkSaveShape(save);
  if (save.rulesetId !== RULESET_ID) throw new Error('整局存档的规则版本不一致');
  if (save.match.winner) return { save, prepared: null, game: null };
  const prepared = prepareDeal(save.match, save.seed, 'self', save.choices);
  if (!save.state) return { save, prepared, game: null };
  if (!prepared.start) throw new Error('还没进贡完却有出牌进度');
  const game = { ...createTableGame(save.seed, prepared.start), state: save.state };
  if (save.state.table.rulesetId !== RULESET_ID) throw new Error('牌局的规则版本不一致');
  const canonical = (state: GameState) =>
    JSON.stringify(state, (key, value) => (key === 'cardIds' && Array.isArray(value) ? [...value].sort() : value));
  if (canonical(replayFinalState(game)) !== canonical(save.state)) throw new Error('出牌进度和记录对不上');
  return { save, prepared, game };
}

/**
 * 打开整局：存档能用就接着打；出牌进度对不上就保留进贡选择、从开打前重来；
 * 选择也不合规就保留级数、从这一副开头重来；整局都坏了才重开一局。
 */
export function restoreMatch(saved: MatchSave | null | undefined, freshSeed: number): MatchView {
  if (saved) {
    const attempts = [saved, { ...saved, state: null }, { ...saved, choices: {}, state: null }];
    for (const attempt of attempts) {
      try {
        return resolveMatch(attempt);
      } catch {
        // 退一步再试
      }
    }
  }
  return resolveMatch(newMatchSave(freshSeed));
}

/** 这一副打完、还没进下一副时，先算出升级结算给你看。 */
export function previewSettlement(save: MatchSave): DealSettlement | null {
  const result = save.state ? getDealResult(save.state) : null;
  return result ? settleDeal(save.match.levels, save.match.playedFor ?? result.winners, result) : null;
}

export function chooseTribute(save: MatchSave, cardId: string): MatchSave {
  const next = { ...save, choices: { ...save.choices, tributeId: cardId } };
  prepareDeal(next.match, next.seed, 'self', next.choices);
  return next;
}

/** 你挑的还贡不合规时返回原因，不改存档。 */
export function chooseReturn(save: MatchSave, cardId: string): { save: MatchSave } | { error: string } {
  const next = { ...save, choices: { ...save.choices, returnId: cardId } };
  try {
    prepareDeal(next.match, next.seed, 'self', next.choices);
    return { save: next };
  } catch (error) {
    return { error: (error as Error).message };
  }
}

export function startPlay(save: MatchSave): MatchSave {
  const prepared = prepareDeal(save.match, save.seed, 'self', save.choices);
  if (!prepared.start) throw new Error('进贡还没做完，不能开打');
  return { ...save, state: createTableGame(save.seed, prepared.start).state };
}

/** 这一副打完后进入下一副（或整局结束），并记一笔级数变化。 */
export function nextDeal(save: MatchSave, nextSeed: number): MatchSave {
  const result = save.state ? getDealResult(save.state) : null;
  if (!result) throw new Error('这一副还没打完');
  const { match, settlement } = advanceMatch(save.match, result);
  const entry: MatchLogEntry = {
    dealNumber: save.match.dealNumber,
    level: matchLevel(save.match),
    playedFor: save.match.playedFor,
    result: result.summary,
    settlement: settlement.text,
  };
  return { ...save, match, seed: nextSeed, choices: {}, state: null, log: [...save.log, entry] };
}
