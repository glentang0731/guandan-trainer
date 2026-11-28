import { isWildCard, rankPower } from '@/domain/guandanRules';
import type { Card, CardRank } from '@/types/guandan';

const SUIT_ORDER = ['hearts', 'spades', 'diamonds', 'clubs'] as const;

function suitIndex(card: Card): number {
  return card.suit === null ? -1 : SUIT_ORDER.indexOf(card.suit);
}

/** 按当前级牌下的牌力从大到小排列：大王、小王、逢人配、其余级牌、A…2；同点数按红黑方梅。 */
export function sortByPower(cards: Card[], level: string): Card[] {
  return [...cards].sort((a, b) =>
    rankPower(b.rank as CardRank, level) - rankPower(a.rank as CardRank, level)
    || Number(isWildCard(b, level)) - Number(isWildCard(a, level))
    || suitIndex(a) - suitIndex(b)
    || (a.id ?? '').localeCompare(b.id ?? ''));
}
