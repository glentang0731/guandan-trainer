import type { ArrangeProblem, CardRank, GameLevel, Hand, PatternType, Suit } from '@/types/guandan';
import { createDeck, isWildCard, RULESET_ID, SUITS } from '@/domain/guandanRules';

interface GroupSpec {
  type: PatternType;
  ranks: CardRank[];
  suit?: Suit;
  wildcardAt?: number;
}

interface ChallengeSpec {
  id: string;
  level: GameLevel;
  groups: GroupSpec[];
  difficulty: ArrangeProblem['difficulty'];
}

const group = (type: PatternType, ranks: CardRank[], suit?: Suit): GroupSpec => ({ type, ranks, suit });
const wildGroup = (type: PatternType, ranks: CardRank[], wildcardAt: number, suit?: Suit): GroupSpec => ({ type, ranks, wildcardAt, suit });

const challenges: ChallengeSpec[] = [
  {
    id: 'a1-v2', level: '3', difficulty: 'easy', groups: [
      group('straight', ['3', '4', '5', '6', '7']),
      group('straight', ['9', '10', 'J', 'Q', 'K']),
      group('consecutivePairs', ['4', '4', '5', '5', '6', '6']),
      group('plate', ['8', '8', '8', '9', '9', '9']),
      group('bomb', ['2', '2', '2', '2']),
      group('single', ['JK']),
    ],
  },
  {
    id: 'a2-v2', level: '4', difficulty: 'easy', groups: [
      group('tripleWithPair', ['3', '3', '3', '7', '7']),
      group('straightFlush', ['8', '9', '10', 'J', 'Q'], 'clubs'),
      group('consecutivePairs', ['4', '4', '5', '5', '6', '6']),
      group('plate', ['9', '9', '9', '10', '10', '10']),
      group('bomb', ['A', 'A', 'A', 'A']),
      group('single', ['jk']),
    ],
  },
  {
    id: 'a3-v2', level: '5', difficulty: 'medium', groups: [
      wildGroup('straight', ['5', '6', '7', '8', '9'], 3),
      group('straight', ['10', 'J', 'Q', 'K', 'A']),
      group('consecutivePairs', ['3', '3', '4', '4', '5', '5']),
      group('plate', ['7', '7', '7', '8', '8', '8']),
      group('bomb', ['2', '2', '2', '2']),
      group('single', ['jk']),
    ],
  },
  {
    id: 'a4-v2', level: '6', difficulty: 'medium', groups: [
      group('straightFlush', ['A', '2', '3', '4', '5'], 'clubs'),
      group('consecutivePairs', ['7', '7', '8', '8', '9', '9']),
      group('plate', ['10', '10', '10', 'J', 'J', 'J']),
      group('tripleWithPair', ['3', '3', '3', 'Q', 'Q']),
      group('bomb', ['K', 'K', 'K', 'K']),
      group('single', ['JK']),
    ],
  },
  {
    id: 'a5-v2', level: '7', difficulty: 'medium', groups: [
      wildGroup('bomb', ['K', 'K', 'K', 'K'], 3),
      group('straight', ['3', '4', '5', '6', '7']),
      group('consecutivePairs', ['8', '8', '9', '9', '10', '10']),
      group('plate', ['J', 'J', 'J', 'Q', 'Q', 'Q']),
      group('tripleWithPair', ['A', 'A', 'A', '2', '2']),
      group('single', ['jk']),
    ],
  },
  {
    id: 'a6-v2', level: '8', difficulty: 'medium', groups: [
      group('straightFlush', ['5', '6', '7', '8', '9'], 'clubs'),
      group('tripleWithPair', ['3', '3', '3', '10', '10']),
      group('consecutivePairs', ['4', '4', '5', '5', '6', '6']),
      group('plate', ['Q', 'Q', 'Q', 'K', 'K', 'K']),
      group('bomb', ['2', '2', '2', '2']),
      group('single', ['JK']),
    ],
  },
  {
    id: 'a7-v2', level: '9', difficulty: 'hard', groups: [
      wildGroup('straightFlush', ['5', '6', '7', '8', '9'], 3, 'hearts'),
      group('tripleWithPair', ['2', '2', '2', '10', '10']),
      group('consecutivePairs', ['Q', 'Q', 'K', 'K', 'A', 'A']),
      group('plate', ['3', '3', '3', '4', '4', '4']),
      group('bomb', ['J', 'J', 'J', 'J']),
      group('single', ['jk']),
    ],
  },
  {
    id: 'a8-v2', level: '10', difficulty: 'hard', groups: [
      group('straight', ['10', 'J', 'Q', 'K', 'A']),
      group('straight', ['3', '4', '5', '6', '7']),
      group('consecutivePairs', ['8', '8', '9', '9', '10', '10']),
      group('plate', ['Q', 'Q', 'Q', 'K', 'K', 'K']),
      group('bomb', ['2', '2', '2', '2']),
      group('single', ['JK']),
    ],
  },
  {
    id: 'a9-v2', level: 'J', difficulty: 'hard', groups: [
      group('tripleWithPair', ['3', '3', '3', '9', '9']),
      group('straightFlush', ['8', '9', '10', 'J', 'Q'], 'clubs'),
      group('consecutivePairs', ['4', '4', '5', '5', '6', '6']),
      group('plate', ['7', '7', '7', '8', '8', '8']),
      group('bomb', ['A', 'A', 'A', 'A']),
      group('single', ['jk']),
    ],
  },
  {
    id: 'a10-v2', level: 'Q', difficulty: 'hard', groups: [
      wildGroup('bomb', ['A', 'A', 'A', 'A'], 3),
      group('straight', ['3', '4', '5', '6', '7']),
      group('consecutivePairs', ['8', '8', '9', '9', '10', '10']),
      group('plate', ['J', 'J', 'J', 'Q', 'Q', 'Q']),
      group('tripleWithPair', ['2', '2', '2', 'K', 'K']),
      group('single', ['JK']),
    ],
  },
  {
    id: 'a11-v2', level: 'K', difficulty: 'hard', groups: [
      group('straight', ['3', '4', '5', '6', '7']),
      group('tripleWithPair', ['8', '8', '8', '10', '10']),
      group('consecutivePairs', ['9', '9', '10', '10', 'J', 'J']),
      group('plate', ['Q', 'Q', 'Q', 'K', 'K', 'K']),
      group('bomb', ['2', '2', '2', '2']),
      group('single', ['jk']),
    ],
  },
  {
    id: 'a12-v2', level: 'A', difficulty: 'hard', groups: [
      group('straight', ['A', '2', '3', '4', '5']),
      group('straight', ['10', 'J', 'Q', 'K', 'A']),
      group('consecutivePairs', ['6', '6', '7', '7', '8', '8']),
      group('plate', ['9', '9', '9', '10', '10', '10']),
      group('fourJokers', ['JK', 'JK', 'jk', 'jk']),
      group('single', ['Q']),
    ],
  },
];

function buildChallenge(spec: ChallengeSpec): ArrangeProblem {
  const unused = createDeck(spec.level);
  const cards: ArrangeProblem['cards'] = [];
  const referenceGroups: Hand[] = [];

  for (const [groupIndex, groupSpec] of spec.groups.entries()) {
    const groupCards: ArrangeProblem['cards'] = [];
    const wildAssignments: Hand['wildAssignments'] = [];

    groupSpec.ranks.forEach((targetRank, index) => {
      const substitute = groupSpec.wildcardAt === index;
      const physicalRank = substitute ? spec.level : targetRank;
      const preferredSuit = SUITS[(groupIndex + index) % SUITS.length];
      const candidates = unused.flatMap((candidate, candidateIndex) => {
        if (candidate.rank !== physicalRank) return [];
        if (substitute && !isWildCard(candidate, spec.level)) return [];
        if (!substitute && groupSpec.suit && candidate.suit !== groupSpec.suit) return [];
        return [{ candidate, candidateIndex }];
      });
      const sortedCandidates = candidates.sort((a, b) => {
        if (!groupSpec.suit && !substitute && physicalRank === spec.level) {
          const wildPenaltyA = isWildCard(a.candidate, spec.level) ? 1 : 0;
          const wildPenaltyB = isWildCard(b.candidate, spec.level) ? 1 : 0;
          if (wildPenaltyA !== wildPenaltyB) return wildPenaltyA - wildPenaltyB;
        }
        if (!groupSpec.suit) {
          const suitDistance = (suit: Suit | null) => suit === null ? SUITS.length : (SUITS.indexOf(suit) - SUITS.indexOf(preferredSuit) + SUITS.length) % SUITS.length;
          const suitDifference = suitDistance(a.candidate.suit) - suitDistance(b.candidate.suit);
          if (suitDifference !== 0) return suitDifference;
        }
        return (a.candidate.id).localeCompare(b.candidate.id);
      });
      const cardIndex = sortedCandidates[0]?.candidateIndex ?? -1;
      if (cardIndex < 0) throw new Error(`Cannot allocate physical card for ${spec.id} ${groupSpec.type} ${targetRank}`);
      const [card] = unused.splice(cardIndex, 1);
      groupCards.push(card);
      cards.push(card);

      if (isWildCard(card, spec.level)) {
        const asRank = substitute ? (targetRank as GameLevel) : (card.rank as GameLevel);
        const asSuit = substitute ? (groupSpec.suit ?? 'hearts') : (card.suit ?? 'hearts');
        wildAssignments.push({
          cardId: card.id as string,
          asRank,
          asSuit,
          natural: asRank === card.rank && asSuit === card.suit,
        });
      }
    });

    referenceGroups.push({
      type: groupSpec.type,
      cardIds: groupCards.map((card) => card.id as string),
      wildAssignments,
    });
  }

  const rankOrder: CardRank[] = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', 'jk', 'JK'];
  const suitOrder: Array<Suit | null> = ['hearts', 'spades', 'diamonds', 'clubs', null];
  cards.sort((a, b) => {
    const rankDiff = rankOrder.indexOf(a.rank as CardRank) - rankOrder.indexOf(b.rank as CardRank);
    return rankDiff || suitOrder.indexOf(a.suit) - suitOrder.indexOf(b.suit) || (a.id ?? '').localeCompare(b.id ?? '');
  });

  if (cards.length !== 27) throw new Error(`${spec.id} must contain exactly 27 cards; found ${cards.length}`);
  const targetHands = referenceGroups.length;
  return {
    id: spec.id,
    rulesetId: RULESET_ID,
    level: spec.level,
    cards,
    targetHands,
    referenceGroups,
    difficulty: spec.difficulty,
    explanation: `本题有一组由 ${RULESET_ID} 判型器逐手复核的参考分法，共 ${targetHands} 手。你需要把全部27张分成不多于 ${targetHands} 手的合法出牌才能通过；这是参考手数上限，不代表已证明的全局最少手数。`,
  };
}

export const arrangeProblems: ArrangeProblem[] = challenges.map(buildChallenge);
