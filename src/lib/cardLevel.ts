import type { Card, GameLevel } from '@/types/guandan';

export type LevelBadge = 'wild' | 'level' | null;

/**
 * 级牌身份只由“本题打几 + 花色”推导：红桃级牌是逢人配，其余花色的级牌只是大于 A 的级牌。
 * 传入 level 时不信任 card.isWild；未传 level（旧页面）才回退到 card.isWild。
 */
export function getLevelBadge(card: Card, level?: GameLevel): LevelBadge {
  if (!level) return card.isWild ? 'wild' : null;
  if (card.rank !== level || card.suit === null) return null;
  return card.suit === 'hearts' ? 'wild' : 'level';
}

/** 手牌中的逢人配张数（红桃级牌）。 */
export function countWildCards(cards: Card[], level: GameLevel): number {
  return cards.filter((card) => card.rank === level && card.suit === 'hearts').length;
}
