import type { QuizKind, QuizTier } from '@/domain/quiz';
import type { LessonId } from '@/data/lessons';
import type { MatchSave } from '@/domain/matchTable';
import type { GameState } from './simulation';

export type AbilityKey = QuizKind | 'arrange' | 'memory';

export interface AbilityStats {
  attempts: number;
  correct: number;
  totalMs: number;
  /** 最近 20 次，1 为答对。 */
  recent: number[];
}

export interface QuizRef {
  kind: QuizKind;
  seed: number;
  /** 旧数据没有此字段，按入门（1）处理。 */
  tier?: QuizTier;
}

export type SessionItem =
  | { type: 'lesson'; lessonId: LessonId }
  | { type: 'quiz'; kind: QuizKind; seed: number; tier?: QuizTier; review?: boolean }
  | { type: 'arrange'; problemId: string }
  | { type: 'randomArrange'; seed: number; tier: QuizTier }
  | { type: 'memory'; problemId: string }
  | { type: 'replay'; seed: number; tier: QuizTier }
  | { type: 'table'; seed: number };

export type SegmentKey = 'lesson' | 'warmup' | 'special' | 'practice';

export interface PlannedItem {
  segment: SegmentKey;
  item: SessionItem;
}

export interface ItemResult {
  /** 课程没有对错，记为 null。 */
  correct: boolean | null;
  ms: number;
}

export interface SessionState {
  id: string;
  date: string;
  short: boolean;
  items: PlannedItem[];
  index: number;
  results: ItemResult[];
  startedAt: number;
  finishedAt?: number;
}

export interface TrainingData {
  lessonsDone: LessonId[];
  abilities: Partial<Record<AbilityKey, AbilityStats>>;
  reviewQueue: QuizRef[];
  recentSignatures: string[];
  sessionCount: number;
  session: SessionState | null;
  /** 没打完的教练牌局，按入口存（单独练用 'free'，每日训练用课的 ID）。 */
  tables: Record<string, SavedTable>;
  tableStats: { games: number; wins: number };
  /** 正在打的一整局（从 2 打到过 A）；没有为 null。 */
  match: MatchSave | null;
  /** 教练牌桌上每打十来手问一道记牌题；false 为关掉。 */
  tableQuiz: boolean;
}

export interface SavedTable {
  seed: number;
  state: GameState;
}
