import { comparePatterns, STANDARD_RANKS } from './guandanRules';
import type { HandPattern, PatternType, StandardRank } from './guandanRules';
import { SUIT_SYMBOLS } from '@/types/guandan';

export const TYPE_LABEL: Record<PatternType, string> = {
  single: '单张',
  pair: '对子',
  triple: '三张',
  tripleWithPair: '三带二',
  straight: '顺子',
  consecutivePairs: '三连对',
  plate: '钢板',
  straightFlush: '同花顺',
  bomb: '炸弹',
  fourJokers: '四大天王',
};

const SEQUENCE_LENGTH: Partial<Record<PatternType, number>> = {
  straight: 5,
  straightFlush: 5,
  consecutivePairs: 3,
  plate: 2,
};

const BOMB_TYPES: PatternType[] = ['bomb', 'straightFlush', 'fourJokers'];

export function typeLabel(type: PatternType): string {
  return TYPE_LABEL[type];
}

export function rankName(rank: string | undefined): string {
  if (rank === 'JK') return '大王';
  if (rank === 'jk') return '小王';
  return rank ?? '';
}

export function sequenceRanks(pattern: HandPattern): StandardRank[] {
  const length = SEQUENCE_LENGTH[pattern.type];
  if (!length || !pattern.sequenceHigh) return [];
  const high = STANDARD_RANKS.indexOf(pattern.sequenceHigh);
  const start = high - length + 1;
  return start < 0 ? ['A', ...STANDARD_RANKS.slice(0, high + 1)] : STANDARD_RANKS.slice(start, high + 1);
}

export function describePattern(pattern: HandPattern): string {
  if (pattern.type === 'fourJokers') return '四大天王';
  const ranks = sequenceRanks(pattern);
  if (ranks.length > 0) return `${TYPE_LABEL[pattern.type]} ${ranks[0]}–${ranks.at(-1)}`;
  if (pattern.type === 'tripleWithPair') return `三带二（三张 ${pattern.mainRank}）`;
  const name = pattern.type === 'bomb' ? `${pattern.cardCount}张炸弹` : TYPE_LABEL[pattern.type];
  return `${name} ${rankName(pattern.mainRank)}`;
}

export function describeWild(pattern: HandPattern): string {
  const substitutions = pattern.wildAssignments.filter((item) => !item.natural);
  if (substitutions.length === 0) return '';
  return `（逢人配当作 ${substitutions.map((item) => `${SUIT_SYMBOLS[item.asSuit]}${item.asRank}`).join('、')}）`;
}

export function isBombTier(pattern: HandPattern): boolean {
  return BOMB_TYPES.includes(pattern.type);
}

function powerOrder(level: string): string {
  const rest = [...STANDARD_RANKS].reverse().filter((rank) => rank !== level);
  return ['大王', '小王', `级牌 ${level}`, rest[0], rest[1], '…', rest.at(-2), rest.at(-1)].join(' > ');
}

/** 用一句话说明两手牌为什么这样比较（a 是“我的/上面”，b 是“桌上的/下面”）。 */
export function explainComparison(a: HandPattern, b: HandPattern, level: string): string {
  const result = comparePatterns(a, b, level);
  if (result === null) return `${describePattern(a)} 和 ${describePattern(b)} 牌型不同，又都不是炸弹，不能互相压。`;
  if (isBombTier(a) !== isBombTier(b)) return '炸弹（包括同花顺、四大天王）能压任何普通牌型。';
  if (isBombTier(a)) {
    if (a.type !== b.type || a.cardCount !== b.cardCount) {
      return '炸弹从小到大：4张炸弹 < 5张炸弹 < 同花顺 < 6张及以上炸弹（张数多的大）< 四大天王。';
    }
    if (a.type === 'straightFlush') return `都是同花顺，比最大的那张：${a.sequenceHigh} 对 ${b.sequenceHigh}（按自然点数，级牌在顺子里不算大）。`;
    return `张数相同的炸弹比点数：${rankName(a.mainRank)} 对 ${rankName(b.mainRank)}。牌力：${powerOrder(level)}。`;
  }
  if (a.sequenceHigh) {
    return `都是${TYPE_LABEL[a.type]}，比最大的那张：${a.sequenceHigh} 对 ${b.sequenceHigh}（按自然点数，级牌在连续牌型里不算大）。`;
  }
  const what = a.type === 'tripleWithPair' ? '三张的点数' : '点数';
  return `都是${TYPE_LABEL[a.type]}，比${what}：${rankName(a.mainRank)} 对 ${rankName(b.mainRank)}。牌力：${powerOrder(level)}。`;
}
