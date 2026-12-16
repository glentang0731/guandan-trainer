import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addPartnerTip,
  applyActiveToday,
  clearTrainingData,
  DATA_KEY,
  defaultTrainingData,
  getAllLevelConfigs,
  getLevelCounts,
  loadHandGroups,
  loadProgress,
  loadStats,
  loadTraining,
  partnerTipAllowed,
  recordAttempt,
  recordBackupTime,
  replaceStoredData,
  saveHandGroups,
  saveTraining,
  SCHEMA_VERSION,
  updateProblemProgress,
} from './storage';

const values = new Map<string, string>();

beforeEach(() => {
  values.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('versioned local data', () => {
  it('stores stats and progress together in one envelope with a schema version', () => {
    updateProblemProgress('a1-v2', 'arrange', true, 'arr-1-v2');
    recordAttempt({ id: 'x', type: 'arrange', problemId: 'a1-v2', correct: true, timestamp: Date.now(), timeSpent: 5 });
    const stored = JSON.parse(values.get(DATA_KEY) ?? '{}');
    expect(stored.schemaVersion).toBe(SCHEMA_VERSION);
    expect(stored.progress.problemMap['a1-v2'].status).toBe('passed');
    expect(stored.stats.totalAttempts).toBe(1);
    expect([...values.keys()]).toEqual([DATA_KEY]);
  });

  it('ignores data left by the Manus-era keys and starts fresh', () => {
    values.set('guandan_stats_v1', JSON.stringify({ totalAttempts: 9 }));
    values.set('guandan_progress_v1', JSON.stringify({
      levels: { 'arr-1-v2': { status: 'mastered', passedCount: 3, masteredCount: 3 } },
      problemMap: {},
    }));
    expect(loadStats().totalAttempts).toBe(0);
    expect(loadProgress().levels['arr-1-v2'].status).toBe('available');
    expect(loadProgress().levels['mem-1-v2'].status).toBe('available');
  });

  it('does not read an envelope with an unknown schema version or broken JSON', () => {
    values.set(DATA_KEY, JSON.stringify({ schemaVersion: SCHEMA_VERSION + 1, stats: { totalAttempts: 5 } }));
    expect(loadStats().totalAttempts).toBe(0);
    values.set(DATA_KEY, '{not json');
    expect(loadStats().totalAttempts).toBe(0);
  });

  it('upgrades a schema-1 envelope to schema 2 without losing stats or progress', () => {
    values.set(DATA_KEY, JSON.stringify({
      schemaVersion: 1,
      savedAt: 1,
      stats: { totalAttempts: 7, streakDays: 3 },
      progress: { levels: {}, problemMap: { 'a1-v2': { problemId: 'a1-v2', type: 'arrange', status: 'passed', attempts: 1, correctStreak: 1, lastCorrectAt: 1, lastAttemptAt: 1 } } },
      drafts: {},
    }));
    expect(loadStats().totalAttempts).toBe(7);
    expect(loadProgress().problemMap['a1-v2'].status).toBe('passed');
    expect(loadTraining()).toEqual(defaultTrainingData());
    saveTraining({ ...loadTraining(), lessonsDone: ['power'] });
    const stored = JSON.parse(values.get(DATA_KEY)!);
    expect(stored.schemaVersion).toBe(2);
    expect(stored.stats.totalAttempts).toBe(7);
    expect(stored.training.lessonsDone).toEqual(['power']);
  });

  it('reads training data saved before whole matches existed, with no match in progress', () => {
    values.set(DATA_KEY, JSON.stringify({ schemaVersion: SCHEMA_VERSION, savedAt: 1, training: { lessonsDone: ['power'], tables: {} } }));
    expect(loadTraining().match).toBeNull();
    expect(loadTraining().lessonsDone).toEqual(['power']);
  });

  it('reads a full schema-2 save from before the in-table quiz switch: everything kept, quiz switch defaults to on', () => {
    const before = {
      lessonsDone: ['power', 'tribute'],
      abilities: { memory: { attempts: 3, correct: 2, totalMs: 9000, recent: [1, 0, 1] } },
      reviewQueue: [{ kind: 'tribute', seed: 5, tier: 1 }],
      recentSignatures: ['x'],
      sessionCount: 4,
      session: { id: 's', date: '2026-12-07', short: false, items: [{ segment: 'special', item: { type: 'memory', problemId: 'm1-v2' } }], index: 0, results: [], startedAt: 1 },
      tables: { free: { seed: 9, state: null } },
      tableStats: { games: 4, wins: 2 },
      match: null,
    };
    values.set(DATA_KEY, JSON.stringify({ schemaVersion: 2, savedAt: 1, training: before }));
    expect(loadTraining()).toEqual({ ...before, lessonRevisions: {}, tableQuiz: true, sayingTips: true, partnerTips: { date: '', turns: [] }, daily: {}, handGroups: {} });
    saveTraining({ ...loadTraining(), tableQuiz: false });
    expect(loadTraining().tableQuiz).toBe(false);
    expect(loadTraining().sessionCount).toBe(4);
  });

  it('reads a full save from before the saying-tips switch: everything kept, tips default to on and the off state sticks', () => {
    const before = {
      lessonsDone: ['power', 'sayCount', 'sayLead', 'sayTeam'],
      abilities: { saying: { attempts: 2, correct: 1, totalMs: 4000, recent: [1, 0] } },
      reviewQueue: [{ kind: 'saying', seed: 7, tier: 2, due: '2026-12-13', step: 1 }],
      recentSignatures: ['y'],
      sessionCount: 11,
      session: null,
      tables: {},
      tableStats: { games: 6, wins: 3 },
      match: null,
      tableQuiz: false,
      daily: { '2026-12-12': { saying: { answered: 2, correct: 1, totalMs: 4000 } } },
    };
    values.set(DATA_KEY, JSON.stringify({ schemaVersion: SCHEMA_VERSION, savedAt: 1, training: before }));
    expect(loadTraining()).toEqual({ ...before, lessonRevisions: {}, sayingTips: true, partnerTips: { date: '', turns: [] }, handGroups: {} });
    saveTraining({ ...loadTraining(), sayingTips: false });
    expect(loadTraining().sayingTips).toBe(false);
    expect(loadTraining().tableQuiz).toBe(false);
  });

  it('reads a full save from before the old fixed decision questions were removed: nothing lost, the old decision levels just no longer show', () => {
    const progress = {
      levels: {
        'arr-1-v2': { status: 'passed', passedCount: 3, masteredCount: 0 },
        'dec-1': { status: 'available', passedCount: 1, masteredCount: 0 },
      },
      problemMap: {
        'a1-v2': { problemId: 'a1-v2', type: 'arrange', status: 'passed', attempts: 1, correctStreak: 1, lastCorrectAt: 1, lastAttemptAt: 1 },
        d2: { problemId: 'd2', type: 'decision', status: 'passed', attempts: 2, correctStreak: 1, lastCorrectAt: 1, lastAttemptAt: 1 },
      },
    };
    const stats = {
      totalAttempts: 3,
      correctAttempts: 2,
      decisionStats: { total: 2, correct: 1 },
      history: [{ id: 'h', type: 'decision', problemId: 'd2', correct: true, timestamp: 1, timeSpent: 9 }],
    };
    const training = { ...defaultTrainingData(), lessonsDone: ['power', 'sayTeam'], sessionCount: 5 };
    values.set(DATA_KEY, JSON.stringify({ schemaVersion: SCHEMA_VERSION, savedAt: 1, stats, progress, training }));
    expect(loadProgress().problemMap.d2.status).toBe('passed');
    expect(loadProgress().levels['dec-1'].passedCount).toBe(1);
    expect(loadStats()).toMatchObject(stats);
    expect(loadTraining()).toEqual(training);
    expect(getAllLevelConfigs().map((level) => level.type)).not.toContain('decision');
  });

  it('“partner” table tips: at most 2 turns a day, a turn counts once however often it is re-shown, a new day starts over', () => {
    const day = '2026-12-13';
    const allowed = (turn: string, today = day) => partnerTipAllowed(loadTraining(), today, turn, 2);
    const show = (turn: string, today = day) => {
      if (allowed(turn, today)) saveTraining(addPartnerTip(loadTraining(), today, turn, 2));
    };
    expect(allowed('5:14')).toBe(true);
    show('5:14');
    // 重新渲染、暂停再进、开发模式下 effect 跑两次：同一回合都不再多记。
    show('5:14');
    saveTraining(addPartnerTip(loadTraining(), day, '5:14', 2));
    expect(loadTraining().partnerTips).toEqual({ date: day, turns: ['5:14'] });
    show('5:22');
    expect(loadTraining().partnerTips.turns).toEqual(['5:14', '5:22']);
    expect(allowed('5:30')).toBe(false);
    show('5:30');
    saveTraining(addPartnerTip(loadTraining(), day, '5:30', 2));
    expect(loadTraining().partnerTips.turns).toEqual(['5:14', '5:22']);
    expect(allowed('5:22')).toBe(true);
    expect(allowed('5:30', '2026-12-14')).toBe(true);
    show('5:30', '2026-12-14');
    expect(loadTraining().partnerTips).toEqual({ date: '2026-12-14', turns: ['5:30'] });
    saveTraining({ ...loadTraining(), partnerTips: { date: '2026-12-14', count: 1 } as never });
    expect(allowed('5:40', '2026-12-14')).toBe(true);
    show('5:40', '2026-12-14');
    expect(loadTraining().partnerTips).toEqual({ date: '2026-12-14', turns: ['5:40'] });
  });

  it('clears the current envelope and any Manus-era keys together', () => {
    values.set(DATA_KEY, '{}');
    values.set('guandan_stats_v1', '{}');
    values.set('guandan_progress_v1', '{}');
    values.set('guandan_drafts_v1', '{}');
    clearTrainingData();
    expect(values.size).toBe(0);
  });
});

describe('confirmed unlock and mastery policy', () => {
  it('unlocks the next revised memory level only after all four revised questions pass', () => {
    for (const id of ['m1-v2', 'm2-v2', 'm3-v2']) updateProblemProgress(id, 'memory', true, 'mem-1-v2');
    expect(loadProgress().levels['mem-2-v2']).toBeUndefined();
    updateProblemProgress('m4-v2', 'memory', true, 'mem-1-v2');
    expect(loadProgress().levels['mem-2-v2'].status).toBe('available');
  });

  it('keeps the next level locked until every problem in the current level has passed once', () => {
    updateProblemProgress('a1-v2', 'arrange', true, 'arr-1-v2');
    expect(loadProgress().levels['arr-1-v2'].status).toBe('available');
    expect(loadProgress().levels['arr-2-v2']).toBeUndefined();

    updateProblemProgress('a2-v2', 'arrange', true, 'arr-1-v2');
    expect(loadProgress().levels['arr-2-v2']).toBeUndefined();

    updateProblemProgress('a3-v2', 'arrange', true, 'arr-1-v2');
    expect(loadProgress().levels['arr-1-v2'].status).toBe('passed');
    expect(loadProgress().levels['arr-2-v2'].status).toBe('available');
  });

  it('marks an individual problem mastered only after three consecutive correct answers', () => {
    updateProblemProgress('a1-v2', 'arrange', true, 'arr-1-v2');
    expect(loadProgress().problemMap['a1-v2'].status).toBe('passed');
    updateProblemProgress('a1-v2', 'arrange', true, 'arr-1-v2');
    expect(loadProgress().problemMap['a1-v2'].status).toBe('passed');
    updateProblemProgress('a1-v2', 'arrange', true, 'arr-1-v2');
    expect(loadProgress().problemMap['a1-v2'].status).toBe('mastered');
    expect(loadProgress().levels['arr-1-v2'].status).toBe('available');
  });

  it('does not reset an earned level unlock after later review errors', () => {
    for (const id of ['a1-v2', 'a2-v2', 'a3-v2']) updateProblemProgress(id, 'arrange', true, 'arr-1-v2');
    expect(loadProgress().levels['arr-2-v2'].status).toBe('available');
    updateProblemProgress('a1-v2', 'arrange', false, 'arr-1-v2');
    expect(loadProgress().levels['arr-2-v2'].status).toBe('available');
  });

  it('counts consecutive activity by the local calendar day across midnight', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 30, 23, 59));
    recordAttempt({ id: 'before-midnight', type: 'arrange', problemId: 'a1', correct: true, timestamp: Date.now(), timeSpent: 10 });
    expect(loadStats().lastActiveDate).toBe('2026-06-30');

    vi.setSystemTime(new Date(2026, 6, 1, 0, 1));
    recordAttempt({ id: 'after-midnight', type: 'arrange', problemId: 'a2', correct: true, timestamp: Date.now(), timeSpent: 8 });
    expect(loadStats().lastActiveDate).toBe('2026-07-01');
    expect(loadStats().streakDays).toBe(2);
  });

  it('counts mastered problems as passed and stays compatible with older saves where passedCount excluded mastered', () => {
    for (const id of ['a1-v2', 'a2-v2', 'a3-v2']) {
      updateProblemProgress(id, 'arrange', true, 'arr-1-v2');
      updateProblemProgress(id, 'arrange', true, 'arr-1-v2');
      updateProblemProgress(id, 'arrange', true, 'arr-1-v2');
    }
    const progress = loadProgress();
    expect(progress.levels['arr-1-v2']).toEqual({ status: 'mastered', passedCount: 3, masteredCount: 3 });
    expect(getLevelCounts('arr-1-v2', progress)).toEqual({ passed: 3, mastered: 3, total: 3 });

    // 旧存档中 passedCount 曾把 mastered 扣掉变成 0，读取展示时应自动兜底为 3/3
    const legacy = {
      levels: { 'arr-1-v2': { status: 'mastered' as const, passedCount: 0, masteredCount: 3 } },
      problemMap: {},
    };
    expect(getLevelCounts('arr-1-v2', legacy)).toEqual({ passed: 3, mastered: 3, total: 3 });
  });

  it('does not crash when localStorage.setItem throws QuotaExceededError, and throws a friendly error on import', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => { throw new Error('QuotaExceededError'); },
      removeItem: () => { throw new Error('SecurityError'); },
    });
    expect(() => saveTraining(defaultTrainingData())).not.toThrow();
    expect(() => clearTrainingData()).not.toThrow();
    expect(() => replaceStoredData({
      schemaVersion: SCHEMA_VERSION,
      savedAt: 1,
      stats: loadStats(),
      progress: loadProgress(),
      drafts: {},
      training: defaultTrainingData(),
    })).toThrow('存储空间不足');
  });

  it('persists custom handGroups by key & seed and stays compatible with legacy saves missing handGroups', () => {
    const legacyTraining = { ...defaultTrainingData() } as Record<string, unknown>;
    delete legacyTraining.handGroups;
    values.set(DATA_KEY, JSON.stringify({
      schemaVersion: SCHEMA_VERSION,
      savedAt: 1,
      stats: loadStats(),
      progress: loadProgress(),
      drafts: {},
      training: legacyTraining,
    }));
    expect(loadTraining().handGroups).toEqual({});
    expect(loadHandGroups('free', 42)).toEqual([]);

    saveHandGroups('free', 42, [['h8-1', 's8-1']]);
    expect(loadHandGroups('free', 42)).toEqual([['h8-1', 's8-1']]);
    expect(loadHandGroups('free', 99)).toEqual([]);

    saveHandGroups('free', 42, []);
    expect(loadTraining().handGroups.free).toBeUndefined();
  });

  it('stays compatible with full legacy saves lacking lastBackupAt and recentMs, and records backup time + table streak', () => {
    const legacyTraining = {
      ...defaultTrainingData(),
      abilities: {
        wild: { attempts: 10, correct: 7, totalMs: 60000, recent: [1, 1, 0, 1, 1, 0, 1, 1, 0, 1] },
      },
    };
    values.set(DATA_KEY, JSON.stringify({
      schemaVersion: SCHEMA_VERSION,
      savedAt: 1,
      stats: { ...loadStats(), lastActiveDate: '2026-12-15', streakDays: 3 },
      progress: loadProgress(),
      drafts: {},
      training: legacyTraining,
    }));

    const loaded = loadTraining();
    expect(loaded.lastBackupAt).toBeUndefined();
    expect(loaded.abilities.wild?.recentMs).toBeUndefined();

    recordBackupTime(1700000000000);
    expect(loadTraining().lastBackupAt).toBe(1700000000000);

    const updatedStats = applyActiveToday(loadStats(), new Date(2026, 11, 16, 14, 0));
    expect(updatedStats.streakDays).toBe(4);
    expect(updatedStats.lastActiveDate).toBe('2026-12-16');
    expect(updatedStats.totalAttempts).toBe(0);
  });
});
