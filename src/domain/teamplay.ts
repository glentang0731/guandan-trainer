import type { Card, CardRank, Suit } from '@/types/guandan';
import type { GameState, PlayerPosition } from '@/types/simulation';
import { POSITION_NAMES } from '@/types/simulation';
import { PARTNER, TURN_ORDER } from './guandanGame';
import { returnCandidates } from './guandanMatch';
import { canBeat, classifyHand, createDeck, isWildCard, rankPower, SUITS } from './guandanRules';
import { generatePlays, playSignature } from './moveGenerator';
import type { Play } from './moveGenerator';
import { blockPlay, isBombLike, planHand, smallestGift, threatOf, threatText } from './tableAI';

/**
 * 配合判断题的判断条件（阶段 8，Glen 2026-12-14 确认）：只认“明显不行”的出法，不给打法排名次。
 * 出题、测试、以后可能的牌桌提醒都用这一份，页面里不另写。
 * 与 tableAI.ts、quiz.ts 有运行时循环引用：模块顶层不能调用它们的函数。
 */

export type TeamplayCategory = 'return' | 'split' | 'teammate' | 'block' | 'jiefeng';

export const TEAMPLAY_CATEGORIES: readonly TeamplayCategory[] = ['return', 'split', 'teammate', 'block', 'jiefeng'];

export const TEAMPLAY_CATEGORY_NAMES: Record<TeamplayCategory, string> = {
  return: '还贡取舍',
  split: '跟牌拆不拆',
  teammate: '队友配合',
  block: '顶牌',
  jiefeng: '接风后第一手',
};

/** 每类题要先学哪节短课（每日训练按这个分类解锁）。 */
export const TEAMPLAY_CATEGORY_LESSON = {
  return: 'teamBlock', split: 'teamBlock', teammate: 'teamGive', block: 'teamBlock', jiefeng: 'teamGive',
} as const satisfies Record<TeamplayCategory, string>;

/** 那节短课学到第几版才讲到这类题（顶牌、接风是第 2 版加的页）。 */
export const TEAMPLAY_CATEGORY_SINCE: Record<TeamplayCategory, number> = {
  return: 1, split: 1, teammate: 1, block: 2, jiefeng: 2,
};

export const TEAMPLAY_INTRO = '下面是教练的打法思路，大多数时候这样打不吃亏，但不是规则。';

/** 组好的牌还有这么多手或更多，才算“不急着用炸弹”（Glen 2026-12-14 定，与电脑玩家“自己剩 3 手可以炸”一致）。 */
export const WASTE_BOMB_MIN_HANDS = 4;

export type FlawId =
  | 'pressPartner' | 'extraHands' | 'wasteBomb' | 'feedLast' | 'giftUnusable'
  | 'giftTooBig' | 'letThrough' | 'giveWild' | 'breakForReturn' | 'tooSmallBlock';

/** 拆牌的代价：连这一手在内，出完要几手，比原来按一种最少手数的分法多出几手（出完了算 0 手）。 */
export function extraHands(hand: Card[], play: Play, level: string): number {
  const used = new Set(play.cards.map((card) => card.id));
  const rest = hand.filter((card) => !used.has(card.id));
  const after = rest.length === 0 ? 0 : planHand(rest, level).length;
  return after + 1 - planHand(hand, level).length;
}

/** 这张牌在出法里当作哪个点数（逢人配按声明，没声明的当它本身）。 */
function roleRank(play: Play, card: Card): string {
  return play.pattern.wildAssignments.find((item) => item.cardId === card.id)?.asRank ?? card.rank;
}

/**
 * 同一手牌力（同一个签名）的所有组法里最少多出几手，并给出达到最少额外手数的那手牌。
 * generatePlays 会把同签名的出法合并成一种（三带二带哪一对、逢人配顶哪张都不分），
 * 判“这手要多出手数”和展示“多出几手”必须用同一口径，不能只看合并后碰巧留下的次优实体组合。
 */
export function bestPlayForSignature(hand: Card[], play: Play, level: string): { play: Play; extra: number } {
  const signature = playSignature(play.pattern);
  const wilds = hand.filter((card) => isWildCard(card, level));
  const suits: (Suit | undefined)[] = play.pattern.type === 'straightFlush' ? SUITS : [undefined];
  const roles = play.cards.map((card) => roleRank(play, card));
  const layouts: string[][] = [roles];
  if (play.pattern.type === 'tripleWithPair') {
    const main = play.pattern.mainRank as string;
    const ranks = new Set(hand.map((card) => (isWildCard(card, level) ? level : card.rank)));
    for (const rank of ranks) if (rank !== main) layouts.push([main, main, main, rank, rank]);
  }
  let best: { play: Play; extra: number } = { play, extra: extraHands(hand, play, level) };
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
        const candidate: Play = { cards: picked, pattern: matched };
        const cost = extraHands(hand, candidate, level);
        if (cost < best.extra) best = { play: candidate, extra: cost };
        return;
      }
      const [rank, count] = entries[index];
      const own = naturals(rank);
      for (let useWild = 0; useWild <= Math.min(count, wildsLeft); useWild += 1) {
        if (count - useWild > own.length) continue;
        const usedWilds = wilds.length - wildsLeft;
        visit(index + 1, wildsLeft - useWild, [...picked, ...own.slice(0, count - useWild), ...wilds.slice(usedWilds, usedWilds + useWild)]);
      }
    };
    visit(0, wilds.length, []);
  }
  return best;
}

/** 同一手牌力（同一个签名）的所有组法里最少多出几手。 */
export function leastExtraHands(hand: Card[], play: Play, level: string): number {
  return bestPlayForSignature(hand, play, level).extra;
}

function isEnemy(me: PlayerPosition, other: PlayerPosition): boolean {
  return other !== me && PARTNER[me] !== other;
}

function activeEnemies(state: GameState, me: PlayerPosition): PlayerPosition[] {
  return TURN_ORDER.filter((seat) => isEnemy(me, seat) && !state.players[seat].isOut);
}

/** 正好剩 count 张、还没出完的对手。 */
export function enemiesWith(state: GameState, me: PlayerPosition, count: number): PlayerPosition[] {
  return activeEnemies(state, me).filter((seat) => state.players[seat].cardCount === count);
}

const A_POWER = (level: string) => rankPower('A', level);

/** 这一轮你过了以后、轮回出牌的人之前，队友还有没有机会压。 */
function partnerStillToAct(state: GameState, me: PlayerPosition, leader: PlayerPosition): boolean {
  const start = TURN_ORDER.indexOf(me);
  for (let step = 1; step < TURN_ORDER.length; step += 1) {
    const seat = TURN_ORDER[(start + step) % TURN_ORDER.length];
    if (seat === leader) return false;
    if (seat === PARTNER[me] && !state.players[seat].isOut) return true;
  }
  return false;
}

/**
 * 这一手（过为 undefined）有哪些“明显不行”的理由；空数组表示没有。
 * 出完手牌的那一手永远没有问题。各理由的条件见 docs/阶段8-配合判断题-设计与计划.md 第 5.1 节。
 */
export function flawsOf(state: GameState, me: PlayerPosition, play: Play | undefined): FlawId[] {
  const level = state.table.level;
  const hand = state.players[me].cards;
  if (play && play.cards.length === hand.length) return [];
  const plan = planHand(hand, level);
  const last = state.table.lastHand;
  const flaws: FlawId[] = [];

  if (!last || last.player === me) {
    if (!play) return flaws;
    const type = play.pattern.type;
    const urgent = activeEnemies(state, me).some((seat) => state.players[seat].cardCount <= 2);
    const partner = state.players[PARTNER[me]];
    const partnerLast = !partner.isOut && partner.cardCount === 1;
    const partnerPair = !partner.isOut && partner.cardCount === 2 && enemiesWith(state, me, 2).length === 0 && !!smallestGift(hand, level, 'pair', plan);
    if (!urgent && !(partnerLast && type === 'single') && !(partnerPair && type === 'pair') && leastExtraHands(hand, play, level) >= 1) flaws.push('extraHands');
    if (isBombLike(play.pattern) && plan.length >= WASTE_BOMB_MIN_HANDS && !urgent && generatePlays(hand, level).some((item) => !isBombLike(item.pattern))) {
      flaws.push('wasteBomb');
    }
    if (((type === 'single' && enemiesWith(state, me, 1).length > 0) || (type === 'pair' && enemiesWith(state, me, 2).length > 0))
      && outsideCanBeat(hand, play, level)) flaws.push('feedLast');
    if (partnerLast) {
      if (type !== 'single') flaws.push('giftUnusable');
      else if (rankPower(play.pattern.mainRank as CardRank, level) >= A_POWER(level)) flaws.push('giftTooBig');
    } else if (partnerPair) {
      if (play.cards.length >= 3) flaws.push('giftUnusable');
      else if (type === 'pair' && rankPower(play.pattern.mainRank as CardRank, level) >= A_POWER(level)) flaws.push('giftTooBig');
    }
    return flaws;
  }

  const fromPartner = last.player === PARTNER[me];
  const threat = threatOf(state, last.player);
  const block = blockPlay(state, me);
  if (play) {
    if (fromPartner) {
      const sameAsBlock = !!block && !isBombLike(play.pattern) && play.pattern.type === block.pattern.type;
      const big = sameAsBlock && rankPower(play.pattern.mainRank as CardRank, level) >= A_POWER(level);
      const least = leastExtraHands(hand, play, level);
      if (big && least <= 1) return [];
      return ['pressPartner'];
    }
    const count = threat?.count ?? Infinity;
    const sameAsBlock = !!block && !isBombLike(play.pattern) && play.pattern.type === block.pattern.type;
    const big = sameAsBlock && rankPower(play.pattern.mainRank as CardRank, level) >= A_POWER(level);
    const least = leastExtraHands(hand, play, level);
    if (count > 2 && least >= 1 && !(big && least <= 1)) flaws.push('extraHands');
    if (isBombLike(play.pattern) && plan.length >= WASTE_BOMB_MIN_HANDS && count >= 10) flaws.push('wasteBomb');
    if (sameAsBlock && !big) flaws.push('tooSmallBlock');
    return flaws;
  }
  if (!fromPartner && last.pattern && generatePlays(hand, level, last.pattern).some((item) => !isBombLike(item.pattern))
    && ((threat && threat.count <= 2 && !partnerStillToAct(state, me, last.player)) || (block && nextOf(state, me).cardCount <= 2))) {
    flaws.push('letThrough');
  }
  return flaws;
}

/**
 * 自己手里以外的牌（两副牌按点数、花色减去手牌）能不能组出同牌型、压得住这一单张或对子的一手。
 * 只判断单张和对子；别的牌型一律当作压得住。
 */
export function outsideCanBeat(hand: Card[], play: Play, level: string): boolean {
  if (play.pattern.type !== 'single' && play.pattern.type !== 'pair') return true;
  const face = (card: Card) => `${card.rank}:${card.suit ?? ''}`;
  const held = new Map<string, number>();
  for (const card of hand) held.set(face(card), (held.get(face(card)) ?? 0) + 1);
  const outside = createDeck().filter((card) => {
    const left = held.get(face(card)) ?? 0;
    if (left > 0) held.set(face(card), left - 1);
    return left === 0;
  });
  const beats = (cards: Card[]) => classifyHand(cards, level).patterns
    .some((pattern) => pattern.type === play.pattern.type && canBeat(pattern, play.pattern, level));
  if (play.pattern.type === 'single') return outside.some((card) => beats([card]));
  const wild = outside.find((card) => isWildCard(card, level));
  const groups = new Map<string, Card[]>();
  for (const card of outside) groups.set(card.rank, [...(groups.get(card.rank) ?? []), card]);
  return [...groups.values()].some((group) => (group.length >= 2 && beats(group.slice(0, 2)))
    || (!!wild && group[0].id !== wild.id && beats([group[0], wild])));
}

function nextOf(state: GameState, me: PlayerPosition) {
  return state.players[TURN_ORDER[(TURN_ORDER.indexOf(me) + 1) % TURN_ORDER.length]];
}

function bombCount(plan: Play[]): number {
  return plan.filter((play) => isBombLike(play.pattern)).length;
}

export interface ReturnCheck {
  /** 还掉后剩下的牌按一种最少手数的分法要几手。 */
  handsAfter: number;
  /** 还掉后少了几个炸弹类。 */
  bombsLost: number;
  /** 还掉后手数正好少 1、炸弹不少：这张是闲着的单张。 */
  clean: boolean;
}

/** 还掉这张牌对自己的牌有什么影响。 */
export function checkReturn(hand: Card[], level: string, card: Card): ReturnCheck {
  const base = planHand(hand, level);
  const rest = planHand(hand.filter((item) => item.id !== card.id), level);
  const bombsLost = Math.max(0, bombCount(base) - bombCount(rest));
  return { handsAfter: rest.length, bombsLost, clean: rest.length === base.length - 1 && bombsLost === 0 };
}

/** 还贡这张牌有哪些“明显不行”的理由。checks 可传入已算好的结果（按牌 ID）。 */
export function returnFlaws(hand: Card[], level: string, card: Card, checks?: Map<string, ReturnCheck>): FlawId[] {
  const check = (item: Card) => checks?.get(item.id ?? '') ?? checkReturn(hand, level, item);
  const candidates = returnCandidates(hand, level).filter((item) => !isWildCard(item, level));
  const flaws: FlawId[] = [];
  if (isWildCard(card, level) && candidates.length > 0) flaws.push('giveWild');
  if (check(card).clean) return flaws;
  const known = candidates.filter((item) => checks?.has(item.id ?? ''));
  const cleanExists = known.some((item) => check(item).clean) || candidates.some((item) => check(item).clean);
  if (cleanExists) flaws.push('breakForReturn');
  return flaws;
}

export interface FlawDetail {
  extra?: number;
  /** 正好剩 1 或 2 张的对手（feedLast）。 */
  seat?: PlayerPosition;
  /** letThrough：threatText 的文字。 */
  threat?: string;
  /** breakForReturn：还它之后要几手、还闲着的单张要几手、少了几个炸弹。 */
  handsAfter?: number;
  cleanHands?: number;
  bombsLost?: number;
  leading?: boolean;
}

export function flawText(flaw: FlawId, detail: FlawDetail = {}): string {
  switch (flaw) {
    case 'pressPartner': return '压了队友的牌，又没能因此出完；出牌权本来就在你们这边';
    case 'extraHands': return `要拆开组好的牌：按一种最少手数的分法算，连这一手在内要多出 ${detail.extra ?? 1} 手`;
    case 'wasteBomb': return detail.leading ? '手里还有普通牌，对手也不急，先别动炸弹' : '对手还剩不少牌，这时用炸弹太早，炸弹留着拦人';
    case 'feedLast': {
      const seat = detail.seat ? POSITION_NAMES[detail.seat] : '对手';
      return detail.extra === 2 ? `${seat}报双，出对子可能正好让他出完` : `${seat}报单，出单张他只要比你大就出完了`;
    }
    case 'giftUnusable': return detail.extra === 2 ? '队友只剩 2 张，接不了 3 张及以上的牌' : '队友只剩 1 张，只能接单张，这手他接不了';
    case 'giftTooBig': return detail.extra === 2 ? '对子太大，队友手里如果有对子多半压不过，送不走他' : '牌太大，队友那 1 张多半压不过，送不走他';
    case 'letThrough': return `${detail.threat ?? '对手快出完了'}，能压却过，等于放他走`;
    case 'giveWild': return '把逢人配还给了对手，自己少了一张万能牌';
    case 'tooSmallBlock': return `下家只剩 ${detail.extra ?? '几'} 张，用小牌跟，等于给下家留了走小牌的口子`;
    case 'breakForReturn': {
      const bombs = detail.bombsLost ? `炸弹（含同花顺）少了 ${detail.bombsLost} 个` : '';
      if (detail.handsAfter === detail.cleanHands) return `还它要拆开组好的牌：剩下的牌照样少一手，但重新组牌后${bombs}`;
      return `还它要拆开组好的牌：剩下的牌按一种最少手数的分法要 ${detail.handsAfter} 手，还一张闲着的单张只要 ${detail.cleanHands} 手${bombs ? `，而且${bombs}` : ''}`;
    }
  }
}

/** 为某一手算 flawText 需要的细节。 */
export function flawDetail(state: GameState, me: PlayerPosition, play: Play | undefined, flaw: FlawId): FlawDetail {
  const level = state.table.level;
  const hand = state.players[me].cards;
  const last = state.table.lastHand;
  switch (flaw) {
    case 'extraHands': return { extra: play ? leastExtraHands(hand, play, level) : 0 };
    case 'wasteBomb': return { leading: !last || last.player === me };
    case 'feedLast': {
      const count = play?.pattern.type === 'pair' ? 2 : 1;
      return { seat: enemiesWith(state, me, count)[0], extra: count };
    }
    case 'giftUnusable':
    case 'giftTooBig':
      return { extra: state.players[PARTNER[me]].cardCount };
    case 'letThrough': {
      const threat = last ? threatOf(state, last.player) : null;
      if (threat && last && threat.count <= 2 && !partnerStillToAct(state, me, last.player)) return { threat: threatText(threat) };
      return { threat: `下家只剩 ${nextOf(state, me).cardCount} 张` };
    }
    case 'tooSmallBlock': return { extra: nextOf(state, me).cardCount };
    default: return {};
  }
}

/** 每类一句要点（Glen 2026-12-14 / 2026-12-16 确认文案）。 */
export const TEAMPLAY_TAKEAWAYS = {
  return: '还贡先还闲着的小单张，别拆自己的组合，逢人配留着自己用。',
  split: '对手还早，拆牌多出手数就先过；对手报单报双，拆了也要拦。',
  teammateHold: '队友出的牌不压，出牌权已经在自己这边。（口诀：对家的牌不压）',
  teammateGift: '队友报单，送最小的单张；送对子他接不了，送大牌他压不过。',
  teammateGiftPair: '队友报双，手里有小对子就送最小的对子；出三张以上他接不了，送大对子他压不过。',
  block: '上家出小牌、下家快出完，用 A 以上的牌顶住，别让下家顺手走牌。',
  jiefeng: '接了风一个人对两家，先走规划里的小牌，炸弹留着拦人。',
} as const;
