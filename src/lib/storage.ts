import type { UserStats, AttemptRecord, UserProgress, ProblemType } from '@/types/guandan';

const STATS_KEY = 'guandan_stats_v1';
const PROGRESS_KEY = 'guandan_progress_v1';
const DRAFTS_KEY = 'guandan_drafts_v1';

export function getLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function clearTrainingData(): void {
  localStorage.removeItem(STATS_KEY);
  localStorage.removeItem(PROGRESS_KEY);
  localStorage.removeItem(DRAFTS_KEY);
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
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (!raw) return getDefaultStats();
    const parsed = JSON.parse(raw) as UserStats;
    return { ...getDefaultStats(), ...parsed };
  } catch {
    return getDefaultStats();
  }
}

export function saveStats(stats: UserStats) {
  localStorage.setItem(STATS_KEY, JSON.stringify(stats));
}

export function loadProgress(): UserProgress {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return initProgress();
    const parsed = JSON.parse(raw) as UserProgress;
    // Migrate old key format `${type}-stage-${n}` to new `id` format
    const migrated = migrateProgressKeys(parsed);
    const result = { ...getDefaultProgress(), ...migrated };
    ensureEntryLevels(result);
    return result;
  } catch {
    return initProgress();
  }
}

function migrateProgressKeys(progress: UserProgress): UserProgress {
  const oldKeys = Object.keys(progress.levels).filter(k => k.includes('-stage-'));
  if (oldKeys.length === 0) return progress;
  for (const oldKey of oldKeys) {
    const match = oldKey.match(/^(\w+)-stage-(\d+)$/);
    if (!match) continue;
    const [, type, stageStr] = match;
    const stage = parseInt(stageStr, 10);
    const cfg = getAllLevelConfigs().find(l => l.type === type && l.stage === stage);
    if (cfg && cfg.id !== oldKey) {
      // Only copy if new key doesn't exist yet; never overwrite newer data with old data
      if (!progress.levels[cfg.id]) {
        progress.levels[cfg.id] = progress.levels[oldKey];
      }
      delete progress.levels[oldKey];
    }
  }
  saveProgress(progress);
  return progress;
}

export function saveProgress(progress: UserProgress) {
  localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
}

function initProgress(): UserProgress {
  const p = getDefaultProgress();
  ensureEntryLevels(p);
  return p;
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

  const now = new Date();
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

  saveStats(stats);
  return stats;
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
      if (p?.status === 'passed') passed++;
      if (p?.status === 'mastered') mastered++;
    }
    progress.levels[levelKey].passedCount = passed;
    progress.levels[levelKey].masteredCount = mastered;

    if (mastered >= levelConfig.problemIds.length) {
      progress.levels[levelKey].status = 'mastered';
    } else if (passed + mastered >= levelConfig.problemIds.length) {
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
  // Decision: 3 stages
  { id: 'dec-1', type: 'decision' as ProblemType, stage: 1, title: '喂牌入门', description: '基础喂牌与首攻', problemIds: ['d1', 'd2', 'd3'], unlockCondition: { type: 'arrange' as ProblemType, stage: 3 } },
  { id: 'dec-2', type: 'decision' as ProblemType, stage: 2, title: '炸弹管理', description: '什么时候该炸', problemIds: ['d4', 'd5', 'd6'], unlockCondition: { type: 'decision' as ProblemType, stage: 1 } },
  { id: 'dec-3', type: 'decision' as ProblemType, stage: 3, title: '综合决策', description: '复杂场景判断', problemIds: ['d7', 'd8'], unlockCondition: { type: 'decision' as ProblemType, stage: 2 } },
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
