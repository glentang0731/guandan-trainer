import { generateQuiz, QUIZ_KIND_NAMES, quizSignature } from '@/domain/quiz';
import type { QuizKind, QuizTier } from '@/domain/quiz';
import { createRng, shuffle } from '@/domain/random';
import { TEAMPLAY_CATEGORY_LESSON, TEAMPLAY_CATEGORY_SINCE } from '@/domain/teamplay';
import type { TeamplayCategory } from '@/domain/teamplay';
import { TEAMPLAY_BAND_SINCE, teamplayBandOf, teamplayCategoryOf } from '@/domain/teamplayQuiz';
import { getLesson, LESSON_ORDER, lessonRevision } from '@/data/lessons';
import type { LessonId } from '@/data/lessons';
import { applyActiveToday, applyQuizAnswer, getLocalDateKey, LEVEL_CONFIGS, loadProgress, loadStats, loadTraining, saveTraining, updateStoredData } from '@/lib/storage';
import { TABLE_STATUS } from '@/data/questionBankStatus';
import type { ProblemType, UserProgress } from '@/types/guandan';
import type {
  AbilityKey,
  AbilityStats,
  DayStats,
  ItemResult,
  PlannedItem,
  QuizRef,
  ReviewRef,
  SegmentKey,
  SessionItem,
  SessionState,
  TrainingData,
} from '@/types/training';

/** 某类题第一次出现前必须先学完的短课。 */
export const KIND_PREREQUISITES: Record<QuizKind, LessonId[]> = {
  identify: ['basic', 'sequence', 'bombs'],
  compare: ['power', 'basic', 'sequence', 'bombs', 'follow'],
  beat: ['power', 'basic', 'sequence', 'bombs', 'follow'],
  find: ['power', 'basic', 'sequence', 'bombs', 'follow'],
  wild: ['wild'],
  tribute: ['tribute'],
  upgrade: ['upgrade'],
  saying: ['sayCount', 'sayLead', 'sayTeam'],
  teamplay: ['teamGive', 'teamBlock'],
};

export const ABILITY_NAMES: Record<AbilityKey, string> = { ...QUIZ_KIND_NAMES, arrange: '理牌', memory: '记牌' };

export const SEGMENT_NAMES: Record<SegmentKey, string> = {
  lesson: '短课',
  warmup: '热身',
  special: '专项',
  practice: '实战练习',
};

const WARMUP_KINDS: QuizKind[] = ['identify', 'compare', 'beat', 'wild', 'tribute', 'upgrade', 'saying', 'teamplay'];
/** 这几类基础题毕业后不再进每日训练（Glen 2026-12-13 定：不抽查）。 */
export const GRADUATING_KINDS: QuizKind[] = ['identify', 'compare', 'beat', 'wild'];
const GRADUATE_ANSWERED = 20;
const GRADUATE_ACCURACY = 0.9;
/** 热身里每类题最多出几道（薄弱的题型算两份）；没毕业的题不够就少出，不凑数。 */
const WARMUP_PER_KIND = 2;
/** 每日训练的看回放记牌题从进阶起步：入门只问出过几张大王、级牌，太像数数。 */
const MIN_REPLAY_TIER: QuizTier = 2;
/** practice 是“找出能压的牌”的题数；tables 是实战段打几副教练牌（牌桌开放后才排）。 */
export const SESSION_SIZES = {
  full: { warmup: 16, practice: 2, tables: 1 },
  short: { warmup: 10, practice: 0, tables: 0 },
} as const;
/** 牌桌没开放时，实战段改做这么多道“找出能压的牌”。 */
const FIND_WITHOUT_TABLE = 6;
const FIRST_SESSION_LESSONS = 5;
const FIRST_SHORT_SESSION_LESSONS = 4;
const LATER_SESSION_LESSONS = 1;
const REVIEW_LIMIT = 5;
const REVIEW_QUEUE_LIMIT = 30;
/** 错题答错后隔几天再出；隔 1 天那次答对改隔 3 天，那次也答对就不再出，中间答错从隔 1 天重来。 */
export const REVIEW_GAPS = { 1: 1, 2: 3 } as const;
const DAILY_DAYS_KEPT = 60;
const RECENT_LIMIT = 600;
const MAX_COUNTED_MS = 120_000;
/** 一副教练牌正常要打好几分钟，计时上限单独放宽。 */
const MAX_COUNTED_TABLE_MS = 30 * 60_000;

/** 计入练习时长的毫秒数：防止负耗时或离开没关页面时把时间算得过长。 */
export function countedMs(item: SessionItem | undefined, ms: number): number {
  const safe = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  return Math.min(safe, item?.type === 'table' ? MAX_COUNTED_TABLE_MS : MAX_COUNTED_MS);
}
/** 理牌日的理牌手数（10 分钟短节只理 1 手）：入门固定题没通过完时先出 1 道固定题，其余是随机牌。 */
const ARRANGE_PER_SESSION = 2;
/** 记牌日看回放再答的记牌题数（10 分钟短节只 1 题）。入门固定题只给数字做减法，不进每日训练。 */
const REPLAYS_PER_SESSION = 2;

/** 某一项属于哪个能力（随机理牌和入门理牌都算“理牌”）。 */
export function abilityOf(item: SessionItem): AbilityKey | null {
  if (item.type === 'lesson' || item.type === 'table') return null;
  if (item.type === 'quiz') return item.kind;
  if (item.type === 'randomArrange') return 'arrange';
  if (item.type === 'replay') return 'memory';
  return item.type;
}

/** 配合判断按类别解锁：学了哪节短课，就出那节对应的类别；学了一节就算解锁这个题型。 */
export function unlockedKinds(lessonsDone: readonly LessonId[]): QuizKind[] {
  return (Object.keys(KIND_PREREQUISITES) as QuizKind[]).filter((kind) => (kind === 'teamplay'
    ? KIND_PREREQUISITES[kind].some((lesson) => lessonsDone.includes(lesson))
    : KIND_PREREQUISITES[kind].every((lesson) => lessonsDone.includes(lesson))));
}

/** 这道题的内容是不是已经学过（配合判断按具体类别与分段对应短课版本核对）。 */
export function quizLessonsDone(kind: QuizKind, seed: number, tier: QuizTier, learnedAt: LearnedAt): boolean {
  if (kind !== 'teamplay') return true;
  const category = teamplayCategoryOf(seed, tier);
  const band = teamplayBandOf(seed, tier, category);
  const required = Math.max(TEAMPLAY_CATEGORY_SINCE[category], TEAMPLAY_BAND_SINCE[band]);
  return (learnedAt[TEAMPLAY_CATEGORY_LESSON[category]] ?? 0) >= required;
}

/** 学过的课各学到第几版（没学过的不在里面）。 */
export type LearnedAt = Partial<Record<LessonId, number>>;

export function learnedAt(data: Pick<TrainingData, 'lessonsDone' | 'lessonRevisions'>): LearnedAt {
  return Object.fromEntries(data.lessonsDone.map((id) => [id, data.lessonRevisions?.[id] ?? 1]));
}

export function abilityAccuracy(stats: AbilityStats | undefined): number | null {
  if (!stats || stats.recent.length === 0) return null;
  return stats.recent.reduce((sum, value) => sum + value, 0) / stats.recent.length;
}

export function isWeak(stats: AbilityStats | undefined): boolean {
  const accuracy = abilityAccuracy(stats);
  return accuracy !== null && (stats?.recent.length ?? 0) >= 5 && accuracy < 0.7;
}

/** 最近 20 题平均用时（毫秒）；旧存档尚无 recentMs 时降级为历史平均。 */
export function recentAverageMs(stats: AbilityStats | undefined): number | null {
  if (!stats || stats.attempts === 0) return null;
  if (stats.recentMs && stats.recentMs.length > 0) {
    return stats.recentMs.reduce((sum, value) => sum + value, 0) / stats.recentMs.length;
  }
  return stats.totalMs / stats.attempts;
}

/** 为配合判断的指定类别挑选一个本身就对应该类别的种子，保证进复习队列后重现同一道题。 */
export function pickTeamplaySeedForCategory(tier: QuizTier, category: TeamplayCategory, startSeed?: number): number {
  let seed = (startSeed ?? Math.floor(Math.random() * 2 ** 32)) >>> 0;
  for (let i = 0; i < 200; i += 1) {
    if (teamplayCategoryOf(seed, tier) === category) return seed;
    seed = (seed + 0x9e3779b1) >>> 0;
  }
  return seed;
}

export const BACKUP_REMINDER_MIN_ATTEMPTS = 30;
export const BACKUP_REMINDER_MIN_SESSIONS = 2;
export const BACKUP_REMINDER_DAYS = 7;

export function shouldRemindBackup(params: {
  totalAttempts: number;
  sessionCount: number;
  lastBackupAt?: number;
  dismissedAt?: number;
  now?: number;
}): boolean {
  if (params.totalAttempts < BACKUP_REMINDER_MIN_ATTEMPTS && params.sessionCount < BACKUP_REMINDER_MIN_SESSIONS) {
    return false;
  }
  const now = params.now ?? Date.now();
  const gapMs = BACKUP_REMINDER_DAYS * 24 * 60 * 60 * 1000;
  if (params.dismissedAt && now - params.dismissedAt < gapMs) return false;
  if (params.lastBackupAt && now - params.lastBackupAt < gapMs) return false;
  return true;
}

/** 当前复习队列中总题数和今天到期的题数。 */
export function reviewQueueCounts(queue: readonly ReviewRef[], date: string): { total: number; dueToday: number } {
  const dueToday = queue.filter((ref) => isDue(ref, date)).length;
  return { total: queue.length, dueToday };
}

/** 按最近的正确率定难度：答得稳就升档，掉下来就降档。 */
export function tierFor(stats: AbilityStats | undefined): QuizTier {
  const accuracy = abilityAccuracy(stats) ?? 0;
  const answered = stats?.recent.length ?? 0;
  if (answered >= 15 && accuracy >= 0.9) return 3;
  if (answered >= 8 && accuracy >= 0.75) return 2;
  return 1;
}

/** 已到挑战档，并且最近 20 题答对九成以上。 */
export function isGraduated(kind: AbilityKey, stats: AbilityStats | undefined): boolean {
  if (!(GRADUATING_KINDS as AbilityKey[]).includes(kind) || (stats?.recent.length ?? 0) < GRADUATE_ANSWERED) return false;
  return tierFor(stats) === 3 && (abilityAccuracy(stats) ?? 0) >= GRADUATE_ACCURACY;
}

function isPassed(progress: UserProgress, id: string): boolean {
  return ['passed', 'mastered'].includes(progress.problemMap[id]?.status ?? '');
}

/** 入门固定题：先出没通过的，都通过了就出最久没练的。 */
function pickIntroProblems(type: ProblemType, progress: UserProgress, count: number): string[] {
  const ids = LEVEL_CONFIGS.filter((level) => level.type === type).flatMap((level) => level.problemIds);
  const passed = (id: string) => isPassed(progress, id);
  const lastAttempt = (id: string) => progress.problemMap[id]?.lastAttemptAt ?? 0;
  const ordered = [...ids.filter((id) => !passed(id)), ...ids.filter(passed).sort((a, b) => lastAttempt(a) - lastAttempt(b))];
  return ordered.slice(0, count);
}

export function levelKeyForProblem(problemId: string): string {
  return LEVEL_CONFIGS.find((level) => level.problemIds.includes(problemId))?.id ?? '';
}

export interface PlanOptions {
  date: string;
  short: boolean;
  seedBase: number;
  now: number;
  progress: UserProgress;
}

export function planSession(data: TrainingData, options: PlanOptions): TrainingData {
  const rng = createRng(options.seedBase);
  const sizes = options.short ? SESSION_SIZES.short : SESSION_SIZES.full;
  const lessonSlots = data.sessionCount === 0
    ? (options.short ? FIRST_SHORT_SESSION_LESSONS : FIRST_SESSION_LESSONS)
    : LATER_SESSION_LESSONS;
  const allUpdates = lessonUpdates(data);
  const allNew = LESSON_ORDER.filter((id) => !data.lessonsDone.includes(id));
  let updates: typeof allUpdates;
  let newLessons: LessonId[];
  if (data.sessionCount === 0) {
    newLessons = allNew.slice(0, lessonSlots);
    updates = allUpdates.slice(0, lessonSlots - newLessons.length);
  } else {
    updates = allUpdates.slice(0, lessonSlots);
    newLessons = allNew.slice(0, lessonSlots - updates.length);
  }
  const learned = { ...learnedAt(data), ...Object.fromEntries([...updates.map(({ lessonId }) => lessonId), ...newLessons].map((id) => [id, lessonRevision(id)])) };
  const kinds = unlockedKinds(Object.keys(learned) as LessonId[]);
  const items: PlannedItem[] = [
    ...updates.map(({ lessonId, fromRevision }): PlannedItem => ({ segment: 'lesson', item: { type: 'lesson', lessonId, fromRevision } })),
    ...newLessons.map((lessonId): PlannedItem => ({ segment: 'lesson', item: { type: 'lesson', lessonId } })),
  ];

  const used = new Set(data.recentSignatures);
  const newSignatures: string[] = [];
  let counter = 0;
  const freshQuiz = (kind: QuizKind): SessionItem => {
    const tier = tierFor(data.abilities[kind]);
    let seed = 0;
    for (let attempt = 0; attempt < 50; attempt += 1) {
      do seed = (options.seedBase + Math.imul(counter += 1, 0x9e3779b1)) >>> 0;
      while (!quizLessonsDone(kind, seed, tier, learned));
      const signature = quizSignature(generateQuiz(kind, seed, tier));
      if (!used.has(signature)) {
        used.add(signature);
        newSignatures.push(signature);
        break;
      }
    }
    return { type: 'quiz', kind, seed, tier };
  };

  const active = kinds.filter((kind) => !isGraduated(kind, data.abilities[kind]));
  const reviews = data.reviewQueue
    .filter((ref) => active.includes(ref.kind) && isDue(ref, options.date) && quizLessonsDone(ref.kind, ref.seed, ref.tier ?? 1, learned))
    .slice(0, REVIEW_LIMIT);
  for (const ref of reviews) items.push({ segment: 'warmup', item: { type: 'quiz', kind: ref.kind, seed: ref.seed, tier: ref.tier, review: true } });
  const warmupKinds = WARMUP_KINDS.filter((kind) => active.includes(kind));
  const weighted = warmupKinds.flatMap((kind) => (isWeak(data.abilities[kind]) ? [kind, kind] : [kind]));
  const warmupSize = Math.min(sizes.warmup, reviews.length + weighted.length * WARMUP_PER_KIND);
  let cycle: QuizKind[] = [];
  for (let i = reviews.length; i < warmupSize; i += 1) {
    if (cycle.length === 0) cycle = shuffle(rng, weighted);
    const kind = cycle.pop()!;
    items.push({ segment: 'warmup', item: freshQuiz(kind) });
  }

  if (data.sessionCount % 2 === 0) {
    const intro = pickIntroProblems('arrange', options.progress, 1).filter((id) => !isPassed(options.progress, id));
    for (const problemId of intro) items.push({ segment: 'special', item: { type: 'arrange', problemId } });
    const tier = tierFor(data.abilities.arrange);
    for (let i = intro.length; i < (options.short ? 1 : ARRANGE_PER_SESSION); i += 1) {
      items.push({ segment: 'special', item: { type: 'randomArrange', seed: (options.seedBase + Math.imul(i + 1, 0x632be5ab)) >>> 0, tier } });
    }
  } else {
    const tier = Math.max(MIN_REPLAY_TIER, tierFor(data.abilities.memory)) as QuizTier;
    for (let i = 0; i < (options.short ? 1 : REPLAYS_PER_SESSION); i += 1) {
      items.push({ segment: 'special', item: { type: 'replay', seed: (options.seedBase + Math.imul(i + 1, 0x4f1bbcdd)) >>> 0, tier } });
    }
  }

  if (kinds.includes('find')) {
    const practice = TABLE_STATUS.enabled ? sizes.practice : FIND_WITHOUT_TABLE;
    for (let i = 0; i < practice; i += 1) items.push({ segment: 'practice', item: freshQuiz('find') });
    for (let i = 0; TABLE_STATUS.enabled && i < sizes.tables; i += 1) {
      items.push({ segment: 'practice', item: { type: 'table', seed: (options.seedBase + Math.imul(i + 1, 0x2c1b3c6d)) >>> 0 } });
    }
  }

  const session: SessionState = {
    id: `${options.date}-${options.seedBase}`,
    date: options.date,
    short: options.short,
    items,
    index: 0,
    results: [],
    startedAt: options.now,
  };
  const tables = Object.fromEntries(Object.entries(data.tables).filter(([key]) => key === 'free'));
  const handGroups = Object.fromEntries(Object.entries(data.handGroups ?? {}).filter(([key]) => key === 'free' || key === 'match'));
  const reviewQueue = data.reviewQueue.filter((ref) => !isGraduated(ref.kind, data.abilities[ref.kind]));
  return {
    ...data,
    tables,
    handGroups,
    reviewQueue,
    session,
    recentSignatures: [...data.recentSignatures, ...newSignatures].slice(-RECENT_LIMIT),
  };
}

/** 排一节新课并存到本机（未完成的旧课被替换，错题复习队列保留）。 */
export function startNewSession(short: boolean): void {
  const now = Date.now();
  const seedBase = (now ^ Math.floor(Math.random() * 2 ** 32)) >>> 0;
  saveTraining(planSession(loadTraining(), { date: getLocalDateKey(new Date(now)), short, seedBase, now, progress: loadProgress() }));
}

export function isSessionActive(session: SessionState | null): boolean {
  return !!session && session.index < session.items.length;
}

function updateAbility(stats: AbilityStats | undefined, correct: boolean, ms: number): AbilityStats {
  const base = stats ?? { attempts: 0, correct: 0, totalMs: 0, recent: [] };
  const safe = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  const clamped = Math.min(safe, MAX_COUNTED_MS);
  return {
    attempts: base.attempts + 1,
    correct: base.correct + (correct ? 1 : 0),
    totalMs: base.totalMs + clamped,
    recent: [...base.recent, correct ? 1 : 0].slice(-20),
    recentMs: [...(base.recentMs ?? []), clamped].slice(-20),
  };
}

/** 在每日训练以外学完一节短课（如单独练整局题前先上的课）。 */
export function markLessonDone(lessonId: LessonId): void {
  saveTraining(withLessonDone(loadTraining(), lessonId));
}

/** 记下学完（或补完）一节课：学到现在这一版。 */
export function withLessonDone(data: TrainingData, lessonId: LessonId): TrainingData {
  return {
    ...data,
    lessonsDone: data.lessonsDone.includes(lessonId) ? data.lessonsDone : [...data.lessonsDone, lessonId],
    lessonRevisions: { ...data.lessonRevisions, [lessonId]: lessonRevision(lessonId) },
  };
}

/** 学过、但后来加了新页还没看的课，以及学到第几版。 */
export function lessonUpdates(data: Pick<TrainingData, 'lessonsDone' | 'lessonRevisions'>, ids: readonly LessonId[] = LESSON_ORDER): { lessonId: LessonId; fromRevision: number }[] {
  return ids
    .filter((id) => data.lessonsDone.includes(id))
    .map((lessonId) => ({ lessonId, fromRevision: data.lessonRevisions?.[lessonId] ?? 1 }))
    .filter(({ lessonId, fromRevision }) => fromRevision < lessonRevision(lessonId));
}

/** 补课从第几版之后上：排课后若在别处补过一部分，从已学到的那一版接着补。 */
export function supplementFrom(data: Pick<TrainingData, 'lessonRevisions'>, lessonId: LessonId, fromRevision: number | undefined): number | undefined {
  return fromRevision === undefined ? undefined : Math.max(fromRevision, data.lessonRevisions?.[lessonId] ?? 1);
}

/** 把一题记进当天的统计，只留最近 60 天。 */
export function addDailyResult(daily: Record<string, DayStats>, date: string, ability: AbilityKey, correct: boolean, ms: number): Record<string, DayStats> {
  const day = daily[date] ?? {};
  const base = day[ability] ?? { answered: 0, correct: 0, totalMs: 0 };
  const safe = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  const next = {
    ...daily,
    [date]: { ...day, [ability]: { answered: base.answered + 1, correct: base.correct + (correct ? 1 : 0), totalMs: base.totalMs + Math.min(safe, MAX_COUNTED_MS) } },
  };
  const kept = Object.keys(next).sort().slice(-DAILY_DAYS_KEPT);
  return Object.fromEntries(kept.map((key) => [key, next[key]]));
}

function addResult(data: TrainingData, ability: AbilityKey, correct: boolean, ms: number, now: number): TrainingData {
  const updatedAbility = updateAbility(data.abilities[ability], correct, ms);
  const reviewQueue = isGraduated(ability, updatedAbility)
    ? data.reviewQueue.filter((ref) => ref.kind !== ability)
    : data.reviewQueue;
  return {
    ...data,
    abilities: { ...data.abilities, [ability]: updatedAbility },
    reviewQueue,
    daily: addDailyResult(data.daily, getLocalDateKey(new Date(now)), ability, correct, ms),
  };
}

/** 不在每日训练里、单独练的一题（如理牌/记牌回放）：同样计入能力统计和连续天数。 */
export function recordPracticeResult(ability: AbilityKey, correct: boolean, ms: number): void {
  const training = addResult(loadTraining(), ability, correct, ms, Date.now());
  const stats = applyQuizAnswer(loadStats(), correct);
  updateStoredData({ training, stats });
}

/** 专项判断题答完一题：记能力、每日趋势，并将答错的未毕业题并入复习队列。 */
export function applyQuizPracticeResult(data: TrainingData, ref: QuizRef, correct: boolean, ms: number, now: number): TrainingData {
  const updated = addResult(data, ref.kind, correct, ms, now);
  const today = getLocalDateKey(new Date(now));
  const reviewQueue = isGraduated(ref.kind, updated.abilities[ref.kind])
    ? updated.reviewQueue.filter((entry) => entry.kind !== ref.kind)
    : updateReviewQueue(updated.reviewQueue, ref, correct, today);
  return { ...updated, reviewQueue };
}

export function recordQuizPracticeResult(ref: QuizRef, correct: boolean, ms: number, now = Date.now()): void {
  const training = applyQuizPracticeResult(loadTraining(), ref, correct, ms, now);
  const stats = applyQuizAnswer(loadStats(), correct);
  updateStoredData({ training, stats });
}

/** 单独做入门固定关（理牌/记牌）：仅记入每日趋势图，不混入随机理牌/回放题的自动升档难度。 */
export function recordIntroDailyResult(ability: 'arrange' | 'memory', correct: boolean, ms: number, now = Date.now()): void {
  const training = loadTraining();
  const daily = addDailyResult(training.daily, getLocalDateKey(new Date(now)), ability, correct, ms);
  saveTraining({ ...training, daily });
}

/** 本地日期往后推几天。 */
export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split('-').map(Number);
  return getLocalDateKey(new Date(year, month - 1, day + days));
}

function isDue(ref: ReviewRef, date: string): boolean {
  return !ref.due || ref.due <= date;
}

/** 答完一道判断题后更新复习队列（date 是答题那天）。 */
export function updateReviewQueue(queue: readonly ReviewRef[], ref: QuizRef, correct: boolean, date: string): ReviewRef[] {
  const others = queue.filter((entry) => !sameRef(entry, ref));
  const queued = queue.find((entry) => sameRef(entry, ref));
  if (!correct) return [...others, { ...ref, due: addDays(date, REVIEW_GAPS[1]), step: 1 as const }].slice(-REVIEW_QUEUE_LIMIT);
  if (!queued || !isDue(queued, date)) return [...queue];
  if ((queued.step ?? 1) === 1) return queue.map((entry) => (entry === queued ? { ...entry, due: addDays(date, REVIEW_GAPS[2]), step: 2 as const } : entry));
  return others;
}

function addTableResult(stats: TrainingData['tableStats'], won: boolean): TrainingData['tableStats'] {
  return { games: stats.games + 1, wins: stats.wins + (won ? 1 : 0) };
}

/** 单独打完一副教练牌（won = 你们队拿到头游）；同时计入今天活跃与连续天数。 */
export function recordTableResult(won: boolean): void {
  const training = loadTraining();
  const stats = applyActiveToday(loadStats());
  updateStoredData({
    training: { ...training, tableStats: addTableResult(training.tableStats, won) },
    stats,
  });
}

function sameRef(a: QuizRef, b: QuizRef): boolean {
  return a.kind === b.kind && a.seed === b.seed && (a.tier ?? 1) === (b.tier ?? 1);
}

/** 记录当前这一项的结果并前进到下一项。 */
export function recordItemResult(data: TrainingData, result: ItemResult, now: number): TrainingData {
  const session = data.session;
  if (!session || session.index >= session.items.length) return data;
  const { item } = session.items[session.index];
  const index = session.index + 1;
  const finished = index >= session.items.length;
  const today = getLocalDateKey(new Date(now));
  const next: TrainingData = {
    ...data,
    sessionCount: finished ? data.sessionCount + 1 : data.sessionCount,
    session: {
      ...session,
      date: finished ? today : session.date,
      index,
      results: [...session.results, result],
      finishedAt: finished ? now : undefined,
    },
  };
  if (item.type === 'lesson') return withLessonDone(next, item.lessonId);
  if (item.type === 'table') return { ...next, tableStats: addTableResult(next.tableStats, result.correct === true) };
  const correct = result.correct === true;
  const answered = addResult(next, abilityOf(item)!, correct, result.ms, now);
  if (item.type !== 'quiz') return answered;
  const ref: QuizRef = { kind: item.kind, seed: item.seed, tier: item.tier };
  const reviewQueue = isGraduated(item.kind, answered.abilities[item.kind])
    ? answered.reviewQueue.filter((entry) => entry.kind !== item.kind)
    : updateReviewQueue(answered.reviewQueue, ref, correct, today);
  return { ...answered, reviewQueue };
}

export interface SegmentProgress {
  segment: SegmentKey;
  done: number;
  total: number;
}

export function segmentProgress(session: SessionState): SegmentProgress[] {
  const result: SegmentProgress[] = [];
  session.items.forEach((planned, index) => {
    let entry = result.find((item) => item.segment === planned.segment);
    if (!entry) result.push(entry = { segment: planned.segment, done: 0, total: 0 });
    entry.total += 1;
    if (index < session.index) entry.done += 1;
  });
  return result;
}

export interface AbilityLine {
  key: AbilityKey;
  name: string;
  answered: number;
  correct: number;
}

export interface SessionSummary {
  answered: number;
  correct: number;
  totalMs: number;
  lessons: string[];
  /** 教练牌：打了几副，几副是你们队头游。 */
  tables: { played: number; won: number };
  byAbility: AbilityLine[];
  weakest: AbilityLine | null;
  tomorrow: string;
}

export function summarizeSession(session: SessionState, data: Pick<TrainingData, 'lessonsDone' | 'lessonRevisions'>): SessionSummary {
  const byAbility = new Map<AbilityKey, AbilityLine>();
  const lessons: string[] = [];
  const tables = { played: 0, won: 0 };
  let totalMs = 0;
  session.results.forEach((result, index) => {
    const { item } = session.items[index];
    totalMs += countedMs(item, result.ms);
    if (item.type === 'lesson') {
      lessons.push(`${getLesson(item.lessonId).title}${item.fromRevision === undefined ? '' : '（补新内容）'}`);
      return;
    }
    if (item.type === 'table') {
      tables.played += 1;
      if (result.correct) tables.won += 1;
      return;
    }
    const key = abilityOf(item)!;
    const line = byAbility.get(key) ?? { key, name: ABILITY_NAMES[key], answered: 0, correct: 0 };
    line.answered += 1;
    if (result.correct) line.correct += 1;
    byAbility.set(key, line);
  });
  const lines = [...byAbility.values()];
  const candidates = lines.filter((line) => line.answered >= 2 && line.correct / line.answered < 0.9);
  const weakest = candidates.sort((a, b) => a.correct / a.answered - b.correct / b.answered)[0] ?? null;
  const hasQuizWrong = session.results.some((result, index) => session.items[index]?.item.type === 'quiz' && result.correct === false);
  const nextUpdate = lessonUpdates(data)[0]?.lessonId;
  const nextLesson = LESSON_ORDER.find((id) => !data.lessonsDone.includes(id));
  const weakestPart = !weakest
    ? (hasQuizWrong ? '今天整体答得挺稳；答错的判断题明天会再出，答对后隔 3 天再考一次。' : '今天答得都挺稳，明天继续保持。')
    : (weakest.key === 'arrange' || weakest.key === 'memory')
      ? `「${weakest.name}」这次弱一点，可以随时去「训练」页多练几手（每日训练里理牌和记牌隔天轮换）。${hasQuizWrong ? '今天答错的判断题明天会再出，答对后隔 3 天再考一次。' : ''}`
      : `明天热身会多练「${weakest.name}」${hasQuizWrong ? '，今天答错的判断题明天会再出，答对后隔 3 天再考一次。' : '。'}`;
  const tomorrow = [
    weakestPart,
    nextUpdate ? `下一节先补「${getLesson(nextUpdate).title}」新加的内容。` : nextLesson ? `下一节新课：${getLesson(nextLesson).title}。` : '',
  ].join('');
  return {
    answered: lines.reduce((sum, line) => sum + line.answered, 0),
    correct: lines.reduce((sum, line) => sum + line.correct, 0),
    totalMs,
    lessons,
    tables,
    byAbility: lines,
    weakest,
    tomorrow,
  };
}
