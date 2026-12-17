import type { QuizKind, QuizTier } from '@/domain/quizTypes';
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
  /** 最近 20 次的单题用时（毫秒，与 recent 对齐）；旧存档没有此字段。 */
  recentMs?: number[];
}

export interface QuizRef {
  kind: QuizKind;
  seed: number;
  /** 旧数据没有此字段，按入门（1）处理。 */
  tier?: QuizTier;
}

/** 复习队列里的一道错题：到 due 那天（本地日期 YYYY-MM-DD）才再出；旧数据没有 due，当作已到期。 */
export interface ReviewRef extends QuizRef {
  due?: string;
  /** 1 = 隔 1 天那次，2 = 隔 3 天那次；旧数据没有，按 1 处理。 */
  step?: 1 | 2;
}

/** 某一天某项能力的答题情况。 */
export interface DayAbility {
  answered: number;
  correct: number;
  totalMs: number;
}

export type DayStats = Partial<Record<AbilityKey, DayAbility>>;

export type SessionItem =
  /** fromRevision：补课，只上这一版之后新加的页。 */
  | { type: 'lesson'; lessonId: LessonId; fromRevision?: number }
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
  /** 每节学过的课学到第几版；没有记的按第 1 版。 */
  lessonRevisions: Partial<Record<LessonId, number>>;
  abilities: Partial<Record<AbilityKey, AbilityStats>>;
  reviewQueue: ReviewRef[];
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
  /** 教练牌桌上轮到你时提醒用得上的口诀；false 为关掉。 */
  sayingTips: boolean;
  /** 牌桌上“对家的牌不压”哪天在哪几个回合（“牌局种子:步号”）提醒过，只记最近一天。 */
  partnerTips: { date: string; turns: string[] };
  /** 按本地日期记的每天答题情况（只留最近 60 天），进度页画趋势用。 */
  daily: Record<string, DayStats>;
  /** 牌桌内自定义理牌分组（按入口 key 存，随牌局 seed 对账，只存实体牌 card.id）。 */
  handGroups: Record<string, HandGroupRecord>;
  /** 上次导出或复制备份的时间戳（毫秒）；旧存档没有此字段。 */
  lastBackupAt?: number;
}

export interface HandGroupRecord {
  seed: number;
  groups: string[][];
}

export interface SavedTable {
  seed: number;
  state: GameState;
}
