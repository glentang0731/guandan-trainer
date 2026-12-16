import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportBackup, importBackup, parseBackup } from './backup';
import { planSession, recordItemResult } from './dailyTraining';
import { LESSON_ORDER, lessonRevision } from '@/data/lessons';
import {
  clearTrainingData,
  DATA_KEY,
  defaultTrainingData,
  getDefaultProgress,
  loadProgress,
  loadStats,
  loadTraining,
  recordAttempt,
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
afterEach(() => vi.unstubAllGlobals());

const NOW = new Date(2026, 11, 8, 20).getTime();

/** 练过一阵子的本机数据：学过课、答过题（有错题）、做过入门理牌、今天的训练做到一半、有没打完的牌局。 */
function practise(): void {
  updateProblemProgress('a1-v2', 'arrange', true, 'arr-1-v2');
  recordAttempt({ id: 'r1', type: 'arrange', problemId: 'a1-v2', correct: true, timestamp: NOW, timeSpent: 40 });
  let data = planSession(defaultTrainingData(), { date: '2026-12-08', short: false, seedBase: 3, now: NOW, progress: getDefaultProgress() });
  for (let i = 0; i < 12; i += 1) data = recordItemResult(data, { correct: i < 5 ? null : i % 3 !== 0, ms: 6000 }, NOW);
  saveTraining({ ...data, tables: { free: { seed: 77, state: { step: 1 } as never } }, tableStats: { games: 3, wins: 1 }, tableQuiz: false, sayingTips: false, partnerTips: { date: '2026-12-08', turns: ['77:14', '77:30'] } });
}

describe('备份：导出、导入、清空', () => {
  it('导出 → 清空 → 导入后，本机数据与导出前一字不差', () => {
    practise();
    const before = { raw: values.get(DATA_KEY), training: loadTraining(), stats: loadStats(), progress: loadProgress() };
    expect(before.training.reviewQueue.length).toBeGreaterThan(0);
    expect(Object.keys(before.training.daily)).toEqual(['2026-12-08']);
    const { fileName, text } = exportBackup(NOW);
    expect(fileName).toBe('掼蛋训练器备份-2026-12-08.json');

    clearTrainingData();
    expect(values.size).toBe(0);
    expect(loadTraining()).toEqual(defaultTrainingData());

    const parsed = parseBackup(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.summary).toEqual({ exportedAt: NOW, answered: 1, lessons: 5, streakDays: 1, lastActiveDate: expect.any(String) });
    importBackup(parsed.data);
    expect(values.get(DATA_KEY)).toBe(before.raw);
    expect(loadTraining()).toEqual(before.training);
    expect(loadStats()).toEqual(before.stats);
    expect(loadProgress()).toEqual(before.progress);
  });

  it('学过口诀课、答过口诀题的数据导出再导入后一字不差', () => {
    let data = planSession({ ...defaultTrainingData(), sessionCount: 10, lessonsDone: [...LESSON_ORDER] }, { date: '2026-12-08', short: false, seedBase: 8, now: NOW, progress: getDefaultProgress() });
    const sayingIndex = data.session!.items.findIndex(({ item }) => item.type === 'quiz' && item.kind === 'saying');
    expect(sayingIndex).toBeGreaterThanOrEqual(0);
    for (let i = 0; i <= sayingIndex; i += 1) data = recordItemResult(data, { correct: i === sayingIndex ? false : true, ms: 5000 }, NOW);
    saveTraining(data);
    expect(loadTraining().reviewQueue.some((ref) => ref.kind === 'saying')).toBe(true);
    expect(loadTraining().abilities.saying).toBeTruthy();
    const raw = values.get(DATA_KEY);
    const { text } = exportBackup(NOW);
    clearTrainingData();
    const parsed = parseBackup(text);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) importBackup(parsed.data);
    expect(values.get(DATA_KEY)).toBe(raw);
  });

  it('学过配合短课、答错过配合判断题的数据导出再导入后一字不差', () => {
    let data = planSession({ ...defaultTrainingData(), sessionCount: 10, lessonsDone: [...LESSON_ORDER] }, { date: '2026-12-08', short: false, seedBase: 8, now: NOW, progress: getDefaultProgress() });
    const index = data.session!.items.findIndex(({ item }) => item.type === 'quiz' && item.kind === 'teamplay');
    expect(index).toBeGreaterThanOrEqual(0);
    for (let i = 0; i <= index; i += 1) data = recordItemResult(data, { correct: i !== index, ms: 5000 }, NOW);
    saveTraining(data);
    expect(loadTraining().reviewQueue.some((ref) => ref.kind === 'teamplay')).toBe(true);
    expect(loadTraining().lessonsDone).toEqual(expect.arrayContaining(['teamGive', 'teamBlock']));
    expect(loadTraining().lessonRevisions, '补过新页的课版本也一起导出').toMatchObject({ teamGive: lessonRevision('teamGive') });
    expect(loadTraining().session!.items[0].item, '补课项也一起导出').toEqual({ type: 'lesson', lessonId: 'teamGive', fromRevision: 1 });
    const raw = values.get(DATA_KEY);
    const { text } = exportBackup(NOW);
    clearTrainingData();
    const parsed = parseBackup(text);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) importBackup(parsed.data);
    expect(values.get(DATA_KEY)).toBe(raw);
  });

  it('什么都没练过也能导出，导入后仍是空白', () => {
    const parsed = parseBackup(exportBackup(NOW).text);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) importBackup(parsed.data);
    expect(loadTraining()).toEqual(defaultTrainingData());
    expect(loadStats().totalAttempts).toBe(0);
  });

  it('坏文件、别的文件、被改坏的备份都被拒绝，本机数据不变', () => {
    practise();
    const raw = values.get(DATA_KEY);
    const good = JSON.parse(exportBackup(NOW).text);
    const edit = (change: (file: typeof good) => void) => {
      const copy = structuredClone(good);
      change(copy);
      return JSON.stringify(copy);
    };
    const cases: Array<[string, string, string]> = [
      ['空文件', '', '打不开'],
      ['不是 JSON', 'hello', '打不开'],
      ['别的 JSON', '{"a":1}', '不是掼蛋训练器导出的备份'],
      ['别的应用', edit((file) => { file.app = 'other'; }), '不是掼蛋训练器导出的备份'],
      ['更新版本', edit((file) => { file.data.schemaVersion = SCHEMA_VERSION + 1; }), '更新版本'],
      ['版本号不对', edit((file) => { file.data.schemaVersion = 'x'; }), '不是掼蛋训练器导出的备份'],
      ['缺导出时间', edit((file) => { delete file.exportedAt; }), '导出时间'],
      ['缺答题统计', edit((file) => { delete file.data.stats; }), '答题统计'],
      ['统计不是数字', edit((file) => { file.data.stats.totalAttempts = '9'; }), '答题统计'],
      ['关卡进度坏了', edit((file) => { file.data.progress.problemMap['a1-v2'] = 3; }), '关卡进度'],
      ['缺训练记录', edit((file) => { delete file.data.training; }), '训练记录'],
      ['不认识的短课', edit((file) => { file.data.training.lessonsDone.push('magic'); }), '已学短课'],
      ['短课版本不是整数', edit((file) => { file.data.training.lessonRevisions = { teamBlock: 1.5 }; }), '短课版本'],
      ['短课版本是 0', edit((file) => { file.data.training.lessonRevisions = { teamBlock: 0 }; }), '短课版本'],
      ['短课版本比现有的还新', edit((file) => { file.data.training.lessonRevisions = { teamGive: 99 }; }), '短课版本'],
      ['短课版本记了不认识的课', edit((file) => { file.data.training.lessonRevisions = { magic: 2 }; }), '短课版本'],
      ['只有一版的课排了补课', edit((file) => { file.data.training.session.items[0].item = { type: 'lesson', lessonId: 'power', fromRevision: 1 }; }), '今天的训练'],
      ['补课从 0 版起', edit((file) => { file.data.training.session.items[0].item = { type: 'lesson', lessonId: 'teamGive', fromRevision: 0 }; }), '今天的训练'],
      ['补课从现有版本起（没有可补的）', edit((file) => { file.data.training.session.items[0].item = { type: 'lesson', lessonId: 'teamGive', fromRevision: lessonRevision('teamGive') }; }), '今天的训练'],
      ['正确记录不是 0/1', edit((file) => { Object.values(file.data.training.abilities as Record<string, { recent: number[] }>)[0].recent.push(2); }), '各项能力'],
      ['不认识的能力', edit((file) => { file.data.training.abilities.flying = { attempts: 1, correct: 1, totalMs: 1, recent: [1] }; }), '各项能力'],
      ['错题题型不对', edit((file) => { file.data.training.reviewQueue[0].kind = 'x'; }), '错题复习'],
      ['错题日期不对', edit((file) => { file.data.training.reviewQueue[0].due = '明天'; }), '错题复习'],
      ['训练进度超出', edit((file) => { file.data.training.session.index = 999; }), '今天的训练'],
      ['训练题目不对', edit((file) => { file.data.training.session.items[6].item = { type: 'quiz', kind: 'x', seed: 1 }; }), '今天的训练'],
      ['结果少了', edit((file) => { file.data.training.session.results.pop(); }), '今天的训练'],
      ['牌局坏了', edit((file) => { file.data.training.tables.free = 5; }), '没打完的牌局'],
      ['牌局状态坏了', edit((file) => { file.data.training.tables.free = { seed: 77, state: 123 }; }), '没打完的牌局'],
      ['开关不是真假', edit((file) => { file.data.training.tableQuiz = 'yes'; }), '随堂提问开关'],
      ['口诀开关不是真假', edit((file) => { file.data.training.sayingTips = 1; }), '口诀提醒开关'],
      ['口诀提醒次数日期不对', edit((file) => { file.data.training.partnerTips = { date: '12/08', turns: [] }; }), '口诀提醒次数'],
      ['口诀提醒回合不是字符串', edit((file) => { file.data.training.partnerTips = { date: '2026-12-08', turns: [14] }; }), '口诀提醒次数'],
      ['每天记录日期不对', edit((file) => { file.data.training.daily['12/08'] = {}; }), '每天的记录'],
      ['自定义理牌分组坏了', edit((file) => { file.data.training.handGroups = { free: { seed: 1, groups: [123] } }; }), '牌桌自定义理牌'],
      ['上次备份时间不对', edit((file) => { file.data.training.lastBackupAt = -5; }), '上次备份时间'],
      ['近 20 题用时坏了', edit((file) => { file.data.training.abilities.identify.recentMs = ['bad']; }), '各项能力'],
    ];
    for (const [name, text, reason] of cases) {
      const parsed = parseBackup(text);
      expect(parsed.ok, name).toBe(false);
      if (!parsed.ok) expect(parsed.reason, name).toContain(reason);
      expect(values.get(DATA_KEY), name).toBe(raw);
    }

    // 未来新版本新增短课或提高短课版本时，提示“更新版本”而非仅报“损坏”
    const newerLesson = parseBackup(edit((file) => { file.data.training.lessonsDone.push('futureLesson'); }));
    expect(newerLesson.ok).toBe(false);
    if (!newerLesson.ok) expect(newerLesson.reason).toContain('更新版本');
    const newerRev = parseBackup(edit((file) => { file.data.training.lessonRevisions = { teamGive: 99 }; }));
    expect(newerRev.ok).toBe(false);
    if (!newerRev.ok) expect(newerRev.reason).toContain('更新版本');
  });

  it('文件只传了一半（从任何位置截断）都会被拒绝', () => {
    practise();
    const { text } = exportBackup(NOW);
    for (let cut = 0; cut < text.length; cut += 53) expect(parseBackup(text.slice(0, cut)).ok).toBe(false);
  });

  it('早先版本导出的备份也能导入，缺的项补默认值', () => {
    const older = { app: 'guandan-trainer', exportedAt: 1, data: { schemaVersion: 2, savedAt: 1, stats: { totalAttempts: 4, streakDays: 2 }, progress: { levels: {}, problemMap: {} }, training: { lessonsDone: ['power'], sessionCount: 2 } } };
    const parsed = parseBackup(JSON.stringify(older));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) importBackup(parsed.data);
    expect(loadTraining()).toEqual({ ...defaultTrainingData(), lessonsDone: ['power'], sessionCount: 2 });
    expect(loadStats().totalAttempts).toBe(4);

    const schema1 = { app: 'guandan-trainer', exportedAt: 1, data: { schemaVersion: 1, savedAt: 1, stats: { totalAttempts: 7 }, progress: { levels: {}, problemMap: {} }, drafts: {} } };
    const parsed1 = parseBackup(JSON.stringify(schema1));
    expect(parsed1.ok).toBe(true);
    if (parsed1.ok) importBackup(parsed1.data);
    expect(loadStats().totalAttempts).toBe(7);
    expect(loadTraining()).toEqual(defaultTrainingData());

    // 带 recentMs 和 lastBackupAt 的新字段导出导入往返
    const withNewFields = {
      app: 'guandan-trainer',
      exportedAt: 1700000000000,
      data: {
        schemaVersion: 2,
        savedAt: 1700000000000,
        stats: { totalAttempts: 5, streakDays: 2 },
        progress: { levels: {}, problemMap: {} },
        training: {
          ...defaultTrainingData(),
          lastBackupAt: 1700000000000,
          abilities: { wild: { attempts: 2, correct: 1, totalMs: 9000, recent: [1, 0], recentMs: [4000, 5000] } },
        },
      },
    };
    const parsedNew = parseBackup(JSON.stringify(withNewFields));
    expect(parsedNew.ok).toBe(true);
    if (parsedNew.ok) importBackup(parsedNew.data);
    expect(loadTraining().lastBackupAt).toBe(1700000000000);
    expect(loadTraining().abilities.wild?.recentMs).toEqual([4000, 5000]);
  });
});
