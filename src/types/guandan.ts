export type Suit = 'hearts' | 'spades' | 'diamonds' | 'clubs';

export interface Card {
  id?: string; // Stable physical-card identity when generated from both decks
  rank: string; // '3'-'10', 'J', 'Q', 'K', 'A', '2', 'jk', 'JK'
  suit: Suit | null; // null for jokers
  isWild?: boolean; // 逢人配
}

export type GameLevel = '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K' | 'A';
export type CardRank = GameLevel | 'jk' | 'JK';

export type PatternType = 'single' | 'pair' | 'triple' | 'tripleWithPair' | 'straight' | 'consecutivePairs' | 'plate' | 'bomb' | 'straightFlush' | 'fourJokers';

export interface WildAssignment {
  cardId: string;
  asRank: GameLevel;
  asSuit: Suit;
  natural: boolean;
}

export interface Hand {
  type: PatternType;
  cardIds: string[];
  wildAssignments: WildAssignment[];
}

export interface ArrangeProblem {
  id: string;
  rulesetId: string;
  level: GameLevel;
  cards: Card[];
  targetHands: number;
  referenceGroups: Hand[];
  explanation: string;
  difficulty: 'easy' | 'medium' | 'hard';
}

export interface MemoryProblem {
  id: string;
  rulesetId: string;
  countScenario: {
    level: GameLevel;
    targetRank: GameLevel | 'jk' | 'JK';
    playedCount: number;
    selfCount: number;
  };
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  difficulty: 'easy' | 'medium' | 'hard';
}

export interface DecisionProblem {
  id: string;
  scenario: string;
  yourHand: Card[];
  teammateCards: number;
  enemyCards: [number, number];
  options: string[];
  correctIndex: number;
  explanation: string;
  difficulty: 'easy' | 'medium' | 'hard';
}

export type ProblemType = 'arrange' | 'memory' | 'decision';

export interface AttemptRecord {
  id: string;
  type: ProblemType;
  problemId: string;
  correct: boolean;
  timestamp: number;
  timeSpent: number; // seconds
}

export interface UserStats {
  totalAttempts: number;
  correctAttempts: number;
  streakDays: number;
  lastActiveDate: string;
  arrangeStats: { total: number; correct: number };
  memoryStats: { total: number; correct: number };
  decisionStats: { total: number; correct: number };
  history: AttemptRecord[];
}

// ===== Level System =====
export interface ProblemProgress {
  problemId: string;
  type: ProblemType;
  status: 'locked' | 'available' | 'passed' | 'mastered';
  attempts: number;
  correctStreak: number;
  lastCorrectAt: number;
  lastAttemptAt: number;
}

export interface LevelConfig {
  id: string;
  type: ProblemType;
  stage: number; // 1, 2, 3...
  title: string;
  description: string;
  problemIds: string[];
  unlockCondition: 'none' | { type: ProblemType; stage: number };
}

export interface UserProgress {
  levels: Record<string, { // key: `${type}-stage-${n}`
    status: 'locked' | 'available' | 'passed' | 'mastered';
    passedCount: number;
    masteredCount: number;
  }>;
  problemMap: Record<string, ProblemProgress>;
}

export const LEVEL_ORDER: GameLevel[] = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

export const SUIT_SYMBOLS: Record<Suit, string> = {
  hearts: '\u2665',
  spades: '\u2660',
  diamonds: '\u2666',
  clubs: '\u2663',
};

export const SUIT_COLORS: Record<Suit, string> = {
  hearts: '#c41e3a',
  spades: '#1a1a1a',
  diamonds: '#c41e3a',
  clubs: '#1a1a1a',
};
