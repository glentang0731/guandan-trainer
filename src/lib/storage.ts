import type { UserStats, AttemptRecord, UserProgress, ProblemType } from '@/types/guandan';
import type { TrainingData } from '@/types/training';

export const DATA_KEY = 'guandan_trainer_data';
export const SCHEMA_VERSION = 2;
const LEGACY_KEYS = ['guandan_stats_v1', 'guandan_progress_v1', 'guandan_drafts_v1'];

export interface StoredData {
  schemaVersion: number;
  savedAt: number;
  stats: UserStats;
  progress: UserProgress;
  drafts: Record<string, unknown>;
  training: TrainingData;
}

type StoredPatch = Partial<Pick<StoredData, 'stats' | 'progress' | 'drafts' | 'training'>>;

export function defaultTrainingData(): TrainingData {
  return { lessonsDone: [], lessonRevisions: {}, abilities: {}, reviewQueue: [], recentSignatures: [], sessionCount: 0, session: null, tables: {}, tableStats: { games: 0, wins: 0 }, match: null, tableQuiz: true, sayingTips: true, partnerTips: { date: '', turns: [] }, daily: {}, handGroups: {} };
}

function partnerTurnsToday(training: TrainingData, today: string): string[] {
  const tips = training.partnerTips;
  return tips?.date === today && Array.isArray(tips.turns) ? tips.turns : [];
}

/** 这一回合（turn 是“牌局种子:步号”）能不能提醒“对家的牌不压”：今天已提醒过这一回合，或今天还没到 limit 次。 */
export function partnerTipAllowed(training: TrainingData, today: string, turn: string, limit: number): boolean {
  const turns = partnerTurnsToday(training, today);
  return turns.includes(turn) || turns.length < limit;
}

/** 记下这一回合提醒过；同一回合记几次都只算一次，到了 limit 次不再记。 */
export function addPartnerTip(training: TrainingData, today: string, turn: string, limit: number): TrainingData {
  const turns = partnerTurnsToday(training, today);
  if (turns.includes(turn) || turns.length >= limit) return training;
  return { ...training, partnerTips: { date: today, turns: [...turns, turn] } };
}

export function getLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function readData(): Partial<StoredData> {
  try {
    const raw = localStorage.getItem(DATA_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<StoredData>;
    if (parsed?.schemaVersion === 1) return { ...parsed, schemaVersion: SCHEMA_VERSION, training: defaultTrainingData() };
    return parsed?.schemaVersion === SCHEMA_VERSION ? parsed : {};
  } catch {
    return {};
  }
}

function safeSetItem(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function safeRemoveItem(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // 隐私模式或存储受限时忽略清理错误
  }
}

function writeData(patch: StoredPatch): boolean {
  const current = readData();
  const next: StoredData = {
    schemaVersion: SCHEMA_VERSION,
    savedAt: Date.now(),
    stats: patch.stats ?? current.stats ?? getDefaultStats(),
    progress: patch.progress ?? current.progress ?? getDefaultProgress(),
    drafts: patch.drafts ?? current.drafts ?? {},
    training: patch.training ?? current.training ?? defaultTrainingData(),
  };
  return safeSetItem(DATA_KEY, JSON.stringify(next));
}

/** 一次读取并合并写入多个字段，避免连续两次全量 JSON 序列化。 */
export function updateStoredData(patch: StoredPatch): boolean {
  return writeData(patch);
}

/** 本机的完整数据（导出备份用）；没有数据时给空白的一份。 */
export function readStoredData(): StoredData {
  const current = readData();
  return {
    schemaVersion: SCHEMA_VERSION,
    savedAt: current.savedAt ?? Date.now(),
    stats: current.stats ?? getDefaultStats(),
    progress: current.progress ?? getDefaultProgress(),
    drafts: current.drafts ?? {},
    training: current.training ?? defaultTrainingData(),
  };
}

/** 用一份已校验过的数据整份替换本机数据（导入备份用）。存储空间不足或被禁时抛错。 */
export function replaceStoredData(data: StoredData): void {
  if (!safeSetItem(DATA_KEY, JSON.stringify(data))) {
    throw new Error('手机存储空间不足或浏览器禁止写入本地数据，未能导入。');
  }
}

export function loadTraining(): TrainingData {
  return { ...defaultTrainingData(), ...readData().training };
}

export function saveTraining(training: TrainingData): void {
  writeData({ training });
}

/** 读取某个牌桌入口的自定义分组；若种子对不上或没有记录，返回空数组。 */
export function loadHandGroups(key: string, seed: number): string[][] {
  const record = loadTraining().handGroups?.[key];
  if (!record || record.seed !== seed || !Array.isArray(record.groups)) return [];
  return record.groups;
}

/** 保存或清空某个牌桌入口的自定义分组（传空数组或 null 时删除该条记录）。 */
export function saveHandGroups(key: string, seed: number, groups: string[][] | null): void {
  const data = loadTraining();
  const handGroups = { ...(data.handGroups ?? {}) };
  if (groups && groups.length > 0) handGroups[key] = { seed, groups };
  else delete handGroups[key];
  saveTraining({ ...data, handGroups });
}

export function clearTrainingData(): void {
  safeRemoveItem(DATA_KEY);
  for (const key of LEGACY_KEYS) safeRemoveItem(key);
}

/** 记录成功导出或复制备份的时间（不改 SCHEMA_VERSION）。 */
export function recordBackupTime(now = Date.now()): void {
  saveTraining({ ...loadTraining(), lastBackupAt: now });
}

export function getDefaultStats(): UserStats {
  return {
    totalAttempts: 0,
    correctAttempts: 0,
    streakDays: 0,
    lastActiveDate: '',
    arrangeStats: { total: 0, correct: 0 },
    memoryStats: { total: 0, correct: 0 },
    decisionStats: { total: 0, correct: 0 },
    history: [],
  };
}

export function getDefaultProgress(): UserProgress {
  return {
    levels: {},
    problemMap: {},
  };
}

export function loadStats(): UserStats {
  return { ...getDefaultStats(), ...readData().stats };
}

export function saveStats(stats: UserStats) {
  writeData({ stats });
}

export function loadProgress(): UserProgress {
  const stored = readData().progress;
  const result: UserProgress = {
    levels: { ...stored?.levels },
    problemMap: { ...stored?.problemMap },
  };
  ensureEntryLevels(result);
  return result;
}

export function saveProgress(progress: UserProgress) {
  writeData({ progress });
}

function ensureEntryLevels(progress: UserProgress): void {
  for (const level of getAllLevelConfigs()) {
    if (level.unlockCondition === 'none' && (!progress.levels[level.id] || progress.levels[level.id].status === 'locked')) {
      progress.levels[level.id] = { status: 'available', passedCount: 0, masteredCount: 0 };
    }
  }
}

export function recordAttempt(record: AttemptRecord) {
  const stats = loadStats();
  stats.history.unshift(record);
  if (stats.history.length > 200) stats.history = stats.history.slice(0, 200);

  stats.totalAttempts += 1;
  if (record.correct) stats.correctAttempts += 1;

  if (record.type === 'arrange') {
    stats.arrangeStats.total += 1;
    if (record.correct) stats.arrangeStats.correct += 1;
  } else if (record.type === 'memory') {
    stats.memoryStats.total += 1;
    if (record.correct) stats.memoryStats.correct += 1;
  } else if (record.type === 'decision') {
    stats.decisionStats.total += 1;
    if (record.correct) stats.decisionStats.correct += 1;
  }

  markActiveToday(stats);
  saveStats(stats);
  return stats;
}

/** 快速判断题只计入总数和连续天数，不写入理牌/记牌的答题历史。 */
export function applyQuizAnswer(stats: UserStats, correct: boolean): UserStats {
  const next: UserStats = {
    ...stats,
    totalAttempts: stats.totalAttempts + 1,
    correctAttempts: stats.correctAttempts + (correct ? 1 : 0),
  };
  markActiveToday(next);
  return next;
}

/** 仅标记今天活跃（更新连续天数与最后活跃日，不增加总题数，供单打牌桌等使用）。 */
export function applyActiveToday(stats: UserStats, now = new Date()): UserStats {
  const next: UserStats = { ...stats };
  markActiveToday(next, now);
  return next;
}

export function recordQuizAnswer(correct: boolean) {
  saveStats(applyQuizAnswer(loadStats(), correct));
}

function markActiveToday(stats: UserStats, now = new Date()): void {
  const today = getLocalDateKey(now);
  const yesterday = getLocalDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  if (stats.lastActiveDate === today) {
    // already active
  } else if (stats.lastActiveDate === yesterday) {
    stats.streakDays += 1;
    stats.lastActiveDate = today;
  } else {
    stats.streakDays = 1;
    stats.lastActiveDate = today;
  }
}

export function updateProblemProgress(
  problemId: string,
  type: ProblemType,
  correct: boolean,
  levelKey: string
) {
  const progress = loadProgress();

  // Init level if not exists
  if (!progress.levels[levelKey]) {
    progress.levels[levelKey] = { status: 'available', passedCount: 0, masteredCount: 0 };
  }

  // Init problem if not exists
  if (!progress.problemMap[problemId]) {
    progress.problemMap[problemId] = {
      problemId,
      type,
      status: 'available',
      attempts: 0,
      correctStreak: 0,
      lastCorrectAt: 0,
      lastAttemptAt: 0,
    };
  }

  const pp = progress.problemMap[problemId];
  pp.attempts += 1;
  pp.lastAttemptAt = Date.now();

  if (correct) {
    pp.correctStreak += 1;
    pp.lastCorrectAt = Date.now();
    if (pp.correctStreak >= 3 && pp.status !== 'mastered') {
      pp.status = 'mastered';
    } else if (pp.correctStreak >= 1 && pp.status === 'available') {
      pp.status = 'passed';
    }
  } else {
    pp.correctStreak = 0;
    if (pp.status === 'mastered') {
      pp.status = 'passed'; // demote
    }
  }

  // Recalc level stats
  const levelConfig = getLevelConfig(levelKey);
  if (levelConfig) {
    let passed = 0;
    let mastered = 0;
    for (const pid of levelConfig.problemIds) {
      const p = progress.problemMap[pid];
      if (p?.status === 'passed' || p?.status === 'mastered') passed++;
      if (p?.status === 'mastered') mastered++;
    }
    progress.levels[levelKey].passedCount = passed;
    progress.levels[levelKey].masteredCount = mastered;

    if (mastered >= levelConfig.problemIds.length) {
      progress.levels[levelKey].status = 'mastered';
    } else if (passed >= levelConfig.problemIds.length) {
      progress.levels[levelKey].status = 'passed';
    } else if (progress.levels[levelKey].status !== 'passed') {
      progress.levels[levelKey].status = 'available';
    }

    // Unlock next levels (use lvl.id as key consistently)
    const allLevels = getAllLevelConfigs();
    for (const lvl of allLevels) {
      const lk = lvl.id;
      if (progress.levels[lk]?.status) continue;
      if (lvl.unlockCondition === 'none') {
        progress.levels[lk] = { status: 'available', passedCount: 0, masteredCount: 0 };
      } else if (lvl.unlockCondition && typeof lvl.unlockCondition === 'object') {
        const reqLvl = allLevels.find(l => l.type === lvl.unlockCondition!.type && l.stage === lvl.unlockCondition!.stage);
        const reqKey = reqLvl?.id ?? `${lvl.unlockCondition.type}-stage-${lvl.unlockCondition.stage}`;
        const reqStatus = progress.levels[reqKey]?.status;
        if (reqStatus === 'passed' || reqStatus === 'mastered') {
          progress.levels[lk] = { status: 'available', passedCount: 0, masteredCount: 0 };
        }
      }
    }
  }

  saveProgress(progress);
  return progress;
}

export function getLevelConfig(levelKey: string) {
  return getAllLevelConfigs().find(l => l.id === levelKey || `${l.type}-stage-${l.stage}` === levelKey);
}

/** 计算某一关的通过数（含已掌握）与掌握数；兼容旧存档里 passedCount 未含 mastered 的情况。 */
export function getLevelCounts(levelKey: string, progress: UserProgress): { passed: number; mastered: number; total: number } {
  const cfg = getLevelConfig(levelKey);
  const total = cfg?.problemIds.length ?? 0;
  if (cfg) {
    let hasMapEntry = false;
    let passed = 0;
    let mastered = 0;
    for (const pid of cfg.problemIds) {
      const p = progress.problemMap[pid];
      if (!p) continue;
      hasMapEntry = true;
      if (p.status === 'passed' || p.status === 'mastered') passed += 1;
      if (p.status === 'mastered') mastered += 1;
    }
    if (hasMapEntry) return { passed, mastered, total };
  }
  const lv = progress.levels[levelKey];
  const mastered = lv?.masteredCount ?? 0;
  const passed = Math.min(total || Number.MAX_SAFE_INTEGER, Math.max(lv?.passedCount ?? 0, mastered));
  return { passed, mastered, total };
}

export function getAllLevelConfigs() {
  return LEVEL_CONFIGS;
}

export const LEVEL_CONFIGS = [
  // Arrange: 4 stages x 3 verified-reference challenges; V2 IDs isolate stale V1 scores.
  { id: 'arr-1-v2', type: 'arrange' as ProblemType, stage: 1, title: '初识组合', description: '打3~5，基础牌型与合法分组', problemIds: ['a1-v2', 'a2-v2', 'a3-v2'], unlockCondition: 'none' as const },
  { id: 'arr-2-v2', type: 'arrange' as ProblemType, stage: 2, title: '连牌与逢人配', description: '打6~8，组合连续牌型并练替代声明', problemIds: ['a4-v2', 'a5-v2', 'a6-v2'], unlockCondition: { type: 'arrange' as ProblemType, stage: 1 } },
  { id: 'arr-3-v2', type: 'arrange' as ProblemType, stage: 3, title: '进阶组合', description: '打9~J，处理复杂牌型与逢人配', problemIds: ['a7-v2', 'a8-v2', 'a9-v2'], unlockCondition: { type: 'arrange' as ProblemType, stage: 2 } },
  { id: 'arr-4-v2', type: 'arrange' as ProblemType, stage: 4, title: '综合挑战', description: '打Q~A，组合与炸弹层级', problemIds: ['a10-v2', 'a11-v2', 'a12-v2'], unlockCondition: { type: 'arrange' as ProblemType, stage: 3 } },
  // Memory: 3 stages
  { id: 'mem-1-v2', type: 'memory' as ProblemType, stage: 1, title: '记牌基础', description: '级牌与数量计数', problemIds: ['m1-v2', 'm2-v2', 'm3-v2', 'm4-v2'], unlockCondition: 'none' as const },
  { id: 'mem-2-v2', type: 'memory' as ProblemType, stage: 2, title: '扣除手牌', description: '已出牌与自己持牌的数量核算', problemIds: ['m5-v2', 'm6-v2', 'm7-v2', 'm8-v2'], unlockCondition: { type: 'memory' as ProblemType, stage: 1 } },
  { id: 'mem-3-v2', type: 'memory' as ProblemType, stage: 3, title: '残局算牌', description: '复杂残局推理', problemIds: ['m9-v2', 'm10-v2'], unlockCondition: { type: 'memory' as ProblemType, stage: 2 } },
];

export function getAccuracy(stats: UserStats): number {
  if (stats.totalAttempts === 0) return 0;
  return Math.round((stats.correctAttempts / stats.totalAttempts) * 100);
}

export function getWeeklyHistory(stats: UserStats) {
  const days: Record<string, { total: number; correct: number }> = {};
  const now = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const key = getLocalDateKey(d);
    days[key] = { total: 0, correct: 0 };
  }
  for (const h of stats.history) {
    const date = getLocalDateKey(new Date(h.timestamp));
    if (days[date]) {
      days[date].total += 1;
      if (h.correct) days[date].correct += 1;
    }
  }
  return Object.entries(days).map(([date, vals]) => ({
    date: date.slice(5),
    ...vals,
  }));
}
