import { canBeat, classifyHand, comparePatterns, isWildCard, rankPower, STANDARD_RANKS } from './guandanRules';
import type { HandPattern, PatternType, StandardRank } from './guandanRules';
import { PARTNER, TURN_ORDER } from './guandanGame';
import { cardText, isSmallReturn, returnCandidates } from './guandanMatch';
import type { GameAction } from './guandanGame';
import { solveHand } from './handSolver';
import { generatePlays, playSignature } from './moveGenerator';
import type { Play } from './moveGenerator';
import { describePattern } from './quiz';
import type { Card, CardRank } from '@/types/guandan';
import type { GameState, PlayerPosition } from '@/types/simulation';
import { POSITION_NAMES } from '@/types/simulation';

/**
 * 电脑玩家第一版（基础水平）。只看自己的手牌和桌面上公开的信息（上一手、各家剩几张）。
 * 规则：先用求解器把手牌规划成最少手数；领出先出小的；队友只剩一两张时送牌；
 * 下家快出完时避开他能接的牌型；跟牌用规划里刚好够大的一手，只有不多拆牌或对手快出完时才拆牌
 * （对手只剩 1–2 张时怎么拆都要拦）；炸弹留到对手快出完或自己快出完时再用；队友的牌不压；
 * 上家出小单张、小对子而下家快出完时用 A 以上的牌顶住（blockPlay）。
 * “对手快出完”看的是不压就会拿到出牌权的人：出牌的对手，或者他已出完时接风的搭档。
 */

export interface Decision {
  action: GameAction;
  play?: Play;
  /** 一句话理由，给提示和复盘用。 */
  reason: string;
}

/** 对手剩这么多张或更少时，算“快出完了”，可以拆牌、用炸弹去拦。 */
export const DANGER_CARDS = 6;
/** 跟牌时最多评估多少种“要拆牌”的出法（按牌力从小到大）。 */
const SPLIT_CANDIDATES = 5;

const BOMB_TYPES: PatternType[] = ['bomb', 'straightFlush', 'fourJokers'];

export function isBombLike(pattern: HandPattern): boolean {
  return BOMB_TYPES.includes(pattern.type);
}

function playPower(pattern: HandPattern, level: string): number {
  if (pattern.sequenceHigh) return STANDARD_RANKS.indexOf(pattern.sequenceHigh as StandardRank);
  return pattern.mainRank ? rankPower(pattern.mainRank as CardRank, level) : 99;
}

/** 从小到大：普通牌型在前（比点数），炸弹类在后（按炸弹大小顺序比）。 */
function byPower(level: string) {
  return (a: Play, b: Play) => {
    const bombA = isBombLike(a.pattern);
    const bombB = isBombLike(b.pattern);
    if (bombA !== bombB) return bombA ? 1 : -1;
    if (bombA) return comparePatterns(a.pattern, b.pattern, level) ?? 0;
    return playPower(a.pattern, level) - playPower(b.pattern, level) || b.cards.length - a.cards.length;
  };
}

function toAction(play: Play): GameAction {
  return {
    type: 'play',
    cardIds: play.cards.map((card) => card.id ?? ''),
    patternType: play.pattern.type,
    wildAssignments: play.pattern.wildAssignments,
  };
}

const planCache = new Map<string, Play[]>();

/** 手牌的规划（一种最少手数的分法）；同一手牌只算一次。 */
export function planHand(hand: Card[], level: string): Play[] {
  const key = `${level}|${hand.map((card) => card.id).sort().join(',')}`;
  const cached = planCache.get(key);
  if (cached) return cached;
  const plays = solveHand(hand, level).plays;
  if (planCache.size > 256) planCache.clear();
  planCache.set(key, plays);
  return plays;
}

/**
 * 同点数有多张实体牌时，尽量用不属于规划中炸弹/同花顺的那张，避免为了跟一手牌拆掉炸弹。
 * 换牌后再用规则引擎复核，复核不过就保留原来的选法。
 */
export function preferLooseCards(play: Play, hand: Card[], plan: Play[], level: string): Play {
  if (play.pattern.type === 'straightFlush') return play;
  const protectedIds = new Set(plan.filter((item) => isBombLike(item.pattern)).flatMap((item) => item.cards.map((card) => card.id)));
  const chosen = [...play.cards];
  const used = new Set(chosen.map((card) => card.id));
  let changed = false;
  chosen.forEach((card, index) => {
    if (isWildCard(card, level) || card.suit === null || !protectedIds.has(card.id)) return;
    const loose = hand.find((other) => !used.has(other.id) && !protectedIds.has(other.id) && other.rank === card.rank
      && other.suit !== null && !isWildCard(other, level));
    if (!loose) return;
    used.delete(card.id);
    used.add(loose.id);
    chosen[index] = loose;
    changed = true;
  });
  if (!changed) return play;
  const signature = playSignature(play.pattern);
  const pattern = classifyHand(chosen, level, play.pattern.wildAssignments).patterns.find((item) => playSignature(item) === signature);
  return pattern ? { cards: chosen, pattern } : play;
}

function nextActive(state: GameState, position: PlayerPosition): PlayerPosition | null {
  const start = TURN_ORDER.indexOf(position);
  for (let step = 1; step < TURN_ORDER.length; step += 1) {
    const candidate = TURN_ORDER[(start + step) % TURN_ORDER.length];
    if (!state.players[candidate].isOut) return candidate;
  }
  return null;
}

function isEnemy(a: PlayerPosition, b: PlayerPosition): boolean {
  return a !== b && PARTNER[a] !== b;
}

export interface Threat {
  /** 出了这手牌的人。 */
  player: PlayerPosition;
  /** 不压的话会拿到出牌权的人：出牌人自己，或者他已出完时接风的搭档。 */
  taker: PlayerPosition;
  count: number;
}

/** 这手牌没人压时，谁会拿到出牌权、他还剩几张。两人都出完时返回 null（这一副已经结束）。 */
export function threatOf(state: GameState, player: PlayerPosition): Threat | null {
  const taker = state.players[player].isOut ? PARTNER[player] : player;
  if (state.players[taker].isOut) return null;
  return { player, taker, count: state.players[taker].cardCount };
}

export function threatText(threat: Threat): string {
  const amount = `${threat.count <= DANGER_CARDS ? '只剩' : '还有'} ${threat.count} 张`;
  if (threat.player === threat.taker) return `${POSITION_NAMES[threat.player]}${amount}`;
  return `${POSITION_NAMES[threat.player]}已出完，不压就由${POSITION_NAMES[threat.taker]}接风，他${amount}`;
}

function playDecision(play: Play, reason: string): Decision {
  return { action: toAction(play), play, reason };
}

const PASS = (reason: string): Decision => ({ action: { type: 'pass' }, reason });

function smallest(hand: Card[], level: string, type: 'single' | 'pair', plan: Play[]): Play | undefined {
  const options = generatePlays(hand, level).filter((play) => play.pattern.type === type);
  return options[0] && preferLooseCards(options[0], hand, plan, level);
}

function lead(state: GameState, position: PlayerPosition, hand: Card[], plan: Play[]): Decision {
  const level = state.table.level;
  if (plan.length === 1) return playDecision(plan[0], `这一手 ${describePattern(plan[0].pattern)} 就能出完。`);

  const next = nextActive(state, position);
  const nextEnemyCount = next && isEnemy(position, next) ? state.players[next].cardCount : Infinity;
  const partner = state.players[PARTNER[position]];
  if (!partner.isOut && partner.cardCount <= 2 && nextEnemyCount !== partner.cardCount) {
    const type = partner.cardCount === 1 ? 'single' : 'pair';
    const gift = smallest(hand, level, type, plan);
    if (gift) {
      return playDecision(gift, `队友只剩 ${partner.cardCount} 张，出最小的${type === 'single' ? '单张' : '对子'}（${describePattern(gift.pattern)}）送他走。`);
    }
  }

  const normal = plan.filter((play) => !isBombLike(play.pattern)).sort(byPower(level));
  if (next && nextEnemyCount <= 2 && normal.length > 0) {
    const count = nextEnemyCount;
    const avoid: PatternType = count === 1 ? 'single' : 'pair';
    const avoidName = count === 1 ? '单张' : '对子';
    const safe = normal.filter((play) => play.pattern.type !== avoid);
    if (safe.length > 0) return playDecision(safe[0], `${POSITION_NAMES[next]}只剩 ${count} 张，不出${avoidName}，先出 ${describePattern(safe[0].pattern)}。`);
    const all = generatePlays(hand, level).sort(byPower(level));
    const other = all.find((play) => play.pattern.type !== avoid && !isBombLike(play.pattern));
    if (other) {
      const play = preferLooseCards(other, hand, plan, level);
      return playDecision(play, `${POSITION_NAMES[next]}只剩 ${count} 张，不出${avoidName}，拆出 ${describePattern(play.pattern)} 先出。`);
    }
    const same = all.filter((play) => play.pattern.type === avoid);
    const biggest = preferLooseCards(same[same.length - 1], hand, plan, level);
    return playDecision(biggest, `${POSITION_NAMES[next]}只剩 ${count} 张，可手里只能出${avoidName}，那就出最大的 ${describePattern(biggest.pattern)}。`);
  }

  if (normal.length > 0) return playDecision(normal[0], `先出最小的一手：${describePattern(normal[0].pattern)}。`);
  const bombs = plan.slice().sort(byPower(level));
  return playDecision(bombs[0], `只剩炸弹了，先出小的 ${describePattern(bombs[0].pattern)}。`);
}

/** 下家剩这么多张或更少时，上家出的小单张、小对子要顶住。 */
export const BLOCK_NEXT_CARDS = 5;

/**
 * 顶牌（阶段 8，Glen 2026-12-14 定）：上家出了 2–10 的小单张或小对子（不是级牌），下家没出完、只剩 ≤ 5 张
 * 且张数够接这一手，队友没有只剩 1、2 张，就用同类牌里 A 以上（A、级牌、王）的一手顶住，别让下家顺手走小牌。
 * 不用逢人配，不动组好的炸弹，剩下的牌最多多出 1 手、炸弹不能变少；按实体牌逐张（逐对）试，
 * 先挑剩下的牌重新组好后手数少的（尽量别拆，Glen 2026-12-14 定），一样时挑小的。找不到这样的牌返回 null。
 */
export function blockPlay(state: GameState, position: PlayerPosition): Play | null {
  const last = state.table.lastHand;
  const previous = last?.pattern;
  if (!last || !previous || (previous.type !== 'single' && previous.type !== 'pair')) return null;
  const level = state.table.level;
  const index = TURN_ORDER.indexOf(position);
  const prev = TURN_ORDER[(index + TURN_ORDER.length - 1) % TURN_ORDER.length];
  const next = state.players[TURN_ORDER[(index + 1) % TURN_ORDER.length]];
  if (last.player !== prev || next.isOut || next.cardCount > BLOCK_NEXT_CARDS || next.cardCount < last.cards.length) return null;
  const partner = state.players[PARTNER[position]];
  if (!partner.isOut && partner.cardCount <= 2) return null;
  const rank = previous.mainRank as string;
  if (!/^(10|[2-9])$/.test(rank) || rank === level) return null;

  const hand = state.players[position].cards;
  const plan = planHand(hand, level);
  const planBombs = plan.filter((play) => isBombLike(play.pattern)).length;
  const protectedIds = new Set(plan.filter((play) => isBombLike(play.pattern)).flatMap((play) => play.cards.map((card) => card.id)));
  const aPower = rankPower('A', level);
  const groups = new Map<string, Card[]>();
  for (const card of hand) {
    if (isWildCard(card, level) || protectedIds.has(card.id) || rankPower(card.rank as CardRank, level) < aPower) continue;
    groups.set(card.rank, [...(groups.get(card.rank) ?? []), card]);
  }
  const candidates = [...groups.values()].flatMap((group) => (previous.type === 'single'
    ? group.map((card) => [card])
    : group.flatMap((card, i) => group.slice(i + 1).map((other) => [card, other]))));
  const blocks = candidates
    .filter((cards) => cards.length < hand.length)
    .map((cards) => ({ cards, pattern: classifyHand(cards, level).patterns.find((pattern) => pattern.type === previous.type) }))
    .filter((play): play is Play => !!play.pattern && canBeat(play.pattern, previous, level))
    .map((play) => {
      const used = new Set(play.cards.map((card) => card.id));
      return { play, rest: planHand(hand.filter((card) => !used.has(card.id)), level) };
    })
    .filter(({ rest }) => rest.length + 1 - plan.length <= 1 && rest.filter((item) => isBombLike(item.pattern)).length >= planBombs)
    .sort((a, b) => a.rest.length - b.rest.length || byPower(level)(a.play, b.play));
  return blocks[0]?.play ?? null;
}

function follow(state: GameState, position: PlayerPosition, hand: Card[], plan: Play[]): Decision {
  const level = state.table.level;
  const last = state.table.lastHand!;
  const previous = last.pattern;
  if (!previous) return PASS('看不清上一手，先过。');
  const options = generatePlays(hand, level, previous);
  if (options.length === 0) return PASS(`压不住 ${describePattern(previous)}。`);

  const finishing = options.find((play) => play.cards.length === hand.length);
  if (finishing) return playDecision(finishing, `用 ${describePattern(finishing.pattern)} 压上去正好出完。`);

  if (!isEnemy(position, last.player)) return PASS('这是队友出的牌，不压队友。');

  const block = blockPlay(state, position);
  if (block) {
    const count = state.players[TURN_ORDER[(TURN_ORDER.indexOf(position) + 1) % TURN_ORDER.length]].cardCount;
    const name = previous.type === 'single' ? '单张' : '对子';
    const levelTag = block.pattern.mainRank === level ? '（级牌）' : '';
    return playDecision(block, `下家只剩 ${count} 张，上家出的是小${name}，用 ${describePattern(block.pattern)}${levelTag} 顶住，别让下家顺手走小牌。`);
  }

  const threat = threatOf(state, last.player);
  const urgent = !!threat && threat.count <= DANGER_CARDS;
  const planBeats = plan.filter((play) => canBeat(play.pattern, previous, level)).sort(byPower(level));
  const planNormal = planBeats.find((play) => !isBombLike(play.pattern));
  if (planNormal) return playDecision(planNormal, `用刚好够大的 ${describePattern(planNormal.pattern)} 压，不用拆别的牌。`);

  const allowedExtra = threat && threat.count <= 2 ? Infinity : urgent ? 1 : 0;
  let firstSplit: { play: Play; extra: number } | undefined;
  for (const option of options.filter((play) => !isBombLike(play.pattern)).slice(0, SPLIT_CANDIDATES)) {
    const play = preferLooseCards(option, hand, plan, level);
    const used = new Set(play.cards.map((card) => card.id));
    const rest = hand.filter((card) => !used.has(card.id));
    const extra = planHand(rest, level).length + 1 - plan.length;
    firstSplit ??= { play, extra };
    if (extra <= allowedExtra) {
      return playDecision(play, extra <= 0
        ? `拆出 ${describePattern(play.pattern)} 来压，剩下的牌不会更难出。`
        : `${threatText(threat!)}，拆牌也要拦：${describePattern(play.pattern)}。`);
    }
  }

  const bombs = options.filter((play) => isBombLike(play.pattern)).sort(byPower(level));
  if (bombs.length > 0 && (urgent || plan.length <= 3)) {
    const bomb = planBeats.find((play) => isBombLike(play.pattern)) ?? preferLooseCards(bombs[0], hand, plan, level);
    return playDecision(bomb, urgent
      ? `${threatText(threat!)}，用 ${describePattern(bomb.pattern)} 抢回出牌权。`
      : `自己快出完了，用 ${describePattern(bomb.pattern)} 抢出牌权。`);
  }
  if (urgent && firstSplit) {
    return PASS(`${threatText(threat!)}。能压的 ${describePattern(firstSplit.play.pattern)} 要拆开手里组好的牌，会多出 ${firstSplit.extra} 手，又没有炸弹，只好先过。`);
  }
  const split = firstSplit
    ? `能用 ${describePattern(firstSplit.play.pattern)} 压，但要拆开手里组好的牌，会多出 ${firstSplit.extra} 手`
    : '只有炸弹能压';
  return PASS(`${split}；${threat ? `${threatText(threat)}，不急` : '不急'}${bombs.length > 0 ? '，炸弹先留着' : ''}，先过。`);
}

/** 这张牌在手牌规划里属于哪种组合：0 = 单张，1 = 普通组合，2 = 炸弹类。 */
function breakCost(card: Card, plan: Play[]): 0 | 1 | 2 {
  const play = plan.find((item) => item.cards.some((other) => other.id === card.id));
  if (!play || play.cards.length === 1) return 0;
  return isBombLike(play.pattern) ? 2 : 1;
}

/** 进贡时一样大的牌里挑一张：尽量不拆规划里的炸弹、同花顺和其他组合。 */
export function chooseTributeCard(hand: Card[], candidates: Card[], level: string): Card {
  if (candidates.length === 1) return candidates[0];
  const plan = planHand(hand, level);
  return [...candidates].sort((a, b) => breakCost(a, plan) - breakCost(b, plan))[0];
}

export interface ReturnChoice {
  card: Card;
  reason: string;
}

/** 还掉这张牌的代价：0 = 闲着的单张，1 = 拆普通组合，2 = 送出级牌（单张仅次于大小王），3 = 拆炸弹。 */
function returnCost(card: Card, plan: Play[], level: string): 0 | 1 | 2 | 3 {
  const cost = breakCost(card, plan);
  if (cost === 2) return 3;
  return card.rank === level ? 2 : cost;
}

/** 还贡挑哪张：不把逢人配还给对手；先还闲着的单张，再拆普通组合，再送级牌，最后才拆炸弹；同类里还最小的。 */
export function chooseReturnCard(hand: Card[], level: string): ReturnChoice {
  const candidates = returnCandidates(hand, level);
  const natural = candidates.filter((card) => !isWildCard(card, level));
  const plan = planHand(hand, level);
  if (natural.length === 0) {
    const card = candidates[0];
    return {
      card,
      reason: hand.some(isSmallReturn)
        ? `手里 2–10 的牌只有逢人配 ${cardText(card)}，按规则只能还它。`
        : `手里没有 2–10 的牌，按规则还最小的 ${cardText(card)}。`,
    };
  }
  const [card] = [...natural].sort((a, b) =>
    returnCost(a, plan, level) - returnCost(b, plan, level) || rankPower(a.rank as CardRank, level) - rankPower(b.rank as CardRank, level));
  const name = cardText(card);
  if (!hand.some(isSmallReturn)) return { card, reason: `手里没有 2–10 的牌，按规则还最小的 ${name}。` };
  const wildNote = natural.length < candidates.length ? '（逢人配留着自己用）' : '';
  const reasons = [
    `还 ${name}：在不拆组合的 2–10 单张里挑最小的一张${wildNote}。`,
    `还 ${name}：2–10 里没有闲着的单张${wildNote}，只好从组合里拆最小的一张。`,
    `还 ${name}：2–10 里没有不拆炸弹的普通牌${wildNote}，只好还一张级牌。`,
    `还 ${name}：2–10 的牌都在炸弹里${wildNote}，只能拆炸弹。`,
  ];
  return { card, reason: reasons[returnCost(card, plan, level)] };
}

/** 当前玩家该怎么走（电脑玩家的决定，也是给使用者的“建议”）。 */
export function decideAction(state: GameState, position: PlayerPosition): Decision {
  const hand = state.players[position].cards;
  const plan = planHand(hand, state.table.level);
  const last = state.table.lastHand;
  if (!last || last.player === position) return lead(state, position, hand, plan);
  return follow(state, position, hand, plan);
}
