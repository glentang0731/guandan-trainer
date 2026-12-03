import { canBeat, classifyHand, comparePatterns, isWildCard, rankPower, STANDARD_RANKS } from './guandanRules';
import type { HandPattern, PatternType, StandardRank } from './guandanRules';
import { PARTNER, TURN_ORDER } from './guandanGame';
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
 * 下家快出完时避开他能接的牌型；跟牌用规划里刚好够大的一手，只有不多拆牌或对手快出完时才拆牌；
 * 炸弹留到对手快出完或自己快出完时再用；队友的牌不压。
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

  const partner = state.players[PARTNER[position]];
  if (!partner.isOut && partner.cardCount <= 2) {
    const type = partner.cardCount === 1 ? 'single' : 'pair';
    const gift = smallest(hand, level, type, plan);
    if (gift) {
      return playDecision(gift, `队友只剩 ${partner.cardCount} 张，出最小的${type === 'single' ? '单张' : '对子'}（${describePattern(gift.pattern)}）送他走。`);
    }
  }

  const normal = plan.filter((play) => !isBombLike(play.pattern)).sort(byPower(level));
  const next = nextActive(state, position);
  if (next && isEnemy(position, next) && state.players[next].cardCount <= 2 && normal.length > 0) {
    const count = state.players[next].cardCount;
    const avoid: PatternType = count === 1 ? 'single' : 'pair';
    const safe = normal.filter((play) => play.pattern.type !== avoid);
    if (safe.length > 0) return playDecision(safe[0], `${POSITION_NAMES[next]}只剩 ${count} 张，不出${count === 1 ? '单张' : '对子'}，先出 ${describePattern(safe[0].pattern)}。`);
    const biggest = normal[normal.length - 1];
    return playDecision(biggest, `${POSITION_NAMES[next]}只剩 ${count} 张，只能出${count === 1 ? '单张' : '对子'}时出最大的 ${describePattern(biggest.pattern)}。`);
  }

  if (normal.length > 0) return playDecision(normal[0], `先出小牌、难走的牌：${describePattern(normal[0].pattern)}。`);
  const bombs = plan.slice().sort(byPower(level));
  return playDecision(bombs[0], `只剩炸弹了，先出小的 ${describePattern(bombs[0].pattern)}。`);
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

  const enemyCount = state.players[last.player].cardCount;
  const urgent = enemyCount <= DANGER_CARDS;
  const planBeats = plan.filter((play) => canBeat(play.pattern, previous, level)).sort(byPower(level));
  const planNormal = planBeats.find((play) => !isBombLike(play.pattern));
  if (planNormal) return playDecision(planNormal, `用刚好够大的 ${describePattern(planNormal.pattern)} 压，不用拆别的牌。`);

  const allowedExtra = urgent ? 1 : 0;
  for (const option of options.filter((play) => !isBombLike(play.pattern)).slice(0, SPLIT_CANDIDATES)) {
    const play = preferLooseCards(option, hand, plan, level);
    const used = new Set(play.cards.map((card) => card.id));
    const rest = hand.filter((card) => !used.has(card.id));
    const extra = planHand(rest, level).length + 1 - plan.length;
    if (extra <= allowedExtra) {
      return playDecision(play, extra <= 0
        ? `拆出 ${describePattern(play.pattern)} 来压，剩下的牌不会更难出。`
        : `${POSITION_NAMES[last.player]}只剩 ${enemyCount} 张，拆牌也要拦：${describePattern(play.pattern)}。`);
    }
  }

  const bombs = options.filter((play) => isBombLike(play.pattern)).sort(byPower(level));
  if (bombs.length > 0 && (urgent || plan.length <= 3)) {
    const bomb = planBeats.find((play) => isBombLike(play.pattern)) ?? preferLooseCards(bombs[0], hand, plan, level);
    return playDecision(bomb, urgent
      ? `${POSITION_NAMES[last.player]}只剩 ${enemyCount} 张，用 ${describePattern(bomb.pattern)} 抢回出牌权。`
      : `自己快出完了，用 ${describePattern(bomb.pattern)} 抢出牌权。`);
  }
  const normal = options.find((play) => !isBombLike(play.pattern));
  const split = normal ? `能用 ${describePattern(normal.pattern)} 压，但要拆开手里组好的牌，会多出一手；` : '只有炸弹能压；';
  return PASS(`${split}${POSITION_NAMES[last.player]}还有 ${enemyCount} 张，不急${bombs.length > 0 ? '，炸弹先留着' : ''}，先过。`);
}

/** 当前玩家该怎么走（电脑玩家的决定，也是给使用者的“建议”）。 */
export function decideAction(state: GameState, position: PlayerPosition): Decision {
  const hand = state.players[position].cards;
  const plan = planHand(hand, state.table.level);
  const last = state.table.lastHand;
  if (!last || last.player === position) return lead(state, position, hand, plan);
  return follow(state, position, hand, plan);
}
