import type { Card, CardRank } from '@/types/guandan';
import { SUIT_SYMBOLS } from '@/types/guandan';
import type { PlayerPosition } from '@/types/simulation';
import { POSITION_NAMES } from '@/types/simulation';
import { isWildCard, rankPower, STANDARD_RANKS, type StandardRank } from './guandanRules';
import { PARTNER, TURN_ORDER, type DealResult } from './guandanGame';

/** 整局规则（guandan-competition-2022-v2，Glen 2026-12-05 确认），条文见 docs/阶段4-整局规则草案.md。 */
export const MATCH_RULES = [
  '两队各有自己的级数，都从 2 开始；每一副打上一副拿头游那一队升到的级，第一副打 2。',
  '只有拿头游的一队升级：搭档二游升 3 级，三游升 2 级，末游升 1 级；升到 A 为止。',
  '过 A：打自己队 A 级的那一副里，一家拿头游、搭档不是末游，整局获胜。在对手的级上赢了不算过 A；打 A 没过就继续打 A。',
  '从第二副开始先进贡：上一副的末游把手里最大的一张牌（红桃级牌除外）交给头游。',
  '双下时两人都进贡：大的那张给头游，小的给二游；两张一样大，各自交给自己的上家。',
  '抗贡：末游一人有两张大王，或双下的两人合起来有两张大王，就不用进贡。',
  '还贡：收到贡牌的人挑一张牌面 2–10 的牌还回去（2–10 里的级牌、红桃级牌也能还）；一张都没有才还最小的一张。',
  '谁先出：单贡由进贡的人先出，双贡由交给头游的那位先出，抗贡由头游先出。',
] as const;

export type Team = 'us' | 'them';
export const TEAM_OF: Record<PlayerPosition, Team> = { self: 'us', teammate: 'us', enemy1: 'them', enemy2: 'them' };
export const TEAM_NAMES: Record<Team, string> = { us: '你们队', them: '对手' };
export type MatchLevels = Record<Team, StandardRank>;

export const FIRST_LEVEL: StandardRank = '2';
const UPGRADE_STEPS = { 2: 3, 3: 2, 4: 1 } as const;
const RETURNABLE_RANKS = new Set<string>(['2', '3', '4', '5', '6', '7', '8', '9', '10']);

/** 还贡时首选的牌面：2–10（级牌、红桃级牌按牌面点数，同样算）。 */
export function isSmallReturn(card: Card): boolean {
  return RETURNABLE_RANKS.has(card.rank);
}

function power(card: Card, level: string): number {
  return rankPower(card.rank as CardRank, level);
}

export interface DealSettlement {
  winners: Team;
  steps: 1 | 2 | 3;
  levels: MatchLevels;
  /** 下一副打的级，是赢家这一队的级。 */
  nextLevel: StandardRank;
  passedA: boolean;
  text: string;
}

/** 一副打完后结算升级。playedFor 是这一副打的是哪一队的级（第一副两队都在 2，传赢家即可）。 */
export function settleDeal(levels: MatchLevels, playedFor: Team, result: DealResult): DealSettlement {
  const winners = result.winners;
  const steps = UPGRADE_STEPS[result.partnerFinish];
  const before = levels[winners];
  const team = TEAM_NAMES[winners];
  const partnerWord = winners === 'us' ? '队友' : '搭档';
  const partnerFinishName = ['', '', '二游', '三游', '末游'][result.partnerFinish];

  if (before === 'A') {
    if (playedFor === winners && result.partnerFinish !== 4) {
      return { winners, steps, levels: { ...levels }, nextLevel: 'A', passedA: true, text: `${team}打 A 拿到头游，${partnerWord}${partnerFinishName}，过 A，整局获胜！` };
    }
    const why = playedFor !== winners
      ? `${team}已经到 A，可这一副打的是${TEAM_NAMES[playedFor]}的级，赢了也不算过 A`
      : `${team}打 A 拿到头游，但${partnerWord}是末游，没过 A`;
    return { winners, steps, levels: { ...levels }, nextLevel: 'A', passedA: false, text: `${why}；下一副打${team}的 A。` };
  }

  const index = Math.min(STANDARD_RANKS.indexOf(before) + steps, STANDARD_RANKS.length - 1);
  const after = STANDARD_RANKS[index];
  const capped = STANDARD_RANKS.indexOf(before) + steps > STANDARD_RANKS.length - 1;
  const next = { ...levels, [winners]: after };
  return {
    winners,
    steps,
    levels: next,
    nextLevel: after,
    passedA: false,
    text: `${team}拿到头游、${partnerWord}${partnerFinishName}，升 ${steps} 级：${before} → ${after}${capped ? '（升到 A 为止）' : ''}，下一副打 ${after}。`,
  };
}

/** 出牌顺序里的前一家，也就是顺时针方向的那一家。 */
export function upperOf(position: PlayerPosition): PlayerPosition {
  return TURN_ORDER[(TURN_ORDER.indexOf(position) + TURN_ORDER.length - 1) % TURN_ORDER.length];
}

/** 能拿来进贡的牌：红桃级牌以外单张牌力最大的那些（一样大的都列出，交哪张都合规）。 */
export function tributeCandidates(hand: Card[], level: string): Card[] {
  const eligible = hand.filter((card) => !isWildCard(card, level));
  const top = Math.max(...eligible.map((card) => power(card, level)));
  return eligible.filter((card) => power(card, level) === top);
}

/** 能拿来还贡的牌：牌面 2–10 的牌；一张都没有时，单张牌力最小的那些。 */
export function returnCandidates(hand: Card[], level: string): Card[] {
  const small = hand.filter((card) => RETURNABLE_RANKS.has(card.rank));
  if (small.length > 0) return small;
  const bottom = Math.min(...hand.map((card) => power(card, level)));
  return hand.filter((card) => power(card, level) === bottom);
}

export function validateReturn(hand: Card[], cardId: string, level: string): { valid: true } | { valid: false; reason: string } {
  const card = hand.find((item) => item.id === cardId);
  if (!card) return { valid: false, reason: '这张牌不在你手里' };
  if (returnCandidates(hand, level).some((item) => item.id === cardId)) return { valid: true };
  return RETURNABLE_RANKS.has(card.rank) || hand.some((item) => RETURNABLE_RANKS.has(item.rank))
    ? { valid: false, reason: '还贡要还一张 2–10 的牌' }
    : { valid: false, reason: '手里没有 2–10 的牌，要还最小的一张' };
}

export interface CardTransfer {
  from: PlayerPosition;
  to: PlayerPosition;
  card: Card;
}

export interface TributePlan {
  kind: 'single' | 'double' | 'anti';
  /** 进贡：from 交给 to。抗贡时为空。还贡方向与之相反。 */
  tributes: CardTransfer[];
  leader: PlayerPosition;
  text: string;
}

export type TributePicker = (giver: PlayerPosition, candidates: Card[]) => Card;
const firstCandidate: TributePicker = (_giver, candidates) => candidates[0];

function bigJokers(cards: Card[]): number {
  return cards.filter((card) => card.rank === 'JK').length;
}

function cardName(card: Card): string {
  return card.rank === 'JK' ? '大王' : card.rank === 'jk' ? '小王' : card.rank;
}

/** 带花色的牌名，如 ♠5；王直接叫大王、小王。 */
export function cardText(card: Card): string {
  return card.suit ? `${SUIT_SYMBOLS[card.suit]}${card.rank}` : cardName(card);
}

/** 新的一副发完牌后，按上一副名次定进贡（或抗贡）和首圈领出。pick 只在一样大的牌之间挑。 */
export function planTribute(
  previous: DealResult,
  hands: Record<PlayerPosition, Card[]>,
  level: string,
  pick: TributePicker = firstCandidate,
): TributePlan {
  const first = previous.order[0];
  const name = (position: PlayerPosition) => POSITION_NAMES[position];
  const pickChecked = (giver: PlayerPosition): Card => {
    const candidates = tributeCandidates(hands[giver], level);
    const picked = pick(giver, candidates);
    const card = picked?.id ? candidates.find((item) => item.id === picked.id) : undefined;
    if (!card) throw new Error(`${name(giver)}交的不是手里最大的牌`);
    return card;
  };

  if (previous.partnerFinish !== 2) {
    const last = TURN_ORDER.find((position) => !previous.order.slice(0, 3).includes(position)) as PlayerPosition;
    if (bigJokers(hands[last]) >= 2) {
      return { kind: 'anti', tributes: [], leader: first, text: `${name(last)}手里有两张大王，抗贡，不用进贡；${name(first)}先出。` };
    }
    const card = pickChecked(last);
    return {
      kind: 'single',
      tributes: [{ from: last, to: first, card }],
      leader: last,
      text: `${name(last)}上一副末游，把最大的 ${cardName(card)} 进贡给${name(first)}；还贡后${name(last)}先出。`,
    };
  }

  const second = PARTNER[first];
  const losers = TURN_ORDER.filter((position) => TEAM_OF[position] !== TEAM_OF[first]);
  if (bigJokers(hands[losers[0]]) + bigJokers(hands[losers[1]]) >= 2) {
    const holder = losers.find((position) => bigJokers(hands[position]) >= 2);
    const who = holder ? `${name(holder)}手里有两张大王` : `${name(losers[0])}和${name(losers[1])}各有一张大王`;
    return { kind: 'anti', tributes: [], leader: first, text: `上一副双下，${who}，抗贡，不用进贡；${name(first)}先出。` };
  }
  const [a, b] = losers.map((giver) => ({ giver, card: pickChecked(giver) }));
  const diff = power(a.card, level) - power(b.card, level);
  const tributes: CardTransfer[] = diff === 0
    ? [a, b].map(({ giver, card }) => ({ from: giver, to: upperOf(giver), card }))
    : (diff > 0 ? [a, b] : [b, a]).map(({ giver, card }, index) => ({ from: giver, to: index === 0 ? first : second, card }));
  const leader = (tributes.find((item) => item.to === first) as CardTransfer).from;
  const detail = diff === 0
    ? `两张一样大（${cardName(a.card)}），各自交给自己的上家`
    : `大的 ${cardName(tributes[0].card)} 给${name(first)}，小的 ${cardName(tributes[1].card)} 给${name(second)}`;
  return { kind: 'double', tributes, leader, text: `上一副双下，两人都进贡：${detail}；还贡后${name(leader)}先出。` };
}

export interface MatchState {
  levels: MatchLevels;
  /** 这一副打的是哪一队的级；第一副两队都在 2，为 null。 */
  playedFor: Team | null;
  /** 上一副的名次，第一副为 null（不进贡）。 */
  previous: DealResult | null;
  /** 正在打第几副，从 1 开始。 */
  dealNumber: number;
  /** 过 A 的一队；整局没结束为 null。 */
  winner: Team | null;
}

export function newMatch(): MatchState {
  return { levels: { us: FIRST_LEVEL, them: FIRST_LEVEL }, playedFor: null, previous: null, dealNumber: 1, winner: null };
}

export function matchLevel(match: MatchState): StandardRank {
  return match.playedFor ? match.levels[match.playedFor] : FIRST_LEVEL;
}

/** 一副打完：结算升级，进入下一副（或整局结束）。 */
export function advanceMatch(match: MatchState, result: DealResult): { match: MatchState; settlement: DealSettlement } {
  if (match.winner) throw new Error('整局已经结束');
  const settlement = settleDeal(match.levels, match.playedFor ?? result.winners, result);
  return {
    settlement,
    match: {
      levels: settlement.levels,
      playedFor: settlement.winners,
      previous: result,
      dealNumber: match.dealNumber + (settlement.passedA ? 0 : 1),
      winner: settlement.passedA ? settlement.winners : null,
    },
  };
}

/** 还贡：每个收贡的人还一张牌给向自己进贡的人。 */
export function expectedReturns(plan: TributePlan): { from: PlayerPosition; to: PlayerPosition }[] {
  return plan.tributes.map(({ from, to }) => ({ from: to, to: from }));
}

/** 进贡后再还贡，得到开打时的手牌；每张还贡都按规则校验，校验不过就抛错。 */
export function completeTribute(
  dealt: Record<PlayerPosition, Card[]>,
  plan: TributePlan,
  returns: CardTransfer[],
  level: string,
): Record<PlayerPosition, Card[]> {
  const afterTribute = moveCards(dealt, plan.tributes);
  const expected = expectedReturns(plan);
  if (returns.length !== expected.length
    || expected.some(({ from, to }) => returns.filter((item) => item.from === from && item.to === to).length !== 1)) {
    throw new Error('还贡的人或方向不对');
  }
  for (const item of returns) {
    const check = validateReturn(afterTribute[item.from], item.card.id ?? '', level);
    if (!check.valid) throw new Error(`${POSITION_NAMES[item.from]}还贡不合规：${check.reason}`);
  }
  return moveCards(afterTribute, returns);
}

/** 按实体牌 ID 把牌从 from 移到 to，返回新的手牌。 */
export function moveCards(hands: Record<PlayerPosition, Card[]>, transfers: CardTransfer[]): Record<PlayerPosition, Card[]> {
  const next = Object.fromEntries(TURN_ORDER.map((position) => [position, [...hands[position]]])) as Record<PlayerPosition, Card[]>;
  for (const { from, to, card } of transfers) {
    const index = next[from].findIndex((item) => item.id === card.id);
    if (!card.id || index < 0) throw new Error(`${POSITION_NAMES[from]}手里没有要交出的牌`);
    const [moved] = next[from].splice(index, 1);
    next[to].push(moved);
  }
  return next;
}
