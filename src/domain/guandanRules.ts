import type { Card, GameLevel, Suit } from '@/types/guandan';

export const RULESET_ID = 'guandan-competition-2022-v1' as const;
export const STANDARD_RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'] as const;
export const SUITS: Suit[] = ['hearts', 'spades', 'diamonds', 'clubs'];
export const RULESET_CONFIG = {
  id: RULESET_ID,
  deckCopies: 2,
  players: 4,
  cardsPerPlayer: 27,
  cardsPerPhysicalFace: 2,
  jokersPerColor: 2,
  wildcardSuit: 'hearts' as Suit,
  maxWildcardsPerPlay: 2,
  minBombSize: 4,
  maxBombSize: 10,
} as const;

export const RULES_OVERVIEW = {
  deck: `${RULESET_CONFIG.deckCopies} 副牌，共 ${RULESET_CONFIG.deckCopies * 54} 张；四家各 ${RULESET_CONFIG.cardsPerPlayer} 张。`,
  rankOrder: '大王 > 小王 > 当前级牌 > A > K > Q > J > 10 > 9 > 8 > 7 > 6 > 5 > 4 > 3 > 2',
  sequenceRule: '连续牌型按自然点数；A 可作低端 A-2-3-4-5 或高端 10-J-Q-K-A，不可循环跨接。',
  bombLadder: [
    { label: '普通牌型', description: '同一牌型、张数和点数比较。' },
    { label: `${RULESET_CONFIG.minBombSize} 张炸弹`, description: '炸弹中最小一级。' },
    { label: '五张炸弹', description: '高于四张炸弹。' },
    { label: '同花顺', description: '高于五张炸弹。' },
    { label: `六至${RULESET_CONFIG.maxBombSize}张炸弹`, description: '张数越多越大；张数相同时比较点数。' },
    { label: '四大天王', description: '两张大王加两张小王，最高。' },
  ],
  wildRules: [
    '红桃当前级牌是逢人配；其他花色的级牌不是逢人配。',
    '逢人配可按级牌本身使用，也可替代任何一张非王牌，包括 2。',
    '单张逢人配按当前级牌计；不能替代大王或小王。',
    '一手含逢人配时，判型和牌桌记录都要保留声明的替代点数/花色。',
  ],
} as const;

export const PATTERN_GUIDE = [
  { type: 'single', name: '单张', description: '任意一张牌；逢人配单张按级牌自身点数。' },
  { type: 'pair', name: '对子', description: '两张同点数牌；王牌对子必须同为大王或同为小王。' },
  { type: 'triple', name: '三张', description: '三张同点数的普通牌。' },
  { type: 'tripleWithPair', name: '三带二', description: '三张同点数加一对，比较三张的点数。' },
  { type: 'straight', name: '顺子', description: '恰好五张连续点数；2 可参与，A 可作低端 A-2-3-4-5 或高端 10-J-Q-K-A。' },
  { type: 'consecutivePairs', name: '连对', description: '恰好三对、三个连续点数，共六张；不循环连接。' },
  { type: 'plate', name: '钢板', description: '两个连续点数各三张，共六张；A-2 可作低端，不循环连接。' },
  { type: 'straightFlush', name: '同花顺', description: '恰好五张同花连续牌，属于炸弹层级。' },
  { type: 'bomb', name: '炸弹', description: '4–10 张同点数牌（逢人配可补足）；同张数比点数，较多张数优先。' },
  { type: 'fourJokers', name: '四大天王', description: '两张大王加两张小王，压过所有其他牌型。' },
] as const;

export type StandardRank = (typeof STANDARD_RANKS)[number];
export type CardRank = StandardRank | 'jk' | 'JK';
export type PatternType =
  | 'single'
  | 'pair'
  | 'triple'
  | 'tripleWithPair'
  | 'straight'
  | 'consecutivePairs'
  | 'plate'
  | 'bomb'
  | 'straightFlush'
  | 'fourJokers';

export interface CardInstance extends Card {
  id: string;
  rank: CardRank;
}

export interface WildAssignment {
  cardId: string;
  asRank: StandardRank;
  asSuit: Suit;
  natural: boolean;
}

export interface HandPattern {
  rulesetId: typeof RULESET_ID;
  type: PatternType;
  cardIds: string[];
  cardCount: number;
  mainRank?: CardRank;
  sequenceHigh?: StandardRank;
  wildAssignments: WildAssignment[];
}

export interface ClassificationResult {
  valid: boolean;
  patterns: HandPattern[];
  reason?: string;
}

interface NormalizedCard {
  id: string;
  rank: CardRank;
  suit: Suit | null;
  isWild: boolean;
}

interface RankAssignment {
  cardId: string;
  asRank: StandardRank;
  asSuit: Suit;
  natural: boolean;
}

const RANK_SET = new Set<string>(STANDARD_RANKS);
const SUIT_SET = new Set<string>(SUITS);
const RANK_INDEX = new Map<string, number>(STANDARD_RANKS.map((rank, index) => [rank, index]));

function isStandardRank(value: string): value is StandardRank {
  return RANK_SET.has(value);
}

function isCardRank(value: string): value is CardRank {
  return isStandardRank(value) || value === 'jk' || value === 'JK';
}

function isSuit(value: string): value is Suit {
  return SUIT_SET.has(value);
}

function isJokerRank(rank: string): rank is 'jk' | 'JK' {
  return rank === 'jk' || rank === 'JK';
}

export function isWildCard(card: Pick<Card, 'rank' | 'suit'>, level: string): boolean {
  return card.suit === RULESET_CONFIG.wildcardSuit && card.rank === level && isStandardRank(card.rank);
}

/** Build both physical decks with unique IDs. Optional `level` adds a UI hint; rules still derive wild status. */
export function createDeck(level?: GameLevel): CardInstance[] {
  const ranks = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'] as const;
  const deck: CardInstance[] = [];
  for (let copy = 0; copy < RULESET_CONFIG.deckCopies; copy += 1) {
    for (const rank of ranks) {
      for (const suit of SUITS) {
        const card: CardInstance = { id: `deck-${copy}:${suit}:${rank}`, rank, suit };
        if (level) card.isWild = isWildCard(card, level);
        deck.push(card);
      }
    }
    deck.push({ id: `deck-${copy}:joker:black`, rank: 'JK', suit: null });
    deck.push({ id: `deck-${copy}:joker:red`, rank: 'jk', suit: null });
  }
  return deck;
}

function normalizeCards(cards: Card[], level: string): { cards: NormalizedCard[]; reason?: string } {
  if (!isStandardRank(level)) return { cards: [], reason: `未知级牌：${level}` };
  const ids = new Set<string>();
  const physicalCounts = new Map<string, number>();
  const normalized: NormalizedCard[] = [];
  for (const [index, card] of cards.entries()) {
    const id = card.id || `hand-${index}`;
    if (ids.has(id)) return { cards: [], reason: '同一张实体牌被重复选择' };
    ids.add(id);
    if (!isCardRank(card.rank)) return { cards: [], reason: `未知牌面：${card.rank}` };
    if (isJokerRank(card.rank)) {
      if (card.suit !== null) return { cards: [], reason: '王牌不能带普通花色' };
    } else if (card.suit === null || !isSuit(card.suit)) {
      return { cards: [], reason: `普通牌缺少有效花色：${card.rank}` };
    }
    const physicalKey = isJokerRank(card.rank) ? `joker:${card.rank}` : `${card.suit}:${card.rank}`;
    const copies = (physicalCounts.get(physicalKey) ?? 0) + 1;
    const copyLimit = isJokerRank(card.rank) ? RULESET_CONFIG.jokersPerColor : RULESET_CONFIG.cardsPerPhysicalFace;
    if (copies > copyLimit) return { cards: [], reason: `实体牌库存超过两副牌：${card.rank} ${card.suit ?? ''}`.trim() };
    physicalCounts.set(physicalKey, copies);
    normalized.push({
      id,
      rank: card.rank,
      suit: card.suit,
      // Never trust the legacy data flag: this is derived from the selected ruleset.
      isWild: isWildCard(card, level),
    });
  }
  return { cards: normalized };
}

function makeAssignments(
  wildCards: NormalizedCard[],
  explicit: WildAssignment[] | undefined,
): RankAssignment[][] | { reason: string } {
  if (wildCards.length > RULESET_CONFIG.maxWildcardsPerPlay) return { reason: '单手包含超过两张逢人配，不符合本副牌库存' };
  if (explicit !== undefined) {
    const byId = new Map<string, WildAssignment>();
    for (const assignment of explicit) {
      if (byId.has(assignment.cardId)) return { reason: '逢人配声明重复' };
      const physical = wildCards.find((card) => card.id === assignment.cardId);
      if (!physical) return { reason: '逢人配声明指向了非逢人配或不存在的牌' };
      if (!isStandardRank(assignment.asRank) || !isSuit(assignment.asSuit)) {
        return { reason: '逢人配只能声明为一种普通牌的点数和花色' };
      }
      byId.set(assignment.cardId, assignment);
    }
    return [wildCards.map((card) => {
      const chosen = byId.get(card.id);
      const asRank = chosen?.asRank ?? (card.rank as StandardRank);
      const asSuit = chosen?.asSuit ?? (card.suit as Suit);
      return {
        cardId: card.id,
        asRank,
        asSuit,
        natural: asRank === card.rank && asSuit === card.suit,
      };
    })];
  }

  let combinations: RankAssignment[][] = [[]];
  for (const card of wildCards) {
    const choices = STANDARD_RANKS.map<RankAssignment>((asRank) => ({
      cardId: card.id,
      asRank,
      asSuit: card.suit as Suit,
      natural: asRank === card.rank,
    }));
    combinations = combinations.flatMap((current) => choices.map((choice) => [...current, choice]));
  }
  return combinations;
}

function countRanks(cards: { rank: CardRank }[]): Map<CardRank, number> {
  const counts = new Map<CardRank, number>();
  for (const card of cards) counts.set(card.rank, (counts.get(card.rank) ?? 0) + 1);
  return counts;
}

function hasExactRanks(cards: { rank: CardRank }[], ranks: readonly StandardRank[], copiesPerRank: number): boolean {
  if (cards.some((card) => isJokerRank(card.rank))) return false;
  const actual = countRanks(cards);
  if (actual.size !== ranks.length) return false;
  return ranks.every((rank) => actual.get(rank) === copiesPerRank);
}

function sequenceWindows(length: 2 | 3 | 5): StandardRank[][] {
  const windows: StandardRank[][] = [];
  windows.push(['A', ...STANDARD_RANKS.slice(0, length - 1)] as StandardRank[]);
  for (let start = 0; start <= STANDARD_RANKS.length - length; start += 1) {
    windows.push(STANDARD_RANKS.slice(start, start + length) as StandardRank[]);
  }
  return windows;
}

function makePattern(
  cards: NormalizedCard[],
  assignments: RankAssignment[],
  type: PatternType,
  fields: Pick<HandPattern, 'mainRank' | 'sequenceHigh'> = {},
): HandPattern {
  return {
    rulesetId: RULESET_ID,
    type,
    cardIds: cards.map((card) => card.id),
    cardCount: cards.length,
    ...fields,
    wildAssignments: assignments.map((assignment) => ({ ...assignment })),
  };
}

function classifyWithAssignments(
  cards: NormalizedCard[],
  level: string,
  assignments: RankAssignment[],
  explicitDeclarations: boolean,
): HandPattern[] {
  const assignmentById = new Map(assignments.map((assignment) => [assignment.cardId, assignment]));
  const effective = cards.map((card) => {
    const assignment = card.isWild ? assignmentById.get(card.id) : undefined;
    return { ...card, rank: assignment?.asRank ?? card.rank, suit: assignment?.asSuit ?? card.suit };
  });
  const n = cards.length;
  const patterns: HandPattern[] = [];
  const jokers = effective.filter((card) => isJokerRank(card.rank));
  const nonJokers = effective.filter((card) => !isJokerRank(card.rank));
  const rankCounts = countRanks(effective);

  if (
    n === 4 &&
    jokers.length === 4 &&
    rankCounts.get('JK') === 2 &&
    rankCounts.get('jk') === 2
  ) {
    patterns.push(makePattern(cards, assignments, 'fourJokers'));
  }

  if (n === 1) {
    const card = effective[0];
    const original = cards[0];
    if (!original.isWild || card.rank === level) {
      patterns.push(makePattern(cards, assignments, 'single', { mainRank: card.rank }));
    }
  }

  if (n === 2) {
    const sameColorJokers = jokers.length === 2 && jokers[0].rank === jokers[1].rank;
    const sameNormalRank = jokers.length === 0 && rankCounts.size === 1;
    if (sameColorJokers || sameNormalRank) {
      patterns.push(makePattern(cards, assignments, 'pair', { mainRank: effective[0].rank }));
    }
  }

  if (n === 3 && jokers.length === 0 && rankCounts.size === 1) {
    patterns.push(makePattern(cards, assignments, 'triple', { mainRank: effective[0].rank }));
  }

  if (n === 5 && jokers.length === 0) {
    const triple = [...rankCounts.entries()].find(([, count]) => count === 3)?.[0];
    const pair = [...rankCounts.entries()].find(([, count]) => count === 2)?.[0];
    if (rankCounts.size === 2 && triple && pair) {
      patterns.push(makePattern(cards, assignments, 'tripleWithPair', { mainRank: triple }));
    }
  }

  if (n === 5 && jokers.length === 0) {
    for (const window of sequenceWindows(5)) {
      if (hasExactRanks(effective, window, 1)) {
        patterns.push(makePattern(cards, assignments, 'straight', { sequenceHigh: window.at(-1) }));
        const possibleSuits = explicitDeclarations ? [undefined] : SUITS;
        for (const forcedSuit of possibleSuits) {
          const suitedAssignments = forcedSuit === undefined
            ? assignments
            : assignments.map((assignment) => {
                const physical = cards.find((card) => card.id === assignment.cardId);
                return {
                  ...assignment,
                  asSuit: forcedSuit,
                  natural: assignment.asRank === physical?.rank && forcedSuit === physical?.suit,
                };
              });
          const suitById = new Map(suitedAssignments.map((assignment) => [assignment.cardId, assignment.asSuit]));
          const commonSuit = effective.map((card) => card.isWild ? suitById.get(card.id) : card.suit);
          if (commonSuit[0] !== null && commonSuit[0] !== undefined && commonSuit.every((suit) => suit === commonSuit[0])) {
            patterns.push(makePattern(cards, suitedAssignments, 'straightFlush', { sequenceHigh: window.at(-1) }));
          }
        }
      }
    }
  }

  if (n === 6 && jokers.length === 0) {
    for (const window of sequenceWindows(3)) {
      if (hasExactRanks(effective, window, 2)) {
        patterns.push(makePattern(cards, assignments, 'consecutivePairs', { sequenceHigh: window.at(-1) }));
      }
    }
    for (const window of sequenceWindows(2)) {
      if (hasExactRanks(effective, window, 3)) {
        patterns.push(makePattern(cards, assignments, 'plate', { sequenceHigh: window.at(-1) }));
      }
    }
  }

  if (n >= RULESET_CONFIG.minBombSize && n <= RULESET_CONFIG.maxBombSize && jokers.length === 0 && rankCounts.size === 1) {
    patterns.push(makePattern(cards, assignments, 'bomb', { mainRank: nonJokers[0].rank }));
  }

  return patterns;
}

const TYPE_PREFERENCE: Record<PatternType, number> = {
  fourJokers: 10,
  bomb: 9,
  straightFlush: 8,
  consecutivePairs: 7,
  plate: 6,
  straight: 5,
  tripleWithPair: 4,
  triple: 3,
  pair: 2,
  single: 1,
};

function patternKey(pattern: HandPattern): string {
  const substitutions = pattern.wildAssignments
    .map((assignment) => `${assignment.cardId}:${assignment.asRank}:${assignment.asSuit}`)
    .join('|');
  return `${pattern.type}:${pattern.cardCount}:${pattern.mainRank ?? ''}:${pattern.sequenceHigh ?? ''}:${substitutions}`;
}

/** Classify a play. Without declarations, returns legal alternatives for each possible rank substitution. */
export function classifyHand(
  cards: Card[],
  level: string,
  declaredWilds?: WildAssignment[],
): ClassificationResult {
  if (cards.length === 0) return { valid: false, patterns: [], reason: '空手不能出牌' };
  const normalized = normalizeCards(cards, level);
  if (normalized.reason) return { valid: false, patterns: [], reason: normalized.reason };
  const wildCards = normalized.cards.filter((card) => card.isWild);
  const assignments = makeAssignments(wildCards, declaredWilds);
  if (!Array.isArray(assignments)) return { valid: false, patterns: [], reason: assignments.reason };
  const explicit = declaredWilds !== undefined;
  const found = new Map<string, HandPattern>();
  for (const assignment of assignments) {
    for (const pattern of classifyWithAssignments(normalized.cards, level, assignment, explicit)) {
      found.set(patternKey(pattern), pattern);
    }
  }
  const patterns = [...found.values()].sort((a, b) => {
    const typeDifference = TYPE_PREFERENCE[b.type] - TYPE_PREFERENCE[a.type];
    if (typeDifference !== 0) return typeDifference;
    const naturalA = a.wildAssignments.filter((item) => item.natural).length;
    const naturalB = b.wildAssignments.filter((item) => item.natural).length;
    return naturalB - naturalA;
  });
  return patterns.length > 0
    ? { valid: true, patterns }
    : { valid: false, patterns: [], reason: '这些牌不能按冻结规则组成受支持的牌型' };
}

function naturalRankPower(rank: StandardRank): number {
  return RANK_INDEX.get(rank) ?? -1;
}

export function rankPower(rank: CardRank, level: string): number {
  if (rank === 'JK') return 15;
  if (rank === 'jk') return 14;
  if (rank === level) return 13;
  return isStandardRank(rank) ? naturalRankPower(rank) : -1;
}

function bombTier(pattern: HandPattern): number {
  if (pattern.type === 'fourJokers') return 5;
  if (pattern.type === 'straightFlush') return 3;
  if (pattern.type === 'bomb') {
    if (pattern.cardCount >= 6) return 4;
    return pattern.cardCount === 5 ? 2 : 1;
  }
  return 0;
}

function compareNaturalSequenceHigh(a: StandardRank | undefined, b: StandardRank | undefined): number | null {
  if (!a || !b) return null;
  return naturalRankPower(a) - naturalRankPower(b);
}

/** Compare two plays. `null` means distinct ordinary pattern types cannot answer one another. */
export function comparePatterns(a: HandPattern, b: HandPattern, level: string): -1 | 0 | 1 | null {
  if (a.rulesetId !== RULESET_ID || b.rulesetId !== RULESET_ID) return null;
  const tierA = bombTier(a);
  const tierB = bombTier(b);
  if (tierA !== tierB) return tierA > tierB ? 1 : -1;

  if (tierA > 0) {
    if (tierA === 5) return 0;
    if (tierA === 4 && a.cardCount !== b.cardCount) return a.cardCount > b.cardCount ? 1 : -1;
    const highA = a.type === 'straightFlush' ? a.sequenceHigh : a.mainRank;
    const highB = b.type === 'straightFlush' ? b.sequenceHigh : b.mainRank;
    if (!highA || !highB) return null;
    const delta = tierA === 3
      ? naturalRankPower(highA as StandardRank) - naturalRankPower(highB as StandardRank)
      : rankPower(highA, level) - rankPower(highB, level);
    return delta === 0 ? 0 : delta > 0 ? 1 : -1;
  }

  if (a.type !== b.type || a.cardCount !== b.cardCount) return null;
  if (a.sequenceHigh || b.sequenceHigh) {
    const delta = compareNaturalSequenceHigh(a.sequenceHigh, b.sequenceHigh);
    if (delta === null) return null;
    return delta === 0 ? 0 : delta > 0 ? 1 : -1;
  }
  if (!a.mainRank || !b.mainRank) return null;
  const delta = rankPower(a.mainRank, level) - rankPower(b.mainRank, level);
  return delta === 0 ? 0 : delta > 0 ? 1 : -1;
}

export function canBeat(candidate: HandPattern, previous: HandPattern, level: string): boolean {
  return comparePatterns(candidate, previous, level) === 1;
}

export function getPreferredPattern(patterns: HandPattern[]): HandPattern | undefined {
  return [...patterns].sort((a, b) => {
    const typeDifference = TYPE_PREFERENCE[b.type] - TYPE_PREFERENCE[a.type];
    if (typeDifference !== 0) return typeDifference;
    return b.wildAssignments.filter((item) => item.natural).length - a.wildAssignments.filter((item) => item.natural).length;
  })[0];
}

export function patternLabel(pattern: HandPattern): string {
  if (pattern.type === 'bomb') return `${pattern.cardCount}张炸弹`;
  if (pattern.type === 'fourJokers') return '四大天王';
  const labels: Record<Exclude<PatternType, 'bomb' | 'fourJokers'>, string> = {
    single: '单张',
    pair: '对子',
    triple: '三张',
    tripleWithPair: '三带二',
    straight: '顺子',
    consecutivePairs: '三连对',
    plate: '钢板',
    straightFlush: '同花顺',
  };
  return labels[pattern.type];
}
