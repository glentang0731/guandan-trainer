import { classifyHand, getPreferredPattern, isWildCard, rankPower } from '@/domain/guandanRules';
import type { HandPattern, PatternType } from '@/domain/guandanRules';
import { orderForPattern, sortByPower } from '@/lib/cardSort';
import { SUIT_SYMBOLS } from '@/types/guandan';
import type { Card, CardRank, Suit } from '@/types/guandan';

export type HandSortMode = 'power' | 'suit' | 'natural';

export const HAND_SORT_LABELS: Record<HandSortMode, string> = {
  power: '按牌力',
  suit: '按花色',
  natural: '按点数',
};

export interface HandColumn {
  key: string;
  label: string;
  cards: Card[];
  isCustom: boolean;
  customIndex?: number;
  /** 同点数 ≥4 张或 4 张王时的炸弹提示（如 "炸×4"、"天王炸"）。 */
  bombLabel?: string;
  isWildColumn?: boolean;
  suit?: Suit;
}

const NATURAL_ORDER: readonly CardRank[] = ['A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4', '3', '2'];
const SUIT_ORDER: readonly Suit[] = ['hearts', 'spades', 'diamonds', 'clubs'];
const SUIT_NAMES: Record<Suit, string> = {
  hearts: '红桃',
  spades: '黑桃',
  diamonds: '方块',
  clubs: '梅花',
};

const SHORT_PATTERN_NAMES: Record<PatternType, string> = {
  single: '单张',
  pair: '对子',
  triple: '三张',
  tripleWithPair: '三带二',
  straight: '顺子',
  consecutivePairs: '连对',
  plate: '钢板',
  straightFlush: '同花顺',
  bomb: '炸弹',
  fourJokers: '天王炸',
};

function naturalIndex(rank: string): number {
  if (rank === 'JK') return -2;
  if (rank === 'jk') return -1;
  return NATURAL_ORDER.indexOf(rank as CardRank);
}

function suitIndex(suit: Suit | null): number {
  return suit === null ? -1 : SUIT_ORDER.indexOf(suit);
}

/** 简短的牌型标签，用于 44px 宽的自定义列顶部。 */
export function shortPatternLabel(pattern: HandPattern): string {
  if (pattern.type === 'bomb') return `${pattern.cardIds.length}炸`;
  return SHORT_PATTERN_NAMES[pattern.type];
}

/**
 * 对账自定义分组与当前手牌：
 * - 任一自定义列如果少了一张或多张（已出牌或不存在），整列自动解散，剩余牌回到默认列；
 * - 去除重复引用同一张牌的异常情况，确保每张实体牌最多属于一个自定义列。
 */
export function reconcileCustomGroups(groups: string[][], hand: Card[]): string[][] {
  const handIds = new Set(hand.map((card) => card.id).filter((id): id is string => Boolean(id)));
  const seen = new Set<string>();
  const result: string[][] = [];
  for (const group of groups) {
    if (group.length === 0) continue;
    const uniqueIds = [...new Set(group)];
    if (uniqueIds.length !== group.length) continue;
    if (uniqueIds.some((id) => !handIds.has(id) || seen.has(id))) continue;
    for (const id of uniqueIds) seen.add(id);
    result.push(uniqueIds);
  }
  return result;
}

/**
 * 把选中的牌理成新的一摞（放在自定义区最前）。
 * 如果其中某些牌原本在别的自定义列里，原列会被解散（剩余牌回默认列）。
 */
export function addCustomGroup(groups: string[][], cardIds: string[], hand: Card[]): string[][] {
  const handIds = new Set(hand.map((card) => card.id).filter((id): id is string => Boolean(id)));
  const nextIds = [...new Set(cardIds)].filter((id) => handIds.has(id));
  if (nextIds.length === 0) return reconcileCustomGroups(groups, hand);
  const picked = new Set(nextIds);
  const kept = reconcileCustomGroups(groups, hand).filter((group) => group.every((id) => !picked.has(id)));
  return [nextIds, ...kept];
}

/** 拆散指定下标的自定义列，里面的牌回到默认列。 */
export function removeCustomGroup(groups: string[][], groupIndex: number): string[][] {
  return groups.filter((_, index) => index !== groupIndex);
}

/** 按指定排序方式与自定义分组，把当前手牌整理成若干竖列。 */
export function buildHandColumns(
  cards: Card[],
  level: string,
  sortMode: HandSortMode,
  customGroups: string[][] = [],
): HandColumn[] {
  const validGroups = reconcileCustomGroups(customGroups, cards);
  const cardById = new Map(cards.map((card) => [card.id ?? '', card]));
  const customCardIds = new Set<string>();
  const columns: HandColumn[] = [];

  // 1. 自定义列（按添加顺序排在最左）
  validGroups.forEach((group, customIndex) => {
    const groupCards = group.map((id) => cardById.get(id)).filter((card): card is Card => Boolean(card));
    if (groupCards.length === 0) return;
    group.forEach((id) => customCardIds.add(id));
    const preferred = getPreferredPattern(classifyHand(groupCards, level).patterns, level);
    const ordered = preferred ? orderForPattern(groupCards, preferred, level) : sortByPower(groupCards, level);
    const label = preferred ? shortPatternLabel(preferred) : '自组';
    const isBomb = preferred?.type === 'bomb' || preferred?.type === 'fourJokers' || preferred?.type === 'straightFlush';
    columns.push({
      key: `custom-${customIndex}-${group.join(',')}`,
      label,
      cards: ordered,
      isCustom: true,
      customIndex,
      bombLabel: isBomb ? label : undefined,
    });
  });

  const rest = cards.filter((card) => !customCardIds.has(card.id ?? ''));

  // 2. 逢人配单独放最左一列（紧跟自定义列之后）
  const wilds = sortByPower(rest.filter((card) => isWildCard(card, level)), level);
  if (wilds.length > 0) {
    columns.push({
      key: 'wild',
      label: '配',
      cards: wilds,
      isCustom: false,
      isWildColumn: true,
    });
  }

  const nonWilds = rest.filter((card) => !isWildCard(card, level));
  const jokers = sortByPower(nonWilds.filter((card) => card.rank === 'JK' || card.rank === 'jk'), level);
  const normals = nonWilds.filter((card) => card.rank !== 'JK' && card.rank !== 'jk');

  const jokerColumn: HandColumn | null = jokers.length > 0
    ? {
      key: 'jokers',
      label: '王',
      cards: jokers,
      isCustom: false,
      bombLabel: jokers.length === 4 ? '天王炸' : undefined,
    }
    : null;

  if (sortMode === 'suit') {
    for (const suit of SUIT_ORDER) {
      const suited = normals
        .filter((card) => card.suit === suit)
        .sort((a, b) => naturalIndex(b.rank) - naturalIndex(a.rank) || (a.id ?? '').localeCompare(b.id ?? ''));
      if (suited.length > 0) {
        columns.push({
          key: `suit-${suit}`,
          label: SUIT_SYMBOLS[suit],
          cards: suited,
          isCustom: false,
          suit,
        });
      }
    }
    if (jokerColumn) columns.push(jokerColumn);
    return columns;
  }

  // 'power' 或 'natural'：王列放在配列之后、数字列之前
  if (jokerColumn) columns.push(jokerColumn);

  const byRank = new Map<string, Card[]>();
  for (const card of normals) {
    const list = byRank.get(card.rank) ?? [];
    list.push(card);
    byRank.set(card.rank, list);
  }

  const ranks = [...byRank.keys()].sort((a, b) => {
    if (sortMode === 'power') return rankPower(b as CardRank, level) - rankPower(a as CardRank, level);
    return naturalIndex(a) - naturalIndex(b);
  });

  for (const rank of ranks) {
    const rankCards = (byRank.get(rank) ?? []).sort(
      (a, b) => suitIndex(a.suit) - suitIndex(b.suit) || (a.id ?? '').localeCompare(b.id ?? ''),
    );
    columns.push({
      key: `rank-${rank}`,
      label: rank === level ? `${rank}级` : rank,
      cards: rankCards,
      isCustom: false,
      bombLabel: rankCards.length >= 4 ? `炸×${rankCards.length}` : undefined,
    });
  }

  return columns;
}

/** 给读屏器的列描述。 */
export function columnAccessibleName(col: HandColumn): string {
  if (col.isWildColumn) return `逢人配列，共 ${col.cards.length} 张`;
  if (col.suit) return `${SUIT_NAMES[col.suit]}列，共 ${col.cards.length} 张`;
  if (col.isCustom) return `自定义分组 ${col.label}，共 ${col.cards.length} 张`;
  if (col.key === 'jokers') return `大小王列，共 ${col.cards.length} 张${col.bombLabel ? `，${col.bombLabel}` : ''}`;
  return `${col.label} 列，共 ${col.cards.length} 张${col.bombLabel ? `，${col.bombLabel}` : ''}`;
}
