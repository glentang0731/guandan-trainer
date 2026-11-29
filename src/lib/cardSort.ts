import { isWildCard, rankPower } from '@/domain/guandanRules';
import type { HandPattern } from '@/domain/guandanRules';
import { sequenceRanks } from '@/domain/quiz';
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

/** 按牌型的读法排列一手牌：连续牌型从小到大，三带二先三张后对子；逢人配按它替代的点数摆放。 */
export function orderForPattern(cards: Card[], pattern: HandPattern, level: string): Card[] {
  const asRank = new Map(pattern.wildAssignments.map((item) => [item.cardId, item.asRank as string]));
  const effective = (card: Card) => asRank.get(card.id ?? '') ?? card.rank;
  const sequence: string[] = sequenceRanks(pattern);
  const base = sortByPower(cards, level);
  if (sequence.length > 0) return [...base].sort((a, b) => sequence.indexOf(effective(a)) - sequence.indexOf(effective(b)));
  if (pattern.type === 'tripleWithPair') {
    return [...base].sort((a, b) => Number(effective(b) === pattern.mainRank) - Number(effective(a) === pattern.mainRank));
  }
  return base;
}
