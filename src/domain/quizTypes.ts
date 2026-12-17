import type { Card } from '@/types/guandan';
import type { HandPattern, StandardRank } from './guandanRules';
import type { Play } from './moveGenerator';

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
