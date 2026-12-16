import { QUIZ_KINDS, QUIZ_TIERS } from '@/domain/quiz';
import { LESSON_ORDER, lessonRevision } from '@/data/lessons';
import type { LessonId } from '@/data/lessons';
import { ABILITY_NAMES, SEGMENT_NAMES } from '@/lib/dailyTraining';
import { getLocalDateKey, readStoredData, replaceStoredData, SCHEMA_VERSION } from '@/lib/storage';
import type { StoredData } from '@/lib/storage';

export const BACKUP_APP = 'guandan-trainer';

export interface BackupFile {
  app: typeof BACKUP_APP;
  exportedAt: number;
  data: StoredData;
}

export interface BackupSummary {
  exportedAt: number;
  answered: number;
  lessons: number;
  streakDays: number;
  lastActiveDate: string;
}

export type ParsedBackup = { ok: true; data: StoredData; summary: BackupSummary } | { ok: false; reason: string };

export function exportBackup(now: number): { fileName: string; text: string } {
  const file: BackupFile = { app: BACKUP_APP, exportedAt: now, data: readStoredData() };
  return { fileName: `掼蛋训练器备份-${getLocalDateKey(new Date(now))}.json`, text: JSON.stringify(file) };
}

class Broken extends Error {}
class NewerVersion extends Error {}

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);
const isNum = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isCount = (value: unknown): value is number => isNum(value) && Number.isInteger(value) && value >= 0;
const isDate = (value: unknown): boolean => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
const isIdent = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z][a-zA-Z0-9_-]{0,40}$/.test(value);
const oneOf = <T>(list: readonly T[], value: unknown): boolean => list.includes(value as T);
const isRevision = (value: unknown, id: LessonId): boolean => isCount(value) && value >= 1 && value <= lessonRevision(id);

function need(ok: boolean, where: string): void {
  if (!ok) throw new Broken(where);
}

function needKnown(known: boolean, raw: unknown, where: string): void {
  if (known) return;
  if (isIdent(raw)) throw new NewerVersion(where);
  throw new Broken(where);
}

/** 字段没有时放过（旧版本备份可能没有），有就必须对。 */
function optional(obj: Obj, key: string, check: (value: unknown) => boolean, where: string): void {
  if (key in obj) need(check(obj[key]), where);
}

function checkItem(item: unknown): boolean {
  if (!isObj(item)) return false;
  const tierOk = (value: unknown) => oneOf(QUIZ_TIERS, value);
  switch (item.type) {
    case 'lesson': return oneOf(LESSON_ORDER, item.lessonId)
      && (item.fromRevision === undefined || (isRevision(item.fromRevision, item.lessonId as LessonId) && (item.fromRevision as number) < lessonRevision(item.lessonId as LessonId)));
    case 'quiz': return oneOf(QUIZ_KINDS, item.kind) && isCount(item.seed) && (item.tier === undefined || tierOk(item.tier));
    case 'arrange':
    case 'memory': return typeof item.problemId === 'string';
    case 'randomArrange':
    case 'replay': return isCount(item.seed) && tierOk(item.tier);
    case 'table': return isCount(item.seed);
    default: return false;
  }
}

function checkSession(session: unknown): boolean {
  if (session === null) return true;
  if (!isObj(session) || !Array.isArray(session.items) || !Array.isArray(session.results)) return false;
  const items = session.items as unknown[];
  return typeof session.id === 'string' && isDate(session.date) && typeof session.short === 'boolean' && isNum(session.startedAt)
    && items.every((planned) => isObj(planned) && oneOf(Object.keys(SEGMENT_NAMES), planned.segment) && checkItem(planned.item))
    && isCount(session.index) && session.index <= items.length && session.results.length === session.index
    && session.results.every((result: unknown) => isObj(result) && (typeof result.correct === 'boolean' || result.correct === null) && isNum(result.ms));
}

function checkTraining(training: Obj): void {
  const abilityKeys = Object.keys(ABILITY_NAMES);
  optional(training, 'lessonsDone', (value) => {
    if (!Array.isArray(value)) return false;
    for (const id of value) needKnown(oneOf(LESSON_ORDER, id), id, '已学短课');
    return true;
  }, '已学短课');
  optional(training, 'lessonRevisions', (value) => {
    if (!isObj(value)) return false;
    for (const [id, revision] of Object.entries(value)) {
      needKnown(oneOf(LESSON_ORDER, id), id, '短课版本');
      if (isCount(revision) && revision > lessonRevision(id as LessonId)) throw new NewerVersion('短课版本');
      if (!isRevision(revision, id as LessonId)) return false;
    }
    return true;
  }, '短课版本');
  optional(training, 'abilities', (value) => {
    if (!isObj(value)) return false;
    for (const [key, line] of Object.entries(value)) {
      needKnown(oneOf(abilityKeys, key), key, '各项能力');
      if (!isObj(line) || !isCount(line.attempts) || !isCount(line.correct) || !isNum(line.totalMs)
        || !Array.isArray(line.recent) || !line.recent.every((bit: unknown) => bit === 0 || bit === 1)
        || (line.recentMs !== undefined && (!Array.isArray(line.recentMs) || !line.recentMs.every((ms: unknown) => isNum(ms) && ms >= 0)))) return false;
    }
    return true;
  }, '各项能力');
  optional(training, 'reviewQueue', (value) => {
    if (!Array.isArray(value)) return false;
    for (const ref of value) {
      if (!isObj(ref)) return false;
      needKnown(oneOf(QUIZ_KINDS, ref.kind), ref.kind, '错题复习');
      if (!isCount(ref.seed) || (ref.tier !== undefined && !oneOf(QUIZ_TIERS, ref.tier))
        || (ref.due !== undefined && !isDate(ref.due)) || (ref.step !== undefined && ref.step !== 1 && ref.step !== 2)) return false;
    }
    return true;
  }, '错题复习');
  optional(training, 'recentSignatures', (value) => Array.isArray(value) && value.every((item) => typeof item === 'string'), '出题记录');
  optional(training, 'sessionCount', isCount, '训练节数');
  optional(training, 'session', checkSession, '今天的训练');
  optional(training, 'tables', (value) => isObj(value) && Object.values(value).every((table) => isObj(table) && isCount(table.seed) && (table.state === null || isObj(table.state))), '没打完的牌局');
  optional(training, 'tableStats', (value) => isObj(value) && isCount(value.games) && isCount(value.wins), '牌桌战绩');
  optional(training, 'match', (value) => value === null || isObj(value), '整局');
  optional(training, 'tableQuiz', (value) => typeof value === 'boolean', '随堂提问开关');
  optional(training, 'sayingTips', (value) => typeof value === 'boolean', '口诀提醒开关');
  optional(training, 'partnerTips', (value) => isObj(value) && (value.date === '' || isDate(value.date))
    && Array.isArray(value.turns) && value.turns.every((turn: unknown) => typeof turn === 'string'), '口诀提醒次数');
  optional(training, 'daily', (value) => {
    if (!isObj(value)) return false;
    for (const [date, day] of Object.entries(value)) {
      if (!isDate(date) || !isObj(day)) return false;
      for (const [key, line] of Object.entries(day)) {
        needKnown(oneOf(abilityKeys, key), key, '每天的记录');
        if (!isObj(line) || !isCount(line.answered) || !isCount(line.correct) || !isNum(line.totalMs)) return false;
      }
    }
    return true;
  }, '每天的记录');
  optional(training, 'handGroups', (value) => {
    if (!isObj(value)) return false;
    return Object.values(value).every(
      (record) => isObj(record)
        && isCount(record.seed)
        && Array.isArray(record.groups)
        && record.groups.every((group: unknown) => Array.isArray(group) && group.every((id: unknown) => typeof id === 'string')),
    );
  }, '牌桌自定义理牌');
  optional(training, 'lastBackupAt', (value) => value === undefined || isCount(value), '上次备份时间');
}

function checkData(data: unknown): StoredData {
  need(isObj(data), '整体');
  const envelope = data as Obj;
  need(isNum(envelope.savedAt), '保存时间');
  need(isObj(envelope.stats), '答题统计');
  const stats = envelope.stats as Obj;
  for (const key of ['totalAttempts', 'correctAttempts', 'streakDays']) optional(stats, key, isCount, '答题统计');
  optional(stats, 'lastActiveDate', (value) => value === '' || isDate(value), '答题统计');
  optional(stats, 'history', Array.isArray, '答题统计');
  for (const key of ['arrangeStats', 'memoryStats', 'decisionStats']) optional(stats, key, (value) => isObj(value) && isCount(value.total) && isCount(value.correct), '答题统计');
  need(isObj(envelope.progress), '关卡进度');
  const progress = envelope.progress as Obj;
  for (const key of ['levels', 'problemMap']) optional(progress, key, (value) => isObj(value) && Object.values(value).every(isObj), '关卡进度');
  optional(envelope, 'drafts', isObj, '草稿');
  if (envelope.schemaVersion !== 1) {
    need(isObj(envelope.training), '训练记录');
    checkTraining(envelope.training as Obj);
  }
  return envelope as unknown as StoredData;
}

/** 读备份文件的内容；任何一处不对都整份拒绝，不碰本机数据。 */
export function parseBackup(text: string): ParsedBackup {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return { ok: false, reason: '这个文件打不开，可能不完整或不是训练器的备份。' };
  }
  if (!isObj(file) || file.app !== BACKUP_APP || !isObj(file.data)) return { ok: false, reason: '这个文件不是掼蛋训练器导出的备份。' };
  const version = file.data.schemaVersion;
  if (isNum(version) && version > SCHEMA_VERSION) return { ok: false, reason: '这份备份来自更新版本的训练器。请先刷新训练器、更新到最新版再导入。' };
  if (version !== 1 && version !== SCHEMA_VERSION) return { ok: false, reason: '这个文件不是掼蛋训练器导出的备份。' };
  if (!isNum(file.exportedAt)) return { ok: false, reason: '备份里的数据有损坏（导出时间），没有导入。' };
  try {
    const data = checkData(file.data);
    const lessons = data.training?.lessonsDone?.length ?? 0;
    return {
      ok: true,
      data,
      summary: { exportedAt: file.exportedAt, answered: data.stats.totalAttempts ?? 0, lessons, streakDays: data.stats.streakDays ?? 0, lastActiveDate: data.stats.lastActiveDate ?? '' },
    };
  } catch (error) {
    if (error instanceof NewerVersion) return { ok: false, reason: `这份备份可能来自更新版本的训练器，或数据不对（${error.message}）。请先刷新页面更新到最新版再导入。` };
    if (error instanceof Broken) return { ok: false, reason: `备份里的数据有损坏（${error.message}），没有导入。` };
    throw error;
  }
}

export function importBackup(data: StoredData): void {
  replaceStoredData(data);
}
