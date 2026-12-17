import {
  canBeat,
  classifyHand,
  comparePatterns,
  createDeck,
  getPreferredPattern,
  isWildCard,
  PATTERN_GUIDE,
  rankPower,
  STANDARD_RANKS,
  SUITS,
} from './guandanRules';
import type { HandPattern, PatternType, StandardRank } from './guandanRules';
import { generateTributeQuiz, generateUpgradeQuiz } from './matchQuiz';
import { solveHand } from './handSolver';
import { generatePlays } from './moveGenerator';
import type { Play } from './moveGenerator';
import { createRng, pickOne, randomLevel, shuffle } from './random';
import { generateSayingQuiz } from './sayingQuiz';
import { generateTeamplayQuiz } from './teamplayQuiz';
import type { Rng } from './random';
import { SUIT_SYMBOLS } from '@/types/guandan';
import type { Card, CardRank, GameLevel, Suit, WildAssignment } from '@/types/guandan';

export type QuizKind = 'identify' | 'compare' | 'beat' | 'find' | 'wild' | 'tribute' | 'upgrade' | 'saying' | 'teamplay';

/** 新题型只能加在末尾：前面的顺序参与出题种子，改了旧题会变。 */
export const QUIZ_KINDS: QuizKind[] = ['identify', 'compare', 'beat', 'find', 'wild', 'tribute', 'upgrade', 'saying', 'teamplay'];

/** 难度：1 入门、2 进阶、3 挑战。 */
export type QuizTier = 1 | 2 | 3;

export const QUIZ_TIERS: QuizTier[] = [1, 2, 3];

export const TIER_NAMES: Record<QuizTier, string> = { 1: '入门', 2: '进阶', 3: '挑战' };

export const QUIZ_KIND_NAMES: Record<QuizKind, string> = {
  identify: '认牌型',
  compare: '比大小',
  beat: '能不能压',
  find: '找出能压的牌',
  wild: '逢人配怎么用',
  tribute: '进贡还贡',
  upgrade: '升几级',
  saying: '口诀',
  teamplay: '配合判断',
};

export interface CardGroup {
  label: string;
  cards: Card[];
  pattern?: HandPattern;
}

interface QuizBase {
  seed: number;
  tier: QuizTier;
  level: StandardRank;
  prompt: string;
  explanation: string;
}

export interface ChoiceQuiz extends QuizBase {
  kind: Exclude<QuizKind, 'find'>;
  mode: 'choice';
  groups: CardGroup[];
  options: string[];
  correctIndex: number;
  /** 解析末尾加粗显示的一句要点。 */
  takeaway?: string;
  /** 8–12 张小手牌逢人配取舍题的元信息，便于测试独立验算。 */
  wildTradeoff?: { bestHands: number; bestBombs: number; optionPlays: Play[] };
}

export interface FindQuiz extends QuizBase {
  kind: 'find';
  mode: 'find';
  table: CardGroup & { pattern: HandPattern };
  hand: Card[];
  answers: Play[];
}

export type Quiz = ChoiceQuiz | FindQuiz;

export const NOT_A_PATTERN = '不成牌型';

const TYPE_LABEL: Record<PatternType, string> = {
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

const LABELS_BY_COUNT: Record<number, string[]> = {
  1: ['单张'],
  2: ['对子', '单张'],
  3: ['三张', '对子'],
  4: ['炸弹', '三张'],
  5: ['三带二', '顺子', '同花顺', '炸弹'],
  6: ['三连对', '钢板', '炸弹'],
};

const SEQUENCE_LENGTH: Partial<Record<PatternType, number>> = { straight: 5, straightFlush: 5, consecutivePairs: 3, plate: 2 };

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

function isBombTier(pattern: HandPattern): boolean {
  return BOMB_TYPES.includes(pattern.type);
}

function powerOrder(level: string): string {
  const rest = [...STANDARD_RANKS].reverse().filter((rank) => rank !== level);
  return ['大王', '小王', `级牌 ${level}`, rest[0], rest[1], '…', rest.at(-2), rest.at(-1)].join(' > ');
}

/** 用一句话说明两手牌为什么这样比较（a 是“我的/左边”，b 是“桌上的/右边”）。 */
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

/** 一手牌容易看错的地方有几处：逢人配替代、含级牌、A 在顺子里、张数多。 */
export function trickiness(pattern: HandPattern, level: string): number {
  const sequence = sequenceRanks(pattern);
  let score = 0;
  if (pattern.wildAssignments.some((item) => !item.natural)) score += 2;
  if (pattern.mainRank === level || sequence.includes(level as StandardRank)) score += 1;
  if (sequence.includes('A')) score += 1;
  if (pattern.cardCount >= 5) score += 1;
  return score;
}

/** 难度越高越偏向容易看错的牌。 */
function pickTricky(rng: Rng, plays: Play[], level: string, tier: QuizTier): Play {
  if (tier === 1) return pickOne(rng, plays);
  const weights = plays.map((play) => (1 + trickiness(play.pattern, level)) ** (tier === 2 ? 1 : 2));
  let roll = rng() * weights.reduce((sum, value) => sum + value, 0);
  for (let i = 0; i < plays.length; i += 1) {
    roll -= weights[i];
    if (roll < 0) return plays[i];
  }
  return plays[plays.length - 1];
}

/** 同牌型两手牌的“差距”，越小越难判断。 */
function gap(a: HandPattern, b: HandPattern, level: string): number {
  if (a.sequenceHigh && b.sequenceHigh) return Math.abs(STANDARD_RANKS.indexOf(a.sequenceHigh) - STANDARD_RANKS.indexOf(b.sequenceHigh));
  return Math.abs(rankPower((a.mainRank ?? '2') as CardRank, level) - rankPower((b.mainRank ?? '2') as CardRank, level));
}

const MAX_ATTEMPTS = 200;

function attempt<T>(build: () => T | null): T {
  for (let i = 0; i < MAX_ATTEMPTS; i += 1) {
    const result = build();
    if (result) return result;
  }
  throw new Error('出题失败：多次尝试仍未得到合格题目');
}

function deal(rng: Rng, count: number, exclude: Set<string> = new Set()): Card[] {
  return shuffle(rng, createDeck().filter((card) => !exclude.has(card.id))).slice(0, count);
}

function group(label: string, play: Play): CardGroup {
  return { label, cards: play.cards, pattern: play.pattern };
}

const IDENTIFY_MIN_CARDS: Record<QuizTier, number> = { 1: 2, 2: 4, 3: 5 };

function generateIdentify(seed: number, tier: QuizTier): ChoiceQuiz {
  const rng = kindRng('identify', seed, tier);
  const level = randomLevel(rng);
  return attempt(() => {
    const hand = deal(rng, 27);
    const plays = generatePlays(hand, level).filter((play) => play.cards.length >= IDENTIFY_MIN_CARDS[tier]);
    if (plays.length === 0) return null;
    const type = pickOne(rng, [...new Set(plays.map((play) => play.pattern.type))]);
    const base = pickTricky(rng, plays.filter((play) => play.pattern.type === type), level, tier);
    let cards = base.cards;
    if (cards.length >= 4 && rng() < 0.45) {
      const others = hand.filter((card) => !cards.includes(card));
      const mutated = [...cards];
      mutated[Math.floor(rng() * mutated.length)] = pickOne(rng, others);
      if (classifyHand(mutated, level).valid) return null;
      cards = mutated;
    }
    const result = classifyHand(cards, level);
    const valid = new Set(result.patterns.map((pattern) => TYPE_LABEL[pattern.type]));
    const preferred = getPreferredPattern(result.patterns, level);
    const correct = preferred ? TYPE_LABEL[preferred.type] : NOT_A_PATTERN;
    const pool = [...(LABELS_BY_COUNT[cards.length] ?? ['炸弹']), ...shuffle(rng, Object.values(TYPE_LABEL))];
    const distractors = [...new Set(pool)].filter((label) => label !== correct && !valid.has(label)).slice(0, 2);
    if (correct !== NOT_A_PATTERN) distractors.push(NOT_A_PATTERN);
    else distractors.push([...new Set(pool)].find((label) => !distractors.includes(label))!);
    const options = shuffle(rng, [correct, ...distractors]);
    let explanation: string;
    if (preferred) {
      const guide = PATTERN_GUIDE.find((item) => item.type === preferred.type)?.description ?? '';
      const others = [...valid].filter((label) => label !== correct);
      explanation = `这是${describePattern(preferred)}${describeWild(preferred)}。${guide}`
        + (others.length > 0 ? ` 这几张也能当作${others.join('、')}出，题目问的是最大的牌型。` : '');
    } else {
      const guide = PATTERN_GUIDE.find((item) => item.type === base.pattern.type)?.description ?? '';
      explanation = `这几张凑不成任何牌型。看起来像${TYPE_LABEL[base.pattern.type]}，但${TYPE_LABEL[base.pattern.type]}要求：${guide}`;
    }
    return {
      kind: 'identify',
      mode: 'choice',
      seed,
      tier,
      level,
      prompt: '这几张牌是什么牌型？能组成多种时选最大的。',
      groups: [{ label: '', cards }],
      options,
      correctIndex: options.indexOf(correct),
      explanation,
    };
  });
}

type PairMode = 'same' | 'bomb' | 'different';

/** 进阶起，同牌型只在差距最小的几手里挑。 */
const CLOSEST_POOL: Record<QuizTier, number> = { 1: Infinity, 2: 4, 3: 2 };

function pickPair(rng: Rng, level: string, mode: PairMode, tier: QuizTier): [Play, Play] | null {
  const deck = shuffle(rng, createDeck());
  const plays1 = generatePlays(deck.slice(0, 27), level);
  const plays2 = generatePlays(deck.slice(27, 54), level);
  const ordinary = (plays: Play[]) => plays.filter((play) => !isBombTier(play.pattern) && (tier === 1 || play.pattern.type !== 'single'));
  const bombs = (plays: Play[]) => plays.filter((play) => isBombTier(play.pattern));
  const closest = (a: Play, pool: Play[]) => {
    const sorted = shuffle(rng, pool).sort((x, y) => gap(a.pattern, x.pattern, level) - gap(a.pattern, y.pattern, level));
    return pickOne(rng, sorted.slice(0, Math.min(sorted.length, CLOSEST_POOL[tier])));
  };
  if (mode === 'same') {
    const pool = ordinary(plays1);
    if (pool.length === 0) return null;
    const a = pickTricky(rng, pool, level, tier);
    const matches = plays2.filter((play) => play.pattern.type === a.pattern.type && play.pattern.cardCount === a.pattern.cardCount);
    return matches.length > 0 ? [a, closest(a, matches)] : null;
  }
  if (mode === 'bomb') {
    const pool = bombs(plays1);
    if (pool.length === 0) return null;
    const second = rng() < (tier === 1 ? 0.5 : 0.8) ? bombs(plays2) : ordinary(plays2);
    return second.length > 0 ? [pickOne(rng, pool), pickTricky(rng, second, level, tier)] : null;
  }
  const pool = ordinary(plays1);
  if (pool.length === 0) return null;
  const a = pickTricky(rng, pool, level, tier);
  const others = ordinary(plays2).filter((play) => play.pattern.type !== a.pattern.type
    && (tier === 1 || play.pattern.cardCount === a.pattern.cardCount));
  return others.length > 0 ? [a, pickTricky(rng, others, level, tier)] : null;
}

function pickMode(rng: Rng, sameWeight: number): PairMode {
  const roll = rng();
  if (roll < sameWeight) return 'same';
  return roll < sameWeight + (1 - sameWeight) / 2 ? 'bomb' : 'different';
}

const COMPARE_OPTIONS = ['左边大', '右边大', '一样大', '不能比（牌型不同）'];

function hasDistinctReadings(patterns: HandPattern[]): boolean {
  return new Set(patterns.map((pattern) => `${pattern.type}:${pattern.mainRank ?? ''}:${pattern.sequenceHigh ?? ''}`)).size > 1;
}

/**
 * 一组实体牌的“非支配最强合法读法”集合：
 * - 若能组成炸弹类（炸弹/同花顺/四大天王），最强的炸弹类读法严格压过其余一切读法，只保留这一种；
 * - 否则普通牌型之间不可互比，每种可组成的普通牌型各保留牌力最强的一种读法。
 */
export function maximalReadings(cards: Card[], level: string): HandPattern[] {
  const patterns = classifyHand(cards, level).patterns;
  if (patterns.length === 0) return [];
  const preferred = getPreferredPattern(patterns, level)!;
  if (isBombTier(preferred)) return [preferred];
  const byType = new Map<PatternType, HandPattern>();
  for (const pattern of patterns) {
    if (!byType.has(pattern.type)) byType.set(pattern.type, pattern);
  }
  return [...byType.values()];
}

/** 比大小统一口径：仅当双方全部非支配合法读法两两比较均得到同一结果时才算答案唯一。 */
export function evaluateCompareHands(leftCards: Card[], rightCards: Card[], level: string): {
  left: HandPattern;
  right: HandPattern;
  result: -1 | 0 | 1 | null;
  correctIndex: number;
  ambiguous: boolean;
  uniqueOutcome: boolean;
} {
  const leftPatterns = classifyHand(leftCards, level).patterns;
  const rightPatterns = classifyHand(rightCards, level).patterns;
  const left = getPreferredPattern(leftPatterns, level)!;
  const right = getPreferredPattern(rightPatterns, level)!;
  const result = comparePatterns(left, right, level);
  const correctIndex = result === 1 ? 0 : result === -1 ? 1 : result === 0 ? 2 : 3;
  const leftMax = maximalReadings(leftCards, level);
  const rightMax = maximalReadings(rightCards, level);
  const outcomes = new Set(leftMax.flatMap((l) => rightMax.map((r) => comparePatterns(l, r, level))));
  return {
    left,
    right,
    result,
    correctIndex,
    ambiguous: hasDistinctReadings(leftPatterns) || hasDistinctReadings(rightPatterns),
    uniqueOutcome: outcomes.size === 1,
  };
}

/** 能不能压统一口径：桌上按声明读法（默认最强读法），自己遍历全部合法读法，只要存在能压住的即判“能压”。 */
export function evaluateBeatHands(tableCards: Card[], myCards: Card[], level: string): {
  table: HandPattern;
  mine: HandPattern;
  beats: boolean;
  tableAmbiguous: boolean;
} {
  const tablePatterns = classifyHand(tableCards, level).patterns;
  const table = getPreferredPattern(tablePatterns, level)!;
  const myPatterns = classifyHand(myCards, level).patterns;
  const beating = myPatterns.find((pattern) => canBeat(pattern, table, level));
  const mine = beating ?? getPreferredPattern(myPatterns, level)!;
  return {
    table,
    mine,
    beats: !!beating,
    tableAmbiguous: hasDistinctReadings(tablePatterns),
  };
}

function generateCompare(seed: number, tier: QuizTier): ChoiceQuiz {
  const rng = kindRng('compare', seed, tier);
  const level = randomLevel(rng);
  const mode = pickMode(rng, 0.55);
  const [leftPlay, rightPlay] = attempt(() => {
    const pair = pickPair(rng, level, mode, tier);
    if (!pair) return null;
    // 排除存在不可互比多重读法导致答案不唯一的题目（如既能成钢板又能成三连对）。
    return evaluateCompareHands(pair[0].cards, pair[1].cards, level).uniqueOutcome ? pair : null;
  });
  const { left, right, correctIndex, ambiguous } = evaluateCompareHands(leftPlay.cards, rightPlay.cards, level);
  const leftWild = describeWild(left);
  const rightWild = describeWild(right);
  const wildNote = leftWild || rightWild
    ? `（按最大读法：左边${describePattern(left)}${leftWild}，右边${describePattern(right)}${rightWild}）`
    : '';
  return {
    kind: 'compare',
    mode: 'choice',
    seed,
    tier,
    level,
    prompt: ambiguous ? '这两手牌谁大？（有多种组法时按最大的算）' : '这两手牌谁大？',
    groups: [
      group('左边', { cards: leftPlay.cards, pattern: left }),
      group('右边', { cards: rightPlay.cards, pattern: right }),
    ],
    options: COMPARE_OPTIONS,
    correctIndex,
    explanation: `${COMPARE_OPTIONS[correctIndex].replace('（牌型不同）', '')}。${explainComparison(left, right, level)}${wildNote}`,
  };
}

const BEAT_OPTIONS = ['能压', '压不住'];

function generateBeat(seed: number, tier: QuizTier): ChoiceQuiz {
  const rng = kindRng('beat', seed, tier);
  const level = randomLevel(rng);
  const mode = pickMode(rng, 0.6);
  const [tablePlay, minePlay] = attempt(() => pickPair(rng, level, mode, tier));
  const { table, mine, beats, tableAmbiguous } = evaluateBeatHands(tablePlay.cards, minePlay.cards, level);
  const sameButNotHigher = comparePatterns(mine, table, level) === 0 ? '一样大也压不住，必须比桌上的大。' : '';
  const mineWild = describeWild(mine);
  const wildNote = mineWild ? `（你这手按${describePattern(mine)}${mineWild}出）` : '';
  const tableLabel = tableAmbiguous ? `桌上（按${describePattern(table)}${describeWild(table)}出）` : '桌上';
  return {
    kind: 'beat',
    mode: 'choice',
    seed,
    tier,
    level,
    prompt: '桌上是上家出的牌。我这手能压住吗？',
    groups: [
      group(tableLabel, { cards: tablePlay.cards, pattern: table }),
      group('我的', { cards: minePlay.cards, pattern: mine }),
    ],
    options: BEAT_OPTIONS,
    correctIndex: beats ? 0 : 1,
    explanation: `${beats ? '能压' : '压不住'}。${explainComparison(mine, table, level)}${wildNote}${sameButNotHigher}`,
  };
}

const FIND_TABLE_TYPES: Record<QuizTier, PatternType[]> = {
  1: ['single', 'single', 'single', 'pair', 'pair', 'pair', 'triple', 'triple', 'tripleWithPair', 'straight', 'consecutivePairs', 'plate'],
  2: ['single', 'pair', 'pair', 'triple', 'tripleWithPair', 'tripleWithPair', 'straight', 'straight', 'consecutivePairs', 'plate'],
  3: ['pair', 'triple', 'tripleWithPair', 'tripleWithPair', 'straight', 'straight', 'consecutivePairs', 'consecutivePairs', 'plate', 'bomb'],
};
export const FIND_HAND_SIZE: Record<QuizTier, number> = { 1: 12, 2: 14, 3: 16 };
/** 桌上的牌偏小的程度：指数越大越偏向小牌（更容易压得住）。 */
const FIND_LOW_BIAS: Record<QuizTier, number> = { 1: 3, 2: 2, 3: 1.5 };

function generateFind(seed: number, tier: QuizTier): FindQuiz {
  const rng = kindRng('find', seed, tier);
  const level = randomLevel(rng);
  const wildIds = new Set(createDeck().filter((card) => isWildCard(card, level)).map((card) => card.id ?? ''));
  return attempt(() => {
    const tablePlays = generatePlays(deal(rng, 27), level);
    const type = pickOne(rng, FIND_TABLE_TYPES[tier]);
    const candidates = tablePlays.filter((play) => play.pattern.type === type);
    if (candidates.length === 0) return null;
    const table = candidates[Math.floor(rng() ** FIND_LOW_BIAS[tier] * candidates.length)];
    const used = new Set(table.cards.map((card) => card.id ?? ''));
    const hand = deal(rng, FIND_HAND_SIZE[tier], used);
    if (tier === 3 && !hand.some((card) => wildIds.has(card.id ?? '')) && rng() < 0.6) {
      const wild = [...wildIds].find((id) => !used.has(id));
      if (wild) hand[0] = createDeck().find((card) => card.id === wild)!;
    }
    const answers = generatePlays(hand, level, table.pattern);
    return {
      kind: 'find',
      mode: 'find',
      seed,
      tier,
      level,
      prompt: '桌上是上家出的牌。从手牌里选出能压住它的牌；压不住就点“要不起”。',
      table: { label: '桌上', cards: table.cards, pattern: table.pattern },
      hand,
      answers,
      explanation: explainFind(table.pattern, answers),
    };
  });
}

function explainFind(table: HandPattern, answers: Play[]): string {
  if (answers.length === 0) return `这手牌压不住 ${describePattern(table)}，应该点“要不起”。`;
  const ordinary = answers.filter((play) => !isBombTier(play.pattern));
  const bombs = answers.filter((play) => isBombTier(play.pattern));
  const examples = (ordinary.length > 0 ? ordinary : bombs).slice(0, 3).map((play) => describePattern(play.pattern) + describeWild(play.pattern));
  return `能压住的出法有 ${answers.length} 种，例如：${examples.join('；')}。`
    + (ordinary.length > 0 && bombs.length > 0 ? ' 用炸弹也能压，但一般先用同牌型的牌。' : '');
}

export interface FindCheck {
  correct: boolean;
  message: string;
}

/** 判定“找出能压的牌”：selectedIds 为空表示点了“要不起”。 */
export function checkFind(quiz: FindQuiz, selectedIds: string[]): FindCheck {
  if (selectedIds.length === 0) {
    return quiz.answers.length === 0
      ? { correct: true, message: '对，这手牌压不住。' }
      : { correct: false, message: `其实压得住。${quiz.explanation}` };
  }
  const ids = new Set(selectedIds);
  const cards = quiz.hand.filter((card) => card.id && ids.has(card.id));
  const result = classifyHand(cards, quiz.level);
  if (!result.valid) return { correct: false, message: `选的牌不成牌型。${quiz.explanation}` };
  const beating = result.patterns.find((pattern) => canBeat(pattern, quiz.table.pattern, quiz.level));
  if (beating) return { correct: true, message: `对，${describePattern(beating)}${describeWild(beating)} 能压住 ${describePattern(quiz.table.pattern)}。` };
  const preferred = getPreferredPattern(result.patterns, quiz.level)!;
  const tie = comparePatterns(preferred, quiz.table.pattern, quiz.level) === 0 ? '一样大也压不住，必须比桌上的大。' : '';
  return {
    correct: false,
    message: `${describePattern(preferred)} 压不住。${explainComparison(preferred, quiz.table.pattern, quiz.level)}${tie} ${quiz.explanation}`,
  };
}

const WILD_TARGET_TYPES: Record<QuizTier, PatternType[]> = {
  1: ['tripleWithPair', 'straight', 'consecutivePairs', 'plate', 'straightFlush', 'bomb'],
  2: ['straight', 'consecutivePairs', 'plate', 'straightFlush'],
  3: ['consecutivePairs', 'plate', 'straightFlush'],
};

function wildUsageLabel(play: Play, level: string): string {
  const { pattern } = play;
  if (pattern.type === 'single') return `配当级牌 ${level} 单出`;
  const sub = pattern.wildAssignments.find((item) => !item.natural);
  if (pattern.type === 'tripleWithPair') {
    const asRank = new Map(pattern.wildAssignments.map((item) => [item.cardId, item.asRank as string]));
    const pairRank = play.cards.map((card) => asRank.get(card.id ?? '') ?? card.rank).find((rank) => rank !== pattern.mainRank);
    return `补成 三带二（三张 ${pattern.mainRank} 带一对 ${pairRank}）`;
  }
  if (pattern.type === 'straightFlush') {
    return `补成 ${describePattern(pattern)}${sub ? `（配当 ${SUIT_SYMBOLS[sub.asSuit]}${sub.asRank}）` : ''}`;
  }
  if (pattern.type === 'bomb') return `补成 ${describePattern(pattern)}`;
  return `补成 ${describePattern(pattern)}${sub ? `（配当 ${sub.asRank}）` : ''}`;
}

function bombCountOf(plays: Play[]): number {
  return plays.filter((play) => isBombTier(play.pattern)).length;
}

/**
 * 8–12 张小手牌逢人配取舍题（阶段 D，融入 wild 进阶/挑战档）：
 * 展示 8–12 张含 1 张逢人配的手牌，比较把配用在不同组合后整手牌的“最少手数与炸弹数”。
 */
function generateWildTradeoff(rng: Rng, seed: number, tier: 2 | 3, level: StandardRank): ChoiceQuiz | null {
  const deck = createDeck();
  const wildCards = deck.filter((card) => isWildCard(card, level));
  const wild = pickOne(rng, wildCards);
  const size = tier === 2 ? 8 + Math.floor(rng() * 3) : 10 + Math.floor(rng() * 3);
  const hand = [wild, ...deal(rng, size - 1, new Set(wildCards.map((card) => card.id)))];
  const solution = solveHand(hand, level);
  const bestHands = solution.hands;
  const bestBombs = bombCountOf(solution.plays);
  const bestPlay = solution.plays.find((play) => play.cards.some((card) => card.id === wild.id));
  if (!bestPlay || bestPlay.cards.length < 4) return null;

  const evalPlay = (play: Play) => {
    const used = new Set(play.cards.map((card) => card.id));
    const rest = hand.filter((card) => !used.has(card.id));
    const restSol = rest.length === 0 ? { hands: 0, plays: [] as Play[] } : solveHand(rest, level);
    return {
      hands: 1 + restSol.hands,
      bombs: (isBombTier(play.pattern) ? 1 : 0) + bombCountOf(restSol.plays),
    };
  };

  // 同一种“配的用法文案”可能对应多种实体牌取法，取该文案能达到的最好（最少手数、最多炸弹）成绩，避免冤枉选项。
  const byLabel = new Map<string, { label: string; play: Play; hands: number; bombs: number }>();
  const register = (play: Play) => {
    if (!play.cards.some((card) => card.id === wild.id)) return;
    const label = wildUsageLabel(play, level);
    const score = evalPlay(play);
    const existing = byLabel.get(label);
    if (!existing || score.hands < existing.hands || (score.hands === existing.hands && score.bombs > existing.bombs)) {
      byLabel.set(label, { label, play, ...score });
    }
  };
  register(bestPlay);
  for (const play of generatePlays(hand, level)) register(play);

  const bestLabel = wildUsageLabel(bestPlay, level);
  const bestEntry = byLabel.get(bestLabel)!;
  if (bestEntry.hands !== bestHands || bestEntry.bombs !== bestBombs) return null;

  const strictlyWorse = [...byLabel.values()].filter((entry) =>
    entry.label !== bestLabel && (entry.hands > bestHands || (entry.hands === bestHands && entry.bombs < bestBombs)));
  if (strictlyWorse.length < 2) return null;

  // 尽量选不同牌型的干扰项，让取舍更清晰（例如配炸弹 vs 凑对子 vs 单出 vs 凑顺子）。
  const picked: typeof strictlyWorse = [];
  const usedTypes = new Set<PatternType>();
  for (const entry of shuffle(rng, strictlyWorse)) {
    if (!usedTypes.has(entry.play.pattern.type)) {
      usedTypes.add(entry.play.pattern.type);
      picked.push(entry);
    }
    if (picked.length === 3) break;
  }
  for (const entry of shuffle(rng, strictlyWorse)) {
    if (picked.length === 3) break;
    if (!picked.includes(entry)) picked.push(entry);
  }
  if (picked.length < 2) return null;

  const entries = shuffle(rng, [bestEntry, ...picked]);
  const options = entries.map((entry) => entry.label);
  const correctIndex = entries.indexOf(bestEntry);
  const planText = solution.plays.map((play) => describePattern(play.pattern)).join(' + ');
  const wrongLines = entries
    .filter((entry) => entry !== bestEntry)
    .map((entry) => {
      const diff = entry.hands > bestHands
        ? `整手要 ${entry.hands} 手（多出 ${entry.hands - bestHands} 手）`
        : `虽然也是 ${entry.hands} 手，但炸弹（含同花顺）只剩 ${entry.bombs} 个`;
      return `「${entry.label}」：${diff}。`;
    });
  return {
    kind: 'wild',
    mode: 'choice',
    seed,
    tier,
    level,
    prompt: `这手 ${hand.length} 张牌里有一张逢人配（红桃 ${level}）。按一种最少手数的分法（手数相同时多留炸弹、同花顺），配怎么用更好？`,
    groups: [{ label: `你的手牌（${hand.length} 张）`, cards: hand }],
    options,
    correctIndex,
    explanation: [
      `选「${bestEntry.label}」：按一种最少手数的分法，整手牌只要 ${bestHands} 手${bestBombs > 0 ? `、能留 ${bestBombs} 个炸弹（含同花顺）` : ''}（例如：${planText}）。`,
      ...wrongLines,
    ].join('\n'),
    takeaway: '逢人配优先拿去补炸弹、同花顺或能明显少手数的长牌，少拿去配散对子或单出。',
    wildTradeoff: { bestHands, bestBombs, optionPlays: entries.map((entry) => entry.play) },
  };
}

function generateWild(seed: number, tier: QuizTier): ChoiceQuiz {
  const rng = kindRng('wild', seed, tier);
  const level = randomLevel(rng);
  const wantTradeoff = (tier === 2 && rng() < 0.4) || (tier === 3 && rng() < 0.5);
  if (wantTradeoff) {
    return attempt(() => generateWildTradeoff(rng, seed, tier as 2 | 3, level));
  }
  const deck = createDeck();
  const wildCards = deck.filter((card) => isWildCard(card, level));
  return attempt(() => {
    const wild = pickOne(rng, wildCards);
    const hand = [wild, ...deal(rng, 15, new Set(wildCards.map((card) => card.id)))];
    const plays = generatePlays(hand, level).filter((play) =>
      WILD_TARGET_TYPES[tier].includes(play.pattern.type)
      && play.pattern.wildAssignments.length === 1
      && !play.pattern.wildAssignments[0].natural);
    if (plays.length === 0) return null;
    const type = pickOne(rng, [...new Set(plays.map((play) => play.pattern.type))]);
    const play = pickOne(rng, plays.filter((item) => item.pattern.type === type));
    const answer = play.pattern.wildAssignments[0];
    const flush = type === 'straightFlush';
    const works = (asRank: StandardRank, asSuit: Suit) => {
      const declaration: WildAssignment = {
        cardId: wild.id,
        asRank: asRank as GameLevel,
        asSuit,
        natural: asRank === level && asSuit === 'hearts',
      };
      return classifyHand(play.cards, level, [declaration]).patterns.some((pattern) => pattern.type === type);
    };
    const label = (asRank: StandardRank, asSuit: Suit) => (flush ? `${SUIT_SYMBOLS[asSuit]}${asRank}` : asRank);
    const naturalRanks = play.cards.filter((card) => card.id !== wild.id).map((card) => STANDARD_RANKS.indexOf(card.rank as StandardRank));
    const distance = (rank: StandardRank) => Math.min(...naturalRanks.map((index) => Math.abs(index - STANDARD_RANKS.indexOf(rank))));
    const candidates = shuffle(rng, STANDARD_RANKS.flatMap((rank) =>
      (flush ? SUITS : ['hearts' as Suit]).map((suit) => ({ rank, suit }))));
    const wrong = candidates
      .filter(({ rank, suit }) => !works(rank, suit))
      .sort((x, y) => distance(x.rank) - distance(y.rank));
    const distractors: string[] = [];
    for (const item of wrong) {
      const text = label(item.rank, item.suit);
      if (!distractors.includes(text)) distractors.push(text);
      if (distractors.length === 3) break;
    }
    const correct = label(answer.asRank, answer.asSuit);
    const alternatives = candidates
      .filter(({ rank, suit }) => works(rank, suit))
      .map(({ rank, suit }) => label(rank, suit))
      .filter((text, index, all) => text !== correct && all.indexOf(text) === index);
    const options = shuffle(rng, [correct, ...distractors]);
    return {
      kind: 'wild',
      mode: 'choice',
      seed,
      tier,
      level,
      prompt: `这手牌里有一张逢人配（带“配”）。配当作哪张牌，才能组成${TYPE_LABEL[type]}？`,
      groups: [{ label: '', cards: play.cards }],
      options,
      correctIndex: options.indexOf(correct),
      explanation: `配当作 ${correct}，组成 ${describePattern(play.pattern)}。`
        + (alternatives.length > 0 ? `当作 ${alternatives.join('、')} 也可以，但选项里只有 ${correct}。` : '')
        + '逢人配可以替代任何一张非王的牌（包括 2），不能当大小王。',
    };
  });
}

const GENERATORS: Record<QuizKind, (seed: number, tier: QuizTier) => Quiz> = {
  identify: generateIdentify,
  compare: generateCompare,
  beat: generateBeat,
  find: generateFind,
  wild: generateWild,
  tribute: generateTributeQuiz,
  upgrade: generateUpgradeQuiz,
  saying: generateSayingQuiz,
  teamplay: generateTeamplayQuiz,
};

export function generateQuiz(kind: QuizKind, seed: number, tier: QuizTier = 1): Quiz {
  return GENERATORS[kind](seed, tier);
}

function kindRng(kind: QuizKind, seed: number, tier: QuizTier): Rng {
  return createRng(Math.imul(seed, 0x9e3779b1) + QUIZ_KINDS.indexOf(kind) * 0x85ebca6b + (tier - 1) * 0x27d4eb2f);
}

function faces(cards: Card[]): string {
  return cards.map((card) => `${card.rank}${card.suit ?? ''}`).sort().join(',');
}

/** 内容相同的题目签名相同，用于跨课去重。 */
export function quizSignature(quiz: Quiz): string {
  const parts = quiz.mode === 'find'
    ? [faces(quiz.table.cards), faces(quiz.hand)]
    : quiz.groups.map((item) => faces(item.cards));
  if (quiz.kind === 'tribute' || quiz.kind === 'upgrade' || quiz.kind === 'saying' || quiz.kind === 'teamplay') parts.push(quiz.prompt);
  return `${quiz.kind}|${quiz.level}|${parts.join('/')}`;
}
