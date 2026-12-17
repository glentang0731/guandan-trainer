import { canBeat, classifyHand, comparePatterns, isWildCard, rankPower, RULESET_CONFIG, STANDARD_RANKS, SUITS } from './guandanRules';
import type { HandPattern, PatternType, StandardRank } from './guandanRules';
import { PARTNER, TURN_ORDER } from './guandanGame';
import { cardText, isSmallReturn, returnCandidates } from './guandanMatch';
import type { GameAction } from './guandanGame';
import { solveHand } from './handSolver';
import { generatePlays, playSignature } from './moveGenerator';
import type { Play } from './moveGenerator';
import { describePattern } from './patternText';
import type { Card, CardRank, GameLevel, Suit } from '@/types/guandan';
import type { GameState, PlayerPosition } from '@/types/simulation';
import { POSITION_NAMES } from '@/types/simulation';

/**
 * 电脑玩家第一版（基础水平）。只看自己的手牌和桌面上公开的信息（上一手、各家剩几张）。
 * 规则：先用求解器把手牌规划成最少手数；领出先出小的；队友只剩一两张时送小单张/小对子（< A、不动规划炸弹且余牌炸弹数不减）；
 * 任一对手只剩一两张时避开他能接的牌型（兜底不依赖拆规划炸弹凑牌型）；跟牌用规划里刚好够大的一手，普通拆牌保持余牌规划炸弹数不减少、
 * 只有不多出手数或对手快出完时才拆牌（对手只剩 1–2 张时怎么拆普通牌都要拦）；炸弹对齐“炸五不炸四、打七不打八、枪打头一顺”
 * （剩 4 张只在炸完一手能出完时炸；5–7 张可炸；8 张以上留到自己 ≤ 3 手再用，但对手第一手顺子且只有炸弹压得住且非剩 8 张留炸弹时照炸）；
 * 队友的牌一般不压，但队友或上家出小单张/小对子而下家快出完时用 A 以上的牌顶住（blockPlay）。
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

const PLAN_CACHE_LIMIT = 512;
const planCache = new Map<string, Play[]>();

/** 手牌的规划（一种最少手数的分法）；同一手牌只算一次，采用 LRU 淘汰避免整表清空抖动。 */
export function planHand(hand: Card[], level: string): Play[] {
  const key = `${level}|${hand.map((card) => card.id).sort().join(',')}`;
  const cached = planCache.get(key);
  if (cached) {
    planCache.delete(key);
    planCache.set(key, cached);
    return cached;
  }
  const plays = solveHand(hand, level).plays;
  if (planCache.size >= PLAN_CACHE_LIMIT) {
    const oldest = planCache.keys().next().value;
    if (oldest !== undefined) planCache.delete(oldest);
  }
  planCache.set(key, plays);
  return plays;
}

function bombCount(plan: Play[]): number {
  return plan.filter((item) => isBombLike(item.pattern)).length;
}

function protectedBombIds(plan: Play[]): Set<string | undefined> {
  return new Set(plan.filter((item) => isBombLike(item.pattern)).flatMap((item) => item.cards.map((card) => card.id)));
}

function combinations<T>(items: T[], size: number): T[][] {
  if (size === 0) return [[]];
  if (items.length < size) return [];
  const [first, ...rest] = items;
  return [...combinations(rest, size - 1).map((combo) => [first, ...combo]), ...combinations(rest, size)];
}

const FIVE_WINDOWS: StandardRank[][] = [
  ['A', '2', '3', '4', '5'],
  ...STANDARD_RANKS.slice(0, STANDARD_RANKS.length - 4).map((_, start) => STANDARD_RANKS.slice(start, start + 5) as StandardRank[]),
];

/**
 * 手里每一种炸弹类的实体组合（generatePlays 同牌力只给一种，这里不去重）：
 * 用哪几张同点数的牌、逢人配补哪个位置，都会影响剩下的牌能不能一手出完。
 */
function bombVariants(hand: Card[], level: string): Play[] {
  const wilds = hand.filter((card) => isWildCard(card, level));
  const naturals = hand.filter((card) => card.suit !== null && !isWildCard(card, level));
  const plays: Play[] = [];
  const attempt = (natural: Card[], needs: { asRank: StandardRank; asSuit: Suit }[]) => {
    const used = wilds.slice(0, needs.length);
    const declarations = used.map((card, index) => ({
      cardId: card.id ?? '',
      asRank: needs[index].asRank as GameLevel,
      asSuit: needs[index].asSuit,
      natural: needs[index].asRank === card.rank && needs[index].asSuit === card.suit,
    }));
    const cards = [...natural, ...used];
    const pattern = classifyHand(cards, level, declarations.length > 0 ? declarations : undefined).patterns.find(isBombLike);
    if (pattern) plays.push({ cards, pattern });
  };
  for (const rank of STANDARD_RANKS) {
    const same = naturals.filter((card) => card.rank === rank);
    for (let wild = 0; wild <= wilds.length; wild += 1) {
      for (let size = Math.max(0, RULESET_CONFIG.minBombSize - wild); size <= Math.min(same.length, RULESET_CONFIG.maxBombSize - wild); size += 1) {
        for (const natural of combinations(same, size)) attempt(natural, Array.from({ length: wild }, () => ({ asRank: rank, asSuit: 'hearts' as Suit })));
      }
    }
  }
  for (const ranks of FIVE_WINDOWS) {
    for (const suit of SUITS) {
      const present = ranks.map((rank) => naturals.find((card) => card.suit === suit && card.rank === rank));
      const missing = ranks.filter((_, index) => !present[index]);
      if (missing.length > wilds.length) continue;
      const presentRanks = ranks.filter((_, index) => present[index]);
      for (let extra = 0; extra <= wilds.length - missing.length; extra += 1) {
        for (const replaced of combinations(presentRanks, extra)) {
          const natural = present.filter((card): card is Card => !!card && !replaced.includes(card.rank as StandardRank));
          attempt(natural, [...missing, ...replaced].map((rank) => ({ asRank: rank, asSuit: suit })));
        }
      }
    }
  }
  const big = hand.filter((card) => card.rank === 'JK');
  const small = hand.filter((card) => card.rank === 'jk');
  if (big.length === 2 && small.length === 2) attempt([...big, ...small], []);
  return plays;
}

/** 找出一种能压住桌上的牌、且炸完剩下的牌一手就能出完的炸法；没有返回 null。 */
export function findBombThenFinish(hand: Card[], level: string, previous: HandPattern): Play | null {
  if (planHand(hand, level).length > 2) return null;
  const finishing = bombVariants(hand, level)
    .filter((bomb) => {
      if (!canBeat(bomb.pattern, previous, level)) return false;
      const used = new Set(bomb.cards.map((card) => card.id));
      const rest = hand.filter((card) => !used.has(card.id));
      return rest.length === 0 || planHand(rest, level).length <= 1;
    })
    .sort(byPower(level));
  return finishing[0] ?? null;
}

/** 有没有一种炸法压得住桌上的牌、炸完剩下的牌一手就能出完。 */
export function canBombThenFinish(hand: Card[], level: string, previous: HandPattern): boolean {
  return findBombThenFinish(hand, level, previous) !== null;
}

function roleRank(play: Play, card: Card): string {
  const assigned = play.pattern.wildAssignments.find((item) => item.cardId === card.id);
  return assigned ? assigned.asRank : card.rank;
}

/** 找出手牌里所有可能参与任意合法同花顺的 (suit:rank) 集合；不在此集合里的花色在求解器里彼此完全等价。 */
function flushRelevantKeys(hand: Card[], level: string): Set<string> {
  const wildCount = hand.filter((card) => isWildCard(card, level)).length;
  const bySuit = new Map<Suit, Set<string>>();
  for (const card of hand) {
    if (card.suit === null || isWildCard(card, level)) continue;
    let set = bySuit.get(card.suit);
    if (!set) {
      set = new Set<string>();
      bySuit.set(card.suit, set);
    }
    set.add(card.rank);
  }
  const keys = new Set<string>();
  for (const suit of SUITS) {
    const ranksInSuit = bySuit.get(suit);
    if (!ranksInSuit || ranksInSuit.size + wildCount < 5) continue;
    for (const window of FIVE_WINDOWS) {
      let missing = 0;
      for (const rank of window) {
        if (!ranksInSuit.has(rank)) missing += 1;
      }
      if (missing <= wildCount) {
        for (const rank of window) {
          if (ranksInSuit.has(rank)) keys.add(`${suit}:${rank}`);
        }
      }
    }
  }
  return keys;
}

/** 从已按花色等价类分组的同点数自然牌里，枚举选出 k 张牌的所有非等价组合（与手牌排列顺序无关）。 */
function pickByEquivalenceClass(cards: Card[], k: number, flushKeys: Set<string>): Card[][] {
  if (k === 0) return [[]];
  if (cards.length < k) return [];
  const groups = new Map<string, Card[]>();
  for (const card of cards) {
    const key = card.suit && flushKeys.has(`${card.suit}:${card.rank}`) ? card.suit : 'plain';
    const list = groups.get(key);
    if (list) list.push(card);
    else groups.set(key, [card]);
  }
  const buckets = [...groups.values()];
  if (buckets.length === 1) return [buckets[0].slice(0, k)];
  const results: Card[][] = [];
  const suffixMax = new Array<number>(buckets.length + 1).fill(0);
  for (let i = buckets.length - 1; i >= 0; i -= 1) suffixMax[i] = suffixMax[i + 1] + buckets[i].length;
  const dfs = (idx: number, left: number, acc: Card[]) => {
    if (left === 0) {
      results.push(acc);
      return;
    }
    if (idx === buckets.length || suffixMax[idx] < left) return;
    const bucket = buckets[idx];
    const minTake = Math.max(0, left - suffixMax[idx + 1]);
    const maxTake = Math.min(bucket.length, left);
    for (let take = minTake; take <= maxTake; take += 1) {
      dfs(idx + 1, left - take, take === 0 ? acc : [...acc, ...bucket.slice(0, take)]);
    }
  };
  dfs(0, k, []);
  return results;
}

/**
 * 在同牌力签名的所有合法实体组法里，分别找出：
 * - bestSafe：余牌重新规划后炸弹数不减少、且额外手数最少的组法；
 * - bestAny：不限炸弹数、额外手数最少的组法。
 * 同点数自然牌按是否可能参与同花顺做花色等价类枚举，结果与手牌数组顺序无关。
 * 供 tableAI（普通跟牌只采纳 bestSafe）与 teamplay（普通牌优先采纳 bestSafe、炸弹类采纳 bestAny）共用，确保决策与解析口径一致。
 */
export function evaluateSignaturePlays(
  hand: Card[],
  play: Play,
  level: string,
  plan: Play[] = planHand(hand, level),
): { bestSafe: { play: Play; extra: number } | null; bestAny: { play: Play; extra: number } } {
  const planBombs = bombCount(plan);
  const evalOne = (candidate: Play) => {
    const used = new Set(candidate.cards.map((card) => card.id));
    const rest = hand.filter((card) => !used.has(card.id));
    const restPlan = rest.length === 0 ? [] : planHand(rest, level);
    return {
      play: candidate,
      extra: restPlan.length + 1 - plan.length,
      keepsBombs: bombCount(restPlan) >= planBombs,
    };
  };

  const wilds = hand.filter((card) => isWildCard(card, level));
  const flushKeys = flushRelevantKeys(hand, level);
  // 严格等价快速路径：手牌无可能同花顺、无逢人配、非三带二时，同点数所有花色完全等价，无需枚举。
  if (flushKeys.size === 0 && wilds.length === 0 && play.pattern.type !== 'tripleWithPair') {
    const chosen = preferLooseCards(play, hand, plan, level);
    const res = evalOne(chosen);
    return {
      bestSafe: res.keepsBombs ? { play: res.play, extra: res.extra } : null,
      bestAny: { play: res.play, extra: res.extra },
    };
  }

  const signature = playSignature(play.pattern);
  const suits: (Suit | undefined)[] = play.pattern.type === 'straightFlush' ? SUITS : [undefined];
  const roles = play.cards.map((card) => roleRank(play, card));
  const layouts: string[][] = [roles];
  if (play.pattern.type === 'tripleWithPair') {
    const main = play.pattern.mainRank as string;
    const seenPair = new Set<string>([main]);
    const origPair = roles.find((r) => r !== main);
    if (origPair) seenPair.add(origPair);
    for (const card of hand) {
      const rank = isWildCard(card, level) ? level : card.rank;
      if (card.suit !== null && !seenPair.has(rank)) {
        seenPair.add(rank);
        layouts.push([main, main, main, rank, rank]);
      }
    }
  }

  let bestSafe: { play: Play; extra: number } | null = null;
  let bestAny: { play: Play; extra: number } | null = null;

  for (const [layout, suit] of layouts.flatMap((layout) => suits.map((suit) => [layout, suit] as const))) {
    const naturals = (rank: string) => hand.filter((card) => card.rank === rank && !isWildCard(card, level) && (!suit || card.suit === suit));
    const counts = new Map<string, number>();
    for (const rank of layout) counts.set(rank, (counts.get(rank) ?? 0) + 1);
    const entries = [...counts.entries()];
    const visit = (index: number, wildsLeft: number, picked: Card[]) => {
      if (index === entries.length) {
        const result = classifyHand(picked, level);
        const matched = result.patterns.find((pattern) => playSignature(pattern) === signature);
        if (!matched) return;
        const res = evalOne({ cards: picked, pattern: matched });
        if (!bestAny || res.extra < bestAny.extra) bestAny = { play: res.play, extra: res.extra };
        if (res.keepsBombs && (!bestSafe || res.extra < bestSafe.extra)) {
          bestSafe = { play: res.play, extra: res.extra };
        }
        return;
      }
      const [rank, count] = entries[index];
      const own = naturals(rank);
      for (let useWild = 0; useWild <= Math.min(count, wildsLeft); useWild += 1) {
        if (count - useWild > own.length) continue;
        const usedWilds = wilds.length - wildsLeft;
        const wildSlice = wilds.slice(usedWilds, usedWilds + useWild);
        for (const chosenNaturals of pickByEquivalenceClass(own, count - useWild, flushKeys)) {
          visit(index + 1, wildsLeft - useWild, [...picked, ...chosenNaturals, ...wildSlice]);
        }
      }
    };
    visit(0, wilds.length, []);
  }
  const fallback = bestAny ?? (() => {
    const res = evalOne(preferLooseCards(play, hand, plan, level));
    if (res.keepsBombs && !bestSafe) bestSafe = { play: res.play, extra: res.extra };
    return { play: res.play, extra: res.extra };
  })();
  return { bestSafe, bestAny: fallback };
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

function activeEnemies(state: GameState, position: PlayerPosition): PlayerPosition[] {
  return TURN_ORDER.filter((seat) => isEnemy(position, seat) && !state.players[seat].isOut);
}

/** 送队友的最小小牌：必须小于 A（非 A/级牌/王）、不拆规划里的炸弹、不用逢人配硬凑、且打完后余牌规划炸弹数不减少。 */
export function smallestGift(hand: Card[], level: string, type: 'single' | 'pair', plan: Play[]): Play | undefined {
  const bombIds = protectedBombIds(plan);
  const planBombs = bombCount(plan);
  const nonBomb = hand.filter((card) => !bombIds.has(card.id));
  const aPower = rankPower('A', level);
  const options = generatePlays(nonBomb, level).filter((play) =>
    play.pattern.type === type
    && play.cards.length < hand.length
    && !play.pattern.wildAssignments.some((item) => !item.natural)
    && rankPower(play.pattern.mainRank as CardRank, level) < aPower);
  return options.find((play) => {
    const used = new Set(play.cards.map((card) => card.id));
    return bombCount(planHand(hand.filter((card) => !used.has(card.id)), level)) >= planBombs;
  });
}

function seatNames(seats: PlayerPosition[]): string {
  return seats.map((seat) => POSITION_NAMES[seat]).join('和');
}

/**
 * 两家对手同时分别报单（1 张）和报双（2 张）、且手里不拆规划炸弹只有单张和对子可领出时的正式兜底策略：
 * 有大王对出大王对，有大王单张出大王单张，否则出最大的对子（无对子则出最大单张）。
 * 若存在不拆规划炸弹即可避开单张和对子的普通牌型，或不符合双报条件，返回 null。
 */
export function bothLastFallbackPlay(state: GameState, position: PlayerPosition): Play | null {
  const last = state.table.lastHand;
  if (last && last.player !== position) return null;
  const hand = state.players[position].cards;
  const level = state.table.level;
  const plan = planHand(hand, level);
  if (plan.length <= 1) return null;
  const enemies = activeEnemies(state, position);
  const hasOne = enemies.some((seat) => state.players[seat].cardCount === 1);
  const hasTwo = enemies.some((seat) => state.players[seat].cardCount === 2);
  if (!hasOne || !hasTwo) return null;
  const normal = plan.filter((play) => !isBombLike(play.pattern));
  if (normal.length === 0) return null;
  if (normal.some((play) => play.pattern.type !== 'single' && play.pattern.type !== 'pair')) return null;

  const bombIds = protectedBombIds(plan);
  const nonBombHand = hand.filter((card) => !bombIds.has(card.id));
  const allSafe = generatePlays(nonBombHand, level).filter((play) => !isBombLike(play.pattern)).sort(byPower(level));
  if (allSafe.some((play) => play.pattern.type !== 'single' && play.pattern.type !== 'pair')) return null;
  const biggestPair = allSafe.filter((play) => play.pattern.type === 'pair').at(-1);
  const biggestSingle = allSafe.filter((play) => play.pattern.type === 'single').at(-1);
  const picked = biggestPair?.pattern.mainRank === 'JK'
    ? biggestPair
    : biggestSingle?.pattern.mainRank === 'JK'
      ? biggestSingle
      : (biggestPair ?? biggestSingle);
  return picked ? preferLooseCards(picked, hand, plan, level) : null;
}

/**
 * 判断具体这一手领出实牌是否属于正式的“报单/报双兜底”（不拆规划炸弹没有可避让牌型时出最大牌保底）：
 * - 两家同时报单且报双，且不拆规划炸弹只有单张和对子：与 bothLastFallbackPlay 同牌型且牌力不低于它，不动规划炸弹且余牌炸弹数不减；
 * - 只有报单（无报双），且不拆规划炸弹只有单张：不动规划炸弹、余牌炸弹数不减的最大单张；
 * - 只有报双（无报单），且不拆规划炸弹只有对子：不动规划炸弹、余牌炸弹数不减的最大对子。
 */
export function isFormalLastFallback(state: GameState, position: PlayerPosition, play: Play): boolean {
  const last = state.table.lastHand;
  if (last && last.player !== position) return false;
  const hand = state.players[position].cards;
  const handIds = new Set(hand.map((card) => card.id));
  if (play.cards.length === 0 || play.cards.length >= hand.length) return false;
  if (new Set(play.cards.map((card) => card.id)).size !== play.cards.length) return false;
  if (play.cards.some((card) => !card.id || !handIds.has(card.id))) return false;
  const level = state.table.level;
  const plan = planHand(hand, level);
  if (plan.length <= 1) return false;
  const bombIds = protectedBombIds(plan);
  if (play.cards.some((card) => bombIds.has(card.id))) return false;
  const used = new Set(play.cards.map((card) => card.id));
  if (bombCount(planHand(hand.filter((card) => !used.has(card.id)), level)) < bombCount(plan)) return false;

  const enemies = activeEnemies(state, position);
  const hasOne = enemies.some((seat) => state.players[seat].cardCount === 1);
  const hasTwo = enemies.some((seat) => state.players[seat].cardCount === 2);
  if (!hasOne && !hasTwo) return false;
  const nonBombHand = hand.filter((card) => !bombIds.has(card.id));
  const allSafe = generatePlays(nonBombHand, level).filter((item) => !isBombLike(item.pattern)).sort(byPower(level));
  if (allSafe.length === 0) return false;

  if (hasOne && hasTwo) {
    const fallback = bothLastFallbackPlay(state, position);
    return !!fallback
      && play.pattern.type === fallback.pattern.type
      && rankPower(play.pattern.mainRank as CardRank, level) >= rankPower(fallback.pattern.mainRank as CardRank, level);
  }
  const onlyType: PatternType = hasOne ? 'single' : 'pair';
  if (allSafe.some((item) => item.pattern.type !== onlyType)) return false;
  const biggest = allSafe[allSafe.length - 1];
  return play.pattern.type === onlyType
    && rankPower(play.pattern.mainRank as CardRank, level) >= rankPower(biggest.pattern.mainRank as CardRank, level);
}

function lead(state: GameState, position: PlayerPosition, hand: Card[], plan: Play[]): Decision {
  const level = state.table.level;
  if (plan.length === 1) return playDecision(plan[0], `这一手 ${describePattern(plan[0].pattern)} 就能出完。`);

  const enemies = activeEnemies(state, position);
  const partner = state.players[PARTNER[position]];
  const enemyMatchesPartner = enemies.some((seat) => state.players[seat].cardCount === partner.cardCount);
  if (!partner.isOut && partner.cardCount <= 2 && !enemyMatchesPartner) {
    const type = partner.cardCount === 1 ? 'single' : 'pair';
    const gift = smallestGift(hand, level, type, plan);
    if (gift) {
      return playDecision(gift, `队友只剩 ${partner.cardCount} 张，出最小的${type === 'single' ? '单张' : '对子'}（${describePattern(gift.pattern)}）送他走。`);
    }
  }

  const normal = plan.filter((play) => !isBombLike(play.pattern)).sort(byPower(level));
  const oneEnemies = enemies.filter((seat) => state.players[seat].cardCount === 1);
  const twoEnemies = enemies.filter((seat) => state.players[seat].cardCount === 2);
  if ((oneEnemies.length > 0 || twoEnemies.length > 0) && normal.length > 0) {
    const avoid = new Set<PatternType>();
    if (oneEnemies.length > 0) avoid.add('single');
    if (twoEnemies.length > 0) avoid.add('pair');
    const whoText = oneEnemies.length > 0 && twoEnemies.length > 0
      ? `${seatNames(oneEnemies)}只剩 1 张、${seatNames(twoEnemies)}只剩 2 张`
      : oneEnemies.length > 0
        ? `${seatNames(oneEnemies)}${oneEnemies.length > 1 ? '都' : ''}只剩 1 张`
        : `${seatNames(twoEnemies)}${twoEnemies.length > 1 ? '都' : ''}只剩 2 张`;
    const avoidName = avoid.size === 2 ? '单张和对子' : avoid.has('single') ? '单张' : '对子';

    const safe = normal.filter((play) => !avoid.has(play.pattern.type));
    if (safe.length > 0) return playDecision(safe[0], `${whoText}，不出${avoidName}，先出 ${describePattern(safe[0].pattern)}。`);

    const bombIds = protectedBombIds(plan);
    const nonBombHand = hand.filter((card) => !bombIds.has(card.id));
    const allSafe = generatePlays(nonBombHand, level).filter((play) => !isBombLike(play.pattern)).sort(byPower(level));
    const other = allSafe.find((play) => !avoid.has(play.pattern.type));
    if (other) {
      const play = preferLooseCards(other, hand, plan, level);
      return playDecision(play, `${whoText}，不出${avoidName}，拆出 ${describePattern(play.pattern)} 先出。`);
    }
    if (avoid.size === 2) {
      const biggest = bothLastFallbackPlay(state, position)!;
      return playDecision(biggest, `${whoText}，可手里只能出单张或对子，那就出最大的 ${describePattern(biggest.pattern)}。`);
    }
    const fallbackType: PatternType = avoid.has('single') ? 'single' : 'pair';
    const fallbackName = fallbackType === 'single' ? '单张' : '对子';
    const same = allSafe.filter((play) => play.pattern.type === fallbackType);
    const biggest = preferLooseCards(same[same.length - 1], hand, plan, level);
    return playDecision(biggest, `${whoText}，可手里只能出${fallbackName}，那就出最大的 ${describePattern(biggest.pattern)}。`);
  }

  if (normal.length > 0) return playDecision(normal[0], `先出最小的一手：${describePattern(normal[0].pattern)}。`);
  const bombs = plan.slice().sort(byPower(level));
  return playDecision(bombs[0], `只剩炸弹了，先出小的 ${describePattern(bombs[0].pattern)}。`);
}

/** 下家剩这么多张或更少时，上家或队友出的小单张、小对子要顶住。 */
export const BLOCK_NEXT_CARDS = 5;

function blockContext(state: GameState, position: PlayerPosition): { previous: HandPattern; level: string } | null {
  const last = state.table.lastHand;
  const previous = last?.pattern;
  if (!last || !previous || (previous.type !== 'single' && previous.type !== 'pair')) return null;
  const level = state.table.level;
  const index = TURN_ORDER.indexOf(position);
  const prev = TURN_ORDER[(index + TURN_ORDER.length - 1) % TURN_ORDER.length];
  const partnerSeat = PARTNER[position];
  const partner = state.players[partnerSeat];
  const next = state.players[TURN_ORDER[(index + 1) % TURN_ORDER.length]];
  const fromUpper = last.player === prev;
  const fromActivePartner = last.player === partnerSeat && !partner.isOut;
  if ((!fromUpper && !fromActivePartner) || next.isOut || next.cardCount > BLOCK_NEXT_CARDS || next.cardCount < last.cards.length) return null;
  if (!partner.isOut && partner.cardCount <= 2) return null;
  const rank = previous.mainRank as string;
  if (!/^(10|[2-9])$/.test(rank) || rank === level) return null;
  return { previous, level };
}

/**
 * 检查具体这一手实牌是否符合正式顶牌资格：
 * 满足顶牌局面、同类 A 以上普通牌能压住、不用逢人配、不动规划炸弹/同花顺实体牌、余牌多出手数 ≤ 1 且规划炸弹数不减少。
 */
export function isValidBlockPlay(state: GameState, position: PlayerPosition, play: Play): boolean {
  const ctx = blockContext(state, position);
  if (!ctx) return false;
  const { previous, level } = ctx;
  const hand = state.players[position].cards;
  const handIds = new Set(hand.map((card) => card.id));
  if (play.cards.length === 0 || play.cards.length >= hand.length) return false;
  if (new Set(play.cards.map((card) => card.id)).size !== play.cards.length) return false;
  if (play.cards.some((card) => !card.id || !handIds.has(card.id))) return false;
  if (isBombLike(play.pattern) || play.pattern.type !== previous.type) return false;
  if (!canBeat(play.pattern, previous, level)) return false;
  if (rankPower(play.pattern.mainRank as CardRank, level) < rankPower('A', level)) return false;
  if (play.cards.some((card) => isWildCard(card, level))) return false;
  const plan = planHand(hand, level);
  const protectedIds = protectedBombIds(plan);
  if (play.cards.some((card) => protectedIds.has(card.id))) return false;
  const used = new Set(play.cards.map((card) => card.id));
  const rest = planHand(hand.filter((card) => !used.has(card.id)), level);
  return rest.length + 1 - plan.length <= 1 && bombCount(rest) >= bombCount(plan);
}

/**
 * 顶牌（阶段 8 + 阶段 D 对齐，Glen 2026-12-16 确认）：上家或没出完的队友出了 2–10 的小单张或小对子（不是级牌），
 * 下家没出完、只剩 ≤ 5 张且张数够接这一手，队友没有只剩 1、2 张，就用同类牌里 A 以上（A、级牌、王）的一手顶住，
 * 别让下家顺手走小牌。不用逢人配，不动组好的炸弹，剩下的牌最多多出 1 手、炸弹不能变少；按实体牌逐张（逐对）试，
 * 先挑剩下的牌重新组好后手数少的（尽量别拆），一样时挑小的。找不到这样的牌返回 null。
 */
export function blockPlay(state: GameState, position: PlayerPosition): Play | null {
  const ctx = blockContext(state, position);
  if (!ctx) return null;
  const { previous, level } = ctx;

  const hand = state.players[position].cards;
  const plan = planHand(hand, level);
  const planBombs = bombCount(plan);
  const protectedIds = protectedBombIds(plan);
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
    .filter(({ rest }) => rest.length + 1 - plan.length <= 1 && bombCount(rest) >= planBombs)
    .sort((a, b) => a.rest.length - b.rest.length || byPower(level)(a.play, b.play));
  return blocks[0]?.play ?? null;
}

/** 对手这一副出的第一手顺子、且自己只有炸弹能压（出顺子的人未出完且剩 ≥ 5 张）。 */
export function isFirstEnemyStraight(state: GameState, position: PlayerPosition, options?: Play[]): boolean {
  const last = state.table.lastHand;
  const previous = last?.pattern;
  if (!last || !previous || previous.type !== 'straight' || !isEnemy(position, last.player)) return false;
  if (state.players[last.player].isOut) return false;
  const threat = threatOf(state, last.player);
  if (!threat || threat.count < 5) return false;
  const beats = options ?? generatePlays(state.players[position].cards, state.table.level, previous);
  if (beats.length === 0 || !beats.every((play) => isBombLike(play.pattern))) return false;
  const enemyStraights = state.history.filter(
    (entry) => entry.action === 'play' && isEnemy(position, entry.player) && entry.pattern?.type === 'straight',
  );
  return enemyStraights.length === 1;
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

  if (!isEnemy(position, last.player)) {
    const block = blockPlay(state, position);
    if (block) {
      const count = state.players[TURN_ORDER[(TURN_ORDER.indexOf(position) + 1) % TURN_ORDER.length]].cardCount;
      const name = previous.type === 'single' ? '单张' : '对子';
      const levelTag = block.pattern.mainRank === level ? '（级牌）' : '';
      return playDecision(block, `下家只剩 ${count} 张，队友出的是小${name}，用 ${describePattern(block.pattern)}${levelTag} 顶住，别让下家顺手走小牌。`);
    }
    return PASS('这是队友出的牌，不压队友。');
  }

  const block = blockPlay(state, position);
  if (block) {
    const count = state.players[TURN_ORDER[(TURN_ORDER.indexOf(position) + 1) % TURN_ORDER.length]].cardCount;
    const name = previous.type === 'single' ? '单张' : '对子';
    const levelTag = block.pattern.mainRank === level ? '（级牌）' : '';
    return playDecision(block, `下家只剩 ${count} 张，上家出的是小${name}，用 ${describePattern(block.pattern)}${levelTag} 顶住，别让下家顺手走小牌。`);
  }

  const threat = threatOf(state, last.player);
  const count = threat?.count ?? Infinity;
  const urgent = count <= DANGER_CARDS;
  const planBeats = plan.filter((play) => canBeat(play.pattern, previous, level)).sort(byPower(level));
  const planNormal = planBeats.find((play) => !isBombLike(play.pattern));
  if (planNormal) return playDecision(planNormal, `用刚好够大的 ${describePattern(planNormal.pattern)} 压，不用拆别的牌。`);

  const allowedExtra = count <= 2 ? Infinity : urgent ? 1 : 0;
  const normalOptions = options.filter((play) => !isBombLike(play.pattern));
  let firstSplit: { play: Play; extra: number } | undefined;
  let normalOnlyBreaksBomb = false;
  let checkedNonBreaking = 0;
  for (const option of normalOptions) {
    const { bestSafe } = evaluateSignaturePlays(hand, option, level, plan);
    if (!bestSafe) {
      normalOnlyBreaksBomb = true;
      continue;
    }
    const { play, extra } = bestSafe;
    firstSplit ??= { play, extra };
    if (extra <= allowedExtra) {
      return playDecision(play, extra <= 0
        ? `拆出 ${describePattern(play.pattern)} 来压，剩下的牌不会更难出。`
        : `${threatText(threat!)}，拆牌也要拦：${describePattern(play.pattern)}。`);
    }
    checkedNonBreaking += 1;
    if (checkedNonBreaking >= SPLIT_CANDIDATES) break;
  }

  const bombs = options.filter((play) => isBombLike(play.pattern)).sort(byPower(level));
  const finishingBomb = bombs.length > 0 ? findBombThenFinish(hand, level, previous) : null;
  const holdForEight = count === 8 && plan.length > 3;
  const firstStraight = bombs.length > 0 && !holdForEight && isFirstEnemyStraight(state, position, options);
  const shouldBomb = count === 4 ? finishingBomb !== null : (count <= 7 || plan.length <= 3 || firstStraight);
  if (bombs.length > 0 && shouldBomb) {
    const bomb = finishingBomb ?? planBeats.find((play) => isBombLike(play.pattern)) ?? preferLooseCards(bombs[0], hand, plan, level);
    const reason = finishingBomb && count === 4
      ? `炸完一手就能出完，用 ${describePattern(bomb.pattern)} 抢出牌权。`
      : count <= 7 && count !== 4
        ? `${threatText(threat!)}，用 ${describePattern(bomb.pattern)} 抢回出牌权。`
        : firstStraight && plan.length > 3
          ? `对手出了第一手顺子且只有炸弹能压，按“枪打头一顺”用 ${describePattern(bomb.pattern)} 压住。`
          : `自己快出完了，用 ${describePattern(bomb.pattern)} 抢出牌权。`;
    return playDecision(bomb, reason);
  }
  if (count === 4 && bombs.length > 0) {
    return PASS(`${threatText(threat!)}，按“炸五不炸四”先不用炸弹压，炸弹先留着，先过。`);
  }
  if (urgent && firstSplit) {
    return PASS(`${threatText(threat!)}。能压的 ${describePattern(firstSplit.play.pattern)} 要拆开手里组好的牌，会多出 ${firstSplit.extra} 手，又没有炸弹，只好先过。`);
  }
  if (urgent && normalOnlyBreaksBomb) {
    return PASS(`${threatText(threat!)}，普通牌压上去容易拆炸弹，先过。`);
  }
  const split = firstSplit
    ? `能用 ${describePattern(firstSplit.play.pattern)} 压，但要拆开手里组好的牌，会多出 ${firstSplit.extra} 手`
    : normalOptions.length > 0
      ? '普通牌压上去容易拆炸弹'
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
