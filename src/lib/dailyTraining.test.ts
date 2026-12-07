import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateQuiz, quizSignature } from '@/domain/quiz';
import type { TrainingData } from '@/types/training';
import { LESSON_ORDER } from '@/data/lessons';
import { abilityOf, countedMs, planSession, recordItemResult, segmentProgress, summarizeSession, tierFor, unlockedKinds } from './dailyTraining';
import { defaultTrainingData, getDefaultProgress, LEVEL_CONFIGS, loadTraining, saveTraining } from './storage';

const progress = getDefaultProgress();
const plan = (data: TrainingData, seedBase: number, short = false) =>
  planSession(data, { date: '2026-11-30', short, seedBase, now: 1000, progress });

function finish(data: TrainingData, answer: (index: number) => boolean = () => true): TrainingData {
  let next = data;
  while (next.session && next.session.index < next.session.items.length) {
    const { item } = next.session.items[next.session.index];
    next = recordItemResult(next, { correct: item.type === 'lesson' ? null : answer(next.session.index), ms: 4000 }, 2000);
  }
  return next;
}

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

describe('每日训练排课', () => {
  it('第一节课：先上 5 节短课，再热身 16 题、入门理牌 1 题 + 随机理牌 1 手、实战（找能压的牌 2 题 + 教练牌 1 副）', () => {
    const session = plan(defaultTrainingData(), 1).session!;
    expect(segmentProgress(session)).toEqual([
      { segment: 'lesson', done: 0, total: 5 },
      { segment: 'warmup', done: 0, total: 16 },
      { segment: 'special', done: 0, total: 2 },
      { segment: 'practice', done: 0, total: 3 },
    ]);
    expect(session.items.at(-1)!.item.type).toBe('table');
    const kinds = new Set(session.items.flatMap(({ item }) => (item.type === 'quiz' ? [item.kind] : [])));
    expect([...kinds].sort()).toEqual(['beat', 'compare', 'find', 'identify']);
    expect(session.items.filter(({ item }) => item.type === 'arrange')).toHaveLength(1);
    expect(session.items.filter(({ item }) => item.type === 'randomArrange')).toHaveLength(1);
  });

  it('学完原来 6 节课的人：下一节课是“进贡、还贡、抗贡”，学完才出进贡还贡题；两节整局课都学完，热身里两类整局题都会出', () => {
    const six = { ...defaultTrainingData(), sessionCount: 3, lessonsDone: ['power', 'basic', 'sequence', 'bombs', 'follow', 'wild'] } as TrainingData;
    const kindsOf = (data: TrainingData) => new Set(data.session!.items.flatMap(({ item }) => (item.type === 'quiz' ? [item.kind] : [])));
    const first = plan(six, 5);
    expect(first.session!.items[0].item).toEqual({ type: 'lesson', lessonId: 'tribute' });
    expect(kindsOf(first).has('tribute')).toBe(true);
    expect(kindsOf(first).has('upgrade')).toBe(false);
    const both = plan({ ...six, lessonsDone: [...six.lessonsDone, 'tribute', 'upgrade'] }, 6);
    expect(both.session!.items.some(({ item }) => item.type === 'lesson')).toBe(false);
    expect(kindsOf(both).has('tribute') && kindsOf(both).has('upgrade')).toBe(true);
    expect(unlockedKinds(['power'])).not.toContain('tribute');
  });

  it('入门理牌题都通过后，理牌日改为 2 手随机牌，难度跟着理牌正确率走', () => {
    const passedAll = getDefaultProgress();
    for (const level of LEVEL_CONFIGS.filter((item) => item.type === 'arrange')) {
      for (const id of level.problemIds) {
        passedAll.problemMap[id] = { problemId: id, type: 'arrange', status: 'passed', attempts: 1, correctStreak: 1, lastCorrectAt: 1, lastAttemptAt: 1 };
      }
    }
    const stats = { attempts: 10, correct: 10, totalMs: 0, recent: Array(10).fill(1) };
    const data = { ...defaultTrainingData(), abilities: { arrange: stats } };
    const session = planSession(data, { date: '2026-12-02', short: false, seedBase: 9, now: 0, progress: passedAll }).session!;
    const special = session.items.filter(({ segment }) => segment === 'special').map(({ item }) => item);
    expect(special.map((item) => item.type)).toEqual(['randomArrange', 'randomArrange']);
    expect(special.every((item) => item.type === 'randomArrange' && item.tier === 2)).toBe(true);
    expect(new Set(special.map((item) => (item.type === 'randomArrange' ? item.seed : 0))).size).toBe(2);
  });

  it('每类题在对应短课学完之后才出现', () => {
    expect(unlockedKinds([])).toEqual([]);
    expect(unlockedKinds(['basic', 'sequence', 'bombs'])).toEqual(['identify']);
    const second = plan(finish(plan(defaultTrainingData(), 1)), 2);
    const lessons = second.session!.items.filter(({ item }) => item.type === 'lesson');
    expect(lessons).toEqual([{ segment: 'lesson', item: { type: 'lesson', lessonId: 'wild' } }]);
    expect(second.session!.items.some(({ item }) => item.type === 'quiz' && item.kind === 'wild')).toBe(true);
    const special = second.session!.items.filter(({ segment }) => segment === 'special').map(({ item }) => item.type);
    expect(special).toEqual(['memory', 'replay']);
  });

  it('记牌日：入门记牌题没通过完时先出 1 道，其余是看回放答题；都通过后全是回放题，难度跟着记牌正确率走', () => {
    const memoryDay = { ...defaultTrainingData(), sessionCount: 1, lessonsDone: [...LESSON_ORDER] };
    const passedAll = getDefaultProgress();
    for (const level of LEVEL_CONFIGS.filter((item) => item.type === 'memory')) {
      for (const id of level.problemIds) {
        passedAll.problemMap[id] = { problemId: id, type: 'memory', status: 'passed', attempts: 1, correctStreak: 1, lastCorrectAt: 1, lastAttemptAt: 1 };
      }
    }
    const stats = { attempts: 10, correct: 10, totalMs: 0, recent: Array(10).fill(1) };
    const data = { ...memoryDay, abilities: { memory: stats } };
    const special = planSession(data, { date: '2026-12-08', short: false, seedBase: 4, now: 0, progress: passedAll }).session!
      .items.filter(({ segment }) => segment === 'special').map(({ item }) => item);
    expect(special.map((item) => item.type)).toEqual(['replay', 'replay']);
    expect(special.every((item) => item.type === 'replay' && item.tier === 2)).toBe(true);
    expect(new Set(special.map((item) => (item.type === 'replay' ? item.seed : 0))).size).toBe(2);
    const short = planSession(memoryDay, { date: '2026-12-08', short: true, seedBase: 4, now: 0, progress }).session!
      .items.filter(({ segment }) => segment === 'special').map(({ item }) => item.type);
    expect(short).toEqual(['memory']);
    expect(abilityOf({ type: 'replay', seed: 1, tier: 1 })).toBe('memory');
  });

  it('连续开三节课，题目不重复', () => {
    let data = defaultTrainingData();
    const signatures: string[] = [];
    for (let day = 0; day < 3; day += 1) {
      data = plan(data, 100 + day);
      for (const { item } of data.session!.items) {
        if (item.type === 'quiz') signatures.push(quizSignature(generateQuiz(item.kind, item.seed, item.tier)));
      }
      data = finish(data);
    }
    expect(signatures.length).toBeGreaterThan(50);
    expect(new Set(signatures).size).toBe(signatures.length);
  });

  it('教练牌一副记入牌桌战绩，不算进答题正确率；小结里单列', () => {
    let data = plan(defaultTrainingData(), 11);
    data = finish(data, (index) => data.session!.items[index].item.type !== 'table');
    expect(data.tableStats).toEqual({ games: 1, wins: 0 });
    const summary = summarizeSession(data.session!, data.lessonsDone);
    expect(summary.tables).toEqual({ played: 1, won: 0 });
    expect(summary.answered).toBe(data.session!.items.filter(({ item }) => item.type !== 'lesson' && item.type !== 'table').length);
    expect(countedMs({ type: 'table', seed: 1 }, 9 * 60_000)).toBe(9 * 60_000);
    expect(countedMs({ type: 'quiz', kind: 'beat', seed: 1 }, 9 * 60_000)).toBe(120_000);
  });

  it('只练 10 分钟：热身 10 题加一个专项，没有实战练习', () => {
    const data = finish(plan(defaultTrainingData(), 1));
    const segments = segmentProgress(plan(data, 2, true).session!).map((item) => [item.segment, item.total]);
    expect(segments).toEqual([['lesson', 1], ['warmup', 10], ['special', 1]]);
  });

  it('答错的题下一节课优先复习；复习答对后移出复习队列', () => {
    let data = plan(defaultTrainingData(), 1);
    const firstQuiz = data.session!.items.findIndex(({ item }) => item.type === 'quiz');
    data = finish(data, (index) => index !== firstQuiz);
    const wrong = data.session!.items[firstQuiz].item;
    expect(data.reviewQueue).toEqual([{ kind: (wrong as { kind: string }).kind, seed: (wrong as { seed: number }).seed, tier: 1 }]);
    data = plan(data, 2);
    const firstWarmup = data.session!.items.find(({ segment }) => segment === 'warmup')!.item;
    expect(firstWarmup).toEqual({ ...wrong, review: true });
    data = finish(data);
    expect(data.reviewQueue).toEqual([]);
  });

  it('中途关掉再打开，从断开的那一题继续，题目一模一样', () => {
    let data = plan(defaultTrainingData(), 7);
    for (let i = 0; i < 8; i += 1) data = recordItemResult(data, { correct: i < 5 ? null : true, ms: 3000 }, 5000);
    saveTraining(data);
    const reopened = loadTraining();
    expect(reopened.session!.index).toBe(8);
    const before = data.session!.items[8].item;
    const after = reopened.session!.items[8].item;
    expect(after).toEqual(before);
    if (after.type === 'quiz' && before.type === 'quiz') {
      expect(generateQuiz(after.kind, after.seed)).toEqual(generateQuiz(before.kind, before.seed));
    }
    expect(reopened.lessonsDone).toHaveLength(5);
  });

  it('薄弱的题型在下一节热身里加量，小结指出最弱项', () => {
    let data = plan(defaultTrainingData(), 3);
    data = finish(data, (index) => {
      const { item } = data.session!.items[index];
      return !(item.type === 'quiz' && item.kind === 'compare');
    });
    const summary = summarizeSession(data.session!, data.lessonsDone);
    expect(summary.weakest?.key).toBe('compare');
    expect(summary.tomorrow).toContain('比大小');
    expect(summary.lessons).toHaveLength(5);
    const next = plan({ ...data, reviewQueue: [] }, 4).session!;
    const warmup = next.items.filter(({ segment }) => segment === 'warmup').map(({ item }) => (item.type === 'quiz' ? item.kind : ''));
    const compareCount = warmup.filter((kind) => kind === 'compare').length;
    expect(compareCount).toBeGreaterThan(warmup.filter((kind) => kind === 'identify').length);
  });

  it('答得稳的题型自动升难度，答错多了再降回来；复习题保留原来的难度', () => {
    const stats = (recent: number[]) => ({ attempts: recent.length, correct: recent.filter(Boolean).length, totalMs: 0, recent });
    expect(tierFor(undefined)).toBe(1);
    expect(tierFor(stats([1, 1, 1, 1, 1, 1, 1]))).toBe(1);
    expect(tierFor(stats([1, 1, 1, 1, 1, 1, 0, 1]))).toBe(2);
    expect(tierFor(stats(Array(15).fill(1)))).toBe(3);
    expect(tierFor(stats([...Array(15).fill(1), 0, 0, 0, 0, 0]))).toBe(2);
    expect(tierFor(stats([...Array(14).fill(1), 0, 0, 0, 0, 0, 0]))).toBe(1);

    let data = plan(defaultTrainingData(), 5);
    data = finish(data, (index) => {
      const { item } = data.session!.items[index];
      return item.type !== 'quiz' || item.kind === 'identify';
    });
    data = { ...data, abilities: { ...data.abilities, identify: stats(Array(20).fill(1)) } };
    const next = plan(data, 6).session!;
    const quizzes = next.items.flatMap(({ item }) => (item.type === 'quiz' ? [item] : []));
    expect(quizzes.filter((item) => item.kind === 'identify' && !item.review).every((item) => item.tier === 3)).toBe(true);
    expect(quizzes.filter((item) => item.kind === 'compare' && !item.review).every((item) => item.tier === 1)).toBe(true);
    const reviews = quizzes.filter((item) => item.review);
    expect(reviews.length).toBeGreaterThan(0);
    for (const review of reviews) {
      const original = data.reviewQueue.find((ref) => ref.kind === review.kind && ref.seed === review.seed)!;
      expect(review.tier).toBe(original.tier);
    }
  });
});
