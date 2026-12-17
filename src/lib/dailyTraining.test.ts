import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateQuiz, quizSignature } from '@/domain/quiz';
import { generateTeamplayQuiz, teamplayBandOf, teamplayCategoryOf } from '@/domain/teamplayQuiz';
import { TEAMPLAY_CATEGORY_LESSON, TEAMPLAY_CATEGORY_SINCE } from '@/domain/teamplay';
import type { TeamplayCategory } from '@/domain/teamplay';
import type { AbilityKey, SessionItem, TrainingData } from '@/types/training';
import { LESSON_ORDER, lessonPages, lessonRevision } from '@/data/lessons';
import type { LessonId } from '@/data/lessons';
import {
  abilityOf,
  addDailyResult,
  addDays,
  applyQuizPracticeResult,
  countedMs,
  isGraduated,
  isWeak,
  learnedAt,
  lessonUpdates,
  pickTeamplaySeedForCategory,
  withLessonDone,
  planSession,
  quizLessonsDone,
  recentAverageMs,
  recordItemResult,
  recordPracticeResult,
  reviewQueueCounts,
  segmentProgress,
  shouldRemindBackup,
  summarizeSession,
  supplementFrom,
  tierFor,
  unlockedKinds,
  updateReviewQueue,
} from './dailyTraining';
import { defaultTrainingData, getDefaultProgress, LEVEL_CONFIGS, loadTraining, saveTraining } from './storage';

const progress = getDefaultProgress();
const plan = (data: TrainingData, seedBase: number, short = false) =>
  planSession(data, { date: '2026-11-30', short, seedBase, now: 1000, progress });

/** 按现在的课程版本学完这些课。 */
const learnedNow = (ids: readonly LessonId[]): TrainingData => ids.reduce((data, id) => withLessonDone(data, id), defaultTrainingData());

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
  it('第一节课：先上 5 节短课，再热身（已解锁 3 类各 2 题）、入门理牌 1 题 + 随机理牌 1 手、实战（找能压的牌 2 题 + 教练牌 1 副）', () => {
    const session = plan(defaultTrainingData(), 1).session!;
    expect(segmentProgress(session)).toEqual([
      { segment: 'lesson', done: 0, total: 5 },
      { segment: 'warmup', done: 0, total: 6 },
      { segment: 'special', done: 0, total: 2 },
      { segment: 'practice', done: 0, total: 3 },
    ]);
    expect(session.items.at(-1)!.item.type).toBe('table');
    const kinds = new Set(session.items.flatMap(({ item }) => (item.type === 'quiz' ? [item.kind] : [])));
    expect([...kinds].sort()).toEqual(['beat', 'compare', 'find', 'identify']);
    expect(session.items.filter(({ item }) => item.type === 'arrange')).toHaveLength(1);
    expect(session.items.filter(({ item }) => item.type === 'randomArrange')).toHaveLength(1);
  });

  it('学完原来 6 节课的人：下一节课是“进贡、还贡、抗贡”，学完才出进贡还贡题；两节整局课都学完，热身里两类整局题都会出，接着排口诀课', () => {
    const six = { ...defaultTrainingData(), sessionCount: 3, lessonsDone: ['power', 'basic', 'sequence', 'bombs', 'follow', 'wild'] } as TrainingData;
    const kindsOf = (data: TrainingData) => new Set(data.session!.items.flatMap(({ item }) => (item.type === 'quiz' ? [item.kind] : [])));
    const first = plan(six, 5);
    expect(first.session!.items[0].item).toEqual({ type: 'lesson', lessonId: 'tribute' });
    expect(kindsOf(first).has('tribute')).toBe(true);
    expect(kindsOf(first).has('upgrade')).toBe(false);
    const both = plan({ ...six, lessonsDone: [...six.lessonsDone, 'tribute', 'upgrade'] }, 6);
    expect(both.session!.items.filter(({ item }) => item.type === 'lesson').map(({ item }) => item)).toEqual([{ type: 'lesson', lessonId: 'sayCount' }]);
    expect(kindsOf(both).has('tribute') && kindsOf(both).has('upgrade')).toBe(true);
    expect(unlockedKinds(['power'])).not.toContain('tribute');
  });

  it('学过的课后来加了页：之后的训练先补新页（只补新页，和新课共用每节 1 节课的名额），补完记到新版，不再重复补', () => {
    const lessonItems = (data: TrainingData) => data.session!.items.filter(({ segment }) => segment === 'lesson').map(({ item }) => item);
    const learned = { ...defaultTrainingData(), sessionCount: 10, lessonsDone: [...LESSON_ORDER] };
    expect(lessonUpdates(learned)).toEqual([{ lessonId: 'teamGive', fromRevision: 1 }, { lessonId: 'teamBlock', fromRevision: 1 }]);
    expect(lessonPages('teamGive', 1).map((page) => page.title)).toEqual(['队友报双，送小对子', '接风后第一手']);
    expect(lessonPages('teamBlock', 1).map((page) => page.title)).toEqual(['下家快出完：顶牌']);
    const first = plan(learned, 40);
    expect(lessonItems(first)).toEqual([{ type: 'lesson', lessonId: 'teamGive', fromRevision: 1 }]);
    const once = finish(first);
    expect(once.lessonRevisions).toEqual({ teamGive: lessonRevision('teamGive') });
    expect(summarizeSession(once.session!, once).lessons[0]).toContain('（补新内容）');
    expect(summarizeSession(once.session!, once).tomorrow).toContain('下一节先补「跟牌：顶牌、拆不拆、还贡」新加的内容');
    const second = plan(once, 41);
    expect(lessonItems(second)).toEqual([{ type: 'lesson', lessonId: 'teamBlock', fromRevision: 1 }]);
    const done = finish(second);
    expect(lessonUpdates(done)).toEqual([]);
    expect(lessonItems(plan(done, 42))).toEqual([]);
  });

  it('补课不让 10 分钟版变长：和新课共用名额，补课优先，新课顺延', () => {
    const missing = LESSON_ORDER.filter((id) => id !== 'sayTeam');
    const data = { ...defaultTrainingData(), sessionCount: 10, lessonsDone: missing };
    const full = plan(data, 43);
    const short = plan(data, 43, true);
    for (const session of [full.session!, short.session!]) {
      expect(session.items.filter(({ segment }) => segment === 'lesson').map(({ item }) => item)).toEqual([{ type: 'lesson', lessonId: 'teamGive', fromRevision: 1 }]);
    }
    expect(segmentProgress(short.session!).filter(({ segment }) => segment !== 'lesson'))
      .toEqual(segmentProgress(plan({ ...data, lessonsDone: [...LESSON_ORDER], lessonRevisions: learnedNow(LESSON_ORDER).lessonRevisions }, 43, true).session!)
        .filter(({ segment }) => segment !== 'lesson'));
    const firstEver = plan({ ...defaultTrainingData(), lessonsDone: ['teamGive', 'teamBlock'] }, 44);
    expect(firstEver.session!.items.filter(({ segment }) => segment === 'lesson').map(({ item }) => item), '第一节先排满 5 节基础课')
      .toEqual(LESSON_ORDER.slice(0, 5).map((lessonId) => ({ type: 'lesson', lessonId })));
    expect(segmentProgress(firstEver.session!).map(({ segment }) => segment)).toContain('practice');
  });

  it('补课分两节上时，顶牌那页没补之前不出顶牌题，补完才出', () => {
    const categoriesOf = (data: TrainingData) => data.session!.items.flatMap(({ item }) =>
      (item.type === 'quiz' && item.kind === 'teamplay' ? [generateTeamplayQuiz(item.seed, item.tier!).category] : []));
    const old = { ...defaultTrainingData(), sessionCount: 10, lessonsDone: [...LESSON_ORDER] };
    const firstCategories = new Set<string>();
    const secondCategories = new Set<string>();
    for (let base = 60; base < 80; base += 1) {
      const first = plan(old, base);
      categoriesOf(first).forEach((category) => firstCategories.add(category));
      categoriesOf(plan(finish(first), base + 100)).forEach((category) => secondCategories.add(category));
    }
    for (const [category, since] of Object.entries(TEAMPLAY_CATEGORY_SINCE) as [TeamplayCategory, number][]) {
      const lesson = TEAMPLAY_CATEGORY_LESSON[category];
      expect(lessonRevision(lesson), `${category} 要的版本短课里有`).toBeGreaterThanOrEqual(since);
      if (since > 1) expect(lessonPages(lesson, since - 1).length, `${category} 在第 ${since} 版有新页`).toBeGreaterThan(0);
    }
    expect(firstCategories.has('block')).toBe(false);
    expect(firstCategories.has('jiefeng')).toBe(true);
    expect(secondCategories.has('block')).toBe(true);
  });

  it('补课排进训练后，在配合判断页先补了：回到训练时不再重播，只补了一部分就从学到的那一版接着补', () => {
    const latestGive = lessonRevision('teamGive');
    expect(supplementFrom({ lessonRevisions: {} }, 'teamGive', 1)).toBe(1);
    expect(supplementFrom({ lessonRevisions: { teamGive: 2 } }, 'teamGive', 1)).toBe(2);
    expect(lessonPages('teamGive', supplementFrom({ lessonRevisions: { teamGive: 2 } }, 'teamGive', 1)).map((page) => page.title)).toEqual(['队友报双，送小对子']);
    expect(lessonPages('teamGive', supplementFrom({ lessonRevisions: { teamGive: latestGive } }, 'teamGive', 1))).toEqual([]);
    expect(supplementFrom({ lessonRevisions: { teamGive: latestGive } }, 'teamGive', undefined)).toBeUndefined();
  });

  it('第一次学一节课就记到现在这一版，不会再补', () => {
    const data = withLessonDone(defaultTrainingData(), 'teamBlock');
    expect(data.lessonRevisions.teamBlock).toBe(lessonRevision('teamBlock'));
    expect(lessonUpdates(data)).toEqual([]);
    expect(lessonRevision('power')).toBe(1);
  });

  it('三节口诀课没学完不出口诀题；学完后热身里出现，答错进复习队列', () => {
    const kindsOf = (data: TrainingData) => data.session!.items.flatMap(({ item }) => (item.type === 'quiz' ? [item.kind] : []));
    const before = LESSON_ORDER.filter((id) => id !== 'sayTeam');
    expect(unlockedKinds(before)).not.toContain('saying');
    const partial = plan({ ...learnedNow(before.filter((id) => id !== 'sayLead')), sessionCount: 9 }, 21);
    expect(partial.session!.items[0].item).toEqual({ type: 'lesson', lessonId: 'sayLead' });
    expect(kindsOf(partial)).not.toContain('saying');
    expect(unlockedKinds([...LESSON_ORDER])).toContain('saying');

    const all = plan({ ...defaultTrainingData(), sessionCount: 10, lessonsDone: [...LESSON_ORDER] }, 22);
    const sayings = all.session!.items.filter(({ segment, item }) => segment === 'warmup' && item.type === 'quiz' && item.kind === 'saying');
    expect(sayings.length).toBeGreaterThan(0);
    const wrong = sayings[0].item as Extract<SessionItem, { type: 'quiz' }>;
    const answered = finish(all, (index) => all.session!.items[index].item !== wrong);
    expect(answered.reviewQueue).toEqual([expect.objectContaining({ kind: 'saying', seed: wrong.seed, tier: 1, step: 1 })]);
    expect(answered.abilities.saying!.attempts).toBe(sayings.length);
  });

  it('配合判断按类别解锁：只学“配合”那节只出队友配合和接风，只学“跟牌”那节只出拆不拆、还贡和顶牌；两节都学完五类都出；答错进复习队列，复习时原样重出', () => {
    const giveCategories = ['teammate', 'jiefeng'];
    const teamplayItems = (data: TrainingData) => data.session!.items.flatMap(({ item }) => (item.type === 'quiz' && item.kind === 'teamplay' ? [item] : []));
    const categories = (data: TrainingData) => new Set(teamplayItems(data).map((item) => generateTeamplayQuiz(item.seed, item.tier!).category));
    const neither = LESSON_ORDER.filter((id) => id !== 'teamBlock' && id !== 'teamGive');
    expect(unlockedKinds(neither)).not.toContain('teamplay');
    expect(unlockedKinds([...neither, 'teamGive'])).toContain('teamplay');
    expect(unlockedKinds([...neither, 'teamBlock'])).toContain('teamplay');

    for (let seed = 0; seed < 60; seed += 1) {
      const isTeammate = giveCategories.includes(teamplayCategoryOf(seed, 1));
      expect(quizLessonsDone('teamplay', seed, 1, learnedAt(learnedNow([...neither, 'teamGive'])))).toBe(isTeammate);
      expect(quizLessonsDone('teamplay', seed, 1, learnedAt(learnedNow([...neither, 'teamBlock'])))).toBe(!isTeammate);
      expect(quizLessonsDone('teamplay', seed, 1, learnedAt(learnedNow(LESSON_ORDER)))).toBe(true);
      const category = teamplayCategoryOf(seed, 1);
      const oldVersion = ['block', 'jiefeng'].includes(category) || teamplayBandOf(seed, 1, category) === 'teammate-gift-pair';
      expect(quizLessonsDone('teamplay', seed, 1, learnedAt({ lessonsDone: [...LESSON_ORDER], lessonRevisions: {} })), '只学过第 1 版不出顶牌、接风与报双送对子').toBe(!oldVersion);
    }

    // 应修 6：队友报双送对子（teamGive 第 3 版）在未补课前绝不提前出现（含固定复现 seedBase=6 及错题复习入口）
    const rev2Data: TrainingData = {
      ...defaultTrainingData(),
      sessionCount: 0,
      lessonsDone: ['teamGive', 'teamBlock'],
      lessonRevisions: { teamGive: 2, teamBlock: 2 },
    };
    expect(quizLessonsDone('teamplay', 2027808458, 1, learnedAt(rev2Data))).toBe(false);
    const shortPlan = planSession(rev2Data, { date: '2026-12-16', short: true, seedBase: 6, now: 1000, progress: getDefaultProgress() });
    for (const { item } of shortPlan.session!.items) {
      if (item.type === 'quiz' && item.kind === 'teamplay') {
        expect(generateTeamplayQuiz(item.seed, item.tier ?? 1).band).not.toBe('teammate-gift-pair');
      }
    }
    // 批量验证第 1、2、3 版与补课后解锁，及未补课旧存档的错题复习不漏出报双题
    const bandsAt = (rev: number) => {
      const learned = learnedAt({ lessonsDone: ['teamGive'], lessonRevisions: { teamGive: rev } });
      const allowed = new Set<string>();
      for (let seed = 0; seed < 120; seed += 1) {
        if (quizLessonsDone('teamplay', seed, 1, learned)) {
          allowed.add(teamplayBandOf(seed, 1));
        }
      }
      return allowed;
    };
    expect(bandsAt(1).has('teammate-hold')).toBe(true);
    expect(bandsAt(1).has('teammate-gift')).toBe(true);
    expect(bandsAt(1).has('jiefeng')).toBe(false);
    expect(bandsAt(1).has('teammate-gift-pair')).toBe(false);
    expect(bandsAt(2).has('jiefeng')).toBe(true);
    expect(bandsAt(2).has('teammate-gift-pair')).toBe(false);
    expect(bandsAt(3).has('teammate-gift-pair')).toBe(true);
    // 未补课旧存档的 reviewQueue 里含报双题种子时，在 sessionCount=0（还没排补课）时不会被排进复习
    const withPairReview: TrainingData = {
      ...rev2Data,
      reviewQueue: [{ kind: 'teamplay', seed: 2027808458, tier: 1, due: '2026-12-16', step: 1 }],
    };
    const revPlan = planSession(withPairReview, { date: '2026-12-16', short: true, seedBase: 6, now: 1000, progress: getDefaultProgress() });
    expect(revPlan.session!.items.some(({ item }) => item.type === 'quiz' && item.kind === 'teamplay' && item.seed === 2027808458)).toBe(false);
    // sessionCount=1 排入 teamGive 补课后，同节里的报双题与复习题即可正常解锁
    const withSupplement = planSession({ ...withPairReview, sessionCount: 1 }, { date: '2026-12-16', short: false, seedBase: 6, now: 1000, progress: getDefaultProgress() });
    expect(withSupplement.session!.items.some(({ item }) => item.type === 'lesson' && item.lessonId === 'teamGive')).toBe(true);
    expect(withSupplement.session!.items.some(({ item }) => item.type === 'quiz' && item.kind === 'teamplay' && item.seed === 2027808458)).toBe(true);
    let giveOnlyCount = 0;
    for (let base = 40; base < 46; base += 1) {
      const giveOnly = plan({ ...defaultTrainingData(), sessionCount: 9, lessonsDone: neither }, base);
      expect(giveOnly.session!.items[0].item).toEqual({ type: 'lesson', lessonId: 'teamGive' });
      expect(giveOnly.session!.items.some(({ item }) => item.type === 'lesson' && item.lessonId === 'teamBlock')).toBe(false);
      giveOnlyCount += teamplayItems(giveOnly).length;
      expect([...categories(giveOnly)].every((category) => giveCategories.includes(category))).toBe(true);
    }
    expect(giveOnlyCount).toBeGreaterThan(0);
    const seen = new Set<string>();
    for (let base = 50; base < 70; base += 1) {
      for (const category of categories(plan({ ...learnedNow(LESSON_ORDER), sessionCount: 10 }, base))) seen.add(category);
    }
    expect([...seen].sort()).toEqual(['block', 'jiefeng', 'return', 'split', 'teammate']);

    const seedOf = (category: string) => Array.from({ length: 50 }, (_, seed) => seed).find((seed) => teamplayCategoryOf(seed, 1) === category)!;
    const splitRef = { kind: 'teamplay' as const, seed: seedOf('split'), tier: 1 as const };
    const teammateRef = { kind: 'teamplay' as const, seed: seedOf('teammate'), tier: 1 as const };
    const beforeBlock = LESSON_ORDER.filter((id) => id !== 'sayTeam' && id !== 'teamBlock');
    const withReviews = plan({ ...learnedNow(beforeBlock), sessionCount: 9, reviewQueue: [splitRef, teammateRef] }, 33);
    expect(withReviews.session!.items[0].item).toEqual({ type: 'lesson', lessonId: 'sayTeam' });
    const reviewSeeds = withReviews.session!.items.flatMap(({ item }) => (item.type === 'quiz' && item.review ? [item.seed] : []));
    expect(reviewSeeds, '没学“跟牌”那节，到期的拆不拆错题先不出').toEqual([teammateRef.seed]);

    const all = plan({ ...defaultTrainingData(), sessionCount: 10, lessonsDone: [...LESSON_ORDER] }, 32);
    const teamplay = all.session!.items.filter(({ segment, item }) => segment === 'warmup' && item.type === 'quiz' && item.kind === 'teamplay');
    expect(teamplay.length).toBeGreaterThan(0);
    const wrong = teamplay[0].item as Extract<SessionItem, { type: 'quiz' }>;
    const answered = finish(all, (index) => all.session!.items[index].item !== wrong);
    expect(answered.reviewQueue).toEqual([expect.objectContaining({ kind: 'teamplay', seed: wrong.seed, tier: wrong.tier, step: 1 })]);
    const review = answered.reviewQueue[0];
    expect(quizSignature(generateQuiz('teamplay', review.seed, review.tier))).toBe(quizSignature(generateQuiz('teamplay', wrong.seed, wrong.tier)));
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
    expect(special).toEqual(['replay', 'replay']);
  });

  it('记牌日：入门算术记牌题不进每日训练，只出看回放答题；回放题从进阶起步，答得稳再升到挑战', () => {
    const memoryDay = { ...defaultTrainingData(), sessionCount: 1, lessonsDone: [...LESSON_ORDER] };
    const specialOf = (data: TrainingData, short: boolean) => planSession(data, { date: '2026-12-08', short, seedBase: 4, now: 0, progress }).session!
      .items.filter(({ segment }) => segment === 'special').map(({ item }) => item);
    const fresh = specialOf(memoryDay, false);
    expect(fresh.map((item) => item.type)).toEqual(['replay', 'replay']);
    expect(fresh.every((item) => item.type === 'replay' && item.tier === 2)).toBe(true);
    expect(new Set(fresh.map((item) => (item.type === 'replay' ? item.seed : 0))).size).toBe(2);
    const steady = { attempts: 20, correct: 20, totalMs: 0, recent: Array(20).fill(1) };
    expect(specialOf({ ...memoryDay, abilities: { memory: steady } }, false).every((item) => item.type === 'replay' && item.tier === 3)).toBe(true);
    expect(specialOf(memoryDay, true).map((item) => [item.type, item.type === 'replay' ? item.tier : 0])).toEqual([['replay', 2]]);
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
    expect(signatures.length).toBeGreaterThan(25);
    expect(new Set(signatures).size).toBe(signatures.length);
  });

  it('教练牌一副记入牌桌战绩，不算进答题正确率；小结里单列', () => {
    let data = plan(defaultTrainingData(), 11);
    data = finish(data, (index) => data.session!.items[index].item.type !== 'table');
    expect(data.tableStats).toEqual({ games: 1, wins: 0 });
    const summary = summarizeSession(data.session!, data);
    expect(summary.tables).toEqual({ played: 1, won: 0 });
    expect(summary.answered).toBe(data.session!.items.filter(({ item }) => item.type !== 'lesson' && item.type !== 'table').length);
    expect(countedMs({ type: 'table', seed: 1 }, 9 * 60_000)).toBe(9 * 60_000);
    expect(countedMs({ type: 'quiz', kind: 'beat', seed: 1 }, 9 * 60_000)).toBe(120_000);
  });

  it('只练 10 分钟：热身最多 10 题加一个专项，没有实战练习', () => {
    const data = finish(plan(defaultTrainingData(), 1));
    const segments = segmentProgress(plan(data, 2, true).session!).map((item) => [item.segment, item.total]);
    expect(segments).toEqual([['lesson', 1], ['warmup', 8], ['special', 1]]);
    const all = { ...defaultTrainingData(), sessionCount: 10, lessonsDone: [...LESSON_ORDER] };
    expect(segmentProgress(plan(all, 3, true).session!).find(({ segment }) => segment === 'warmup')!.total).toBe(10);
  });

  it('答错的题隔 1 天再出；那次答对隔 3 天再出一次，也答对才移出；中间答错从隔 1 天重来', () => {
    const noon = (date: string) => { const [y, m, d] = date.split('-').map(Number); return new Date(y, m - 1, d, 12).getTime(); };
    const planOn = (data: TrainingData, date: string, seedBase: number) => planSession(data, { date, short: false, seedBase, now: noon(date), progress });
    const answerOn = (data: TrainingData, date: string, answer: (item: SessionItem) => boolean) => {
      let next = data;
      while (next.session && next.session.index < next.session.items.length) {
        const { item } = next.session.items[next.session.index];
        next = recordItemResult(next, { correct: item.type === 'lesson' ? null : answer(item), ms: 4000 }, noon(date));
      }
      return next;
    };
    const reviewsIn = (data: TrainingData) => data.session!.items.filter(({ item }) => item.type === 'quiz' && item.review).map(({ item }) => item);

    let data = planOn(defaultTrainingData(), '2026-12-01', 1);
    const wrong = data.session!.items.find(({ item }) => item.type === 'quiz')!.item as Extract<SessionItem, { type: 'quiz' }>;
    const isWrong = (item: SessionItem) => item.type === 'quiz' && item.kind === wrong.kind && item.seed === wrong.seed;
    data = answerOn(data, '2026-12-01', (item) => !isWrong(item));
    expect(data.reviewQueue).toEqual([{ kind: wrong.kind, seed: wrong.seed, tier: 1, due: '2026-12-02', step: 1 }]);

    expect(reviewsIn(planOn(data, '2026-12-01', 2))).toEqual([]);
    data = planOn(data, '2026-12-02', 3);
    expect(data.session!.items.find(({ segment }) => segment === 'warmup')!.item).toEqual({ ...wrong, review: true });
    data = answerOn(data, '2026-12-02', () => true);
    expect(data.reviewQueue).toEqual([{ kind: wrong.kind, seed: wrong.seed, tier: 1, due: '2026-12-05', step: 2 }]);

    for (const date of ['2026-12-03', '2026-12-04']) expect(reviewsIn(planOn(data, date, 4))).toEqual([]);
    data = planOn(data, '2026-12-05', 5);
    expect(reviewsIn(data)).toEqual([{ ...wrong, review: true }]);
    data = answerOn(data, '2026-12-05', (item) => !isWrong(item));
    expect(data.reviewQueue).toEqual([{ kind: wrong.kind, seed: wrong.seed, tier: 1, due: '2026-12-06', step: 1 }]);

    data = answerOn(planOn(data, '2026-12-06', 6), '2026-12-06', () => true);
    expect(data.reviewQueue[0]).toMatchObject({ due: '2026-12-09', step: 2 });
    data = planOn(data, '2026-12-10', 7);
    expect(reviewsIn(data)).toHaveLength(1);
    data = answerOn(data, '2026-12-10', () => true);
    expect(data.reviewQueue).toEqual([]);
  });

  it('复习队列：旧数据里没有日期的错题当作已到期；还没到期时碰巧答对不算数；跨月跨年推日期正确', () => {
    const old = { kind: 'beat' as const, seed: 3, tier: 1 as const };
    const data = { ...defaultTrainingData(), sessionCount: 1, lessonsDone: [...LESSON_ORDER], reviewQueue: [old] };
    const first = planSession(data, { date: '2026-12-08', short: false, seedBase: 1, now: 0, progress }).session!.items;
    expect(first.find(({ segment }) => segment === 'warmup')!.item).toEqual({ type: 'quiz', ...old, review: true });
    expect(updateReviewQueue([old], old, true, '2026-12-08')).toEqual([{ ...old, due: '2026-12-11', step: 2 }]);
    const waiting = [{ ...old, due: '2026-12-11', step: 2 as const }];
    expect(updateReviewQueue(waiting, old, true, '2026-12-09')).toEqual(waiting);
    expect(updateReviewQueue(waiting, old, false, '2026-12-09')).toEqual([{ ...old, due: '2026-12-10', step: 1 }]);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-02-27', 3)).toBe('2027-03-02');
  });

  it('每天的答题情况按能力记下来（每日训练和单独练都算），只留最近 60 天', () => {
    const now = new Date(2026, 11, 8, 9).getTime();
    let data = planSession(defaultTrainingData(), { date: '2026-12-08', short: false, seedBase: 2, now, progress });
    while (data.session!.index < data.session!.items.length) {
      const { item } = data.session!.items[data.session!.index];
      data = recordItemResult(data, { correct: item.type === 'lesson' ? null : data.session!.index % 2 === 0, ms: 200_000 }, now);
    }
    const day = data.daily['2026-12-08'];
    const answered = Object.values(day).reduce((sum, line) => sum + line!.answered, 0);
    expect(answered).toBe(data.session!.items.filter(({ item }) => item.type !== 'lesson' && item.type !== 'table').length);
    for (const [key, line] of Object.entries(day)) {
      expect(line!.answered).toBe(data.abilities[key as AbilityKey]!.attempts);
      expect(line!.correct).toBe(data.abilities[key as AbilityKey]!.correct);
      expect(line!.totalMs).toBe(line!.answered * 120_000);
    }
    let daily = {};
    for (let i = 0; i < 70; i += 1) daily = addDailyResult(daily, addDays('2026-10-01', i), 'beat', true, 1000);
    expect(Object.keys(daily)).toHaveLength(60);
    expect(Object.keys(daily).sort()[0]).toBe(addDays('2026-10-01', 10));

    saveTraining(defaultTrainingData());
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 9, 8));
    recordPracticeResult('memory', true, 5000);
    vi.useRealTimers();
    expect(loadTraining().daily).toEqual({ '2026-12-09': { memory: { answered: 1, correct: 1, totalMs: 5000 } } });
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
    const summary = summarizeSession(data.session!, data);
    expect(summary.weakest?.key).toBe('compare');
    expect(summary.tomorrow).toContain('比大小');
    expect(summary.lessons).toHaveLength(5);
    const weakCompare = { attempts: 5, correct: 0, totalMs: 0, recent: [0, 0, 0, 0, 0] };
    const next = plan({ ...data, reviewQueue: [], abilities: { ...data.abilities, compare: weakCompare } }, 4).session!;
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
    data = { ...data, abilities: { ...data.abilities, identify: stats(Array(15).fill(1)) } };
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

  const recentStats = (recent: number[]) => ({ attempts: recent.length, correct: recent.filter(Boolean).length, totalMs: 0, recent });

  it('认牌型、比大小、能不能压、逢人配：挑战档最近 20 题答对九成以上算毕业；进贡、升级、口诀、找能压的牌不毕业', () => {
    expect(isGraduated('identify', recentStats(Array(19).fill(1)))).toBe(false);
    expect(isGraduated('identify', recentStats([...Array(18).fill(1), 0, 0]))).toBe(true);
    expect(isGraduated('compare', recentStats([...Array(17).fill(1), 0, 0, 0]))).toBe(false);
    expect(isGraduated('beat', recentStats([0, 0, ...Array(18).fill(1)]))).toBe(true);
    expect(isGraduated('wild', recentStats(Array(20).fill(1)))).toBe(true);
    expect(isGraduated('wild', undefined)).toBe(false);
    for (const kind of ['tribute', 'upgrade', 'saying', 'find', 'arrange', 'memory'] as AbilityKey[]) {
      expect(isGraduated(kind, recentStats(Array(20).fill(1)))).toBe(false);
    }
  });

  it('毕业的题型不再进热身（到期的错题也不出），剩下的每类最多 2 题，不凑满 16 题；找能压的牌照常出', () => {
    const mastered = recentStats(Array(20).fill(1));
    const abilities = { identify: mastered, compare: mastered, beat: mastered, wild: mastered };
    const reviewQueue = [{ kind: 'beat' as const, seed: 3, tier: 3 as const, due: '2026-12-01', step: 1 as const }];
    const data = { ...defaultTrainingData(), sessionCount: 10, lessonsDone: [...LESSON_ORDER], abilities, reviewQueue };
    const session = planSession(data, { date: '2026-12-13', short: false, seedBase: 8, now: 0, progress }).session!;
    const warmup = session.items.filter(({ segment }) => segment === 'warmup').map(({ item }) => (item.type === 'quiz' ? item.kind : ''));
    expect(warmup.sort()).toEqual(['saying', 'saying', 'teamplay', 'teamplay', 'tribute', 'tribute', 'upgrade', 'upgrade']);
    expect(session.items.filter(({ item }) => item.type === 'quiz' && item.kind === 'find')).toHaveLength(2);
    const short = planSession(data, { date: '2026-12-13', short: true, seedBase: 8, now: 0, progress }).session!;
    expect(short.items.filter(({ segment }) => segment === 'warmup')).toHaveLength(8);

    const basicsOnly = { ...defaultTrainingData(), sessionCount: 3, lessonsDone: ['power', 'basic', 'sequence', 'bombs', 'follow', 'wild'], abilities } as TrainingData;
    const next = planSession(basicsOnly, { date: '2026-12-13', short: false, seedBase: 9, now: 0, progress }).session!;
    expect(next.items.filter(({ segment }) => segment === 'warmup').map(({ item }) => (item.type === 'quiz' ? item.kind : ''))).toEqual(['tribute', 'tribute']);
  });

  it('sessionCount 只在完课时加 1；首日放弃改练 10 分钟不会变空课，且会清掉旧课留下的僵尸牌局并保留自由牌桌', () => {
    const started = plan(defaultTrainingData(), 10);
    expect(started.sessionCount).toBe(0);
    const withTables = {
      ...started,
      tables: {
        free: { seed: 1, state: null as never },
        [`${started.session!.id}-15`]: { seed: 2, state: null as never },
      },
    };
    const restartedShort = plan(withTables, 11, true);
    expect(restartedShort.sessionCount).toBe(0);
    expect(Object.keys(restartedShort.tables)).toEqual(['free']);
    const segments = segmentProgress(restartedShort.session!).map((s) => [s.segment, s.total]);
    expect(segments).toEqual([['lesson', 4], ['warmup', 2], ['special', 1]]);

    const completed = finish(restartedShort);
    expect(completed.sessionCount).toBe(1);
  });

  it('跨天完成昨天暂停的课程后，session.date 更新为完课当天；结算文案对理牌最弱不承诺明天出理牌错题', () => {
    const day1 = planSession(defaultTrainingData(), { date: '2026-12-15', short: false, seedBase: 12, now: new Date(2026, 11, 15, 21).getTime(), progress });
    const day2Noon = new Date(2026, 11, 16, 12).getTime();
    let next = day1;
    while (next.session && next.session.index < next.session.items.length) {
      const { item } = next.session.items[next.session.index];
      const correct = item.type === 'lesson' ? null : (item.type !== 'arrange' && item.type !== 'randomArrange');
      next = recordItemResult(next, { correct, ms: 3000 }, day2Noon);
    }
    expect(next.session!.date).toBe('2026-12-16');
    const summary = summarizeSession(next.session!, next);
    expect(summary.weakest?.key).toBe('arrange');
    expect(summary.tomorrow).toContain('隔天轮换');
    expect(summary.tomorrow).not.toContain('今天答错的判断题明天会再出');
  });

  it('已毕业题型的旧错题会被清出 reviewQueue；负耗时安全归零', () => {
    const mastered = recentStats(Array(20).fill(1));
    const data = {
      ...defaultTrainingData(),
      sessionCount: 10,
      lessonsDone: [...LESSON_ORDER],
      abilities: { beat: mastered },
      reviewQueue: [
        { kind: 'beat' as const, seed: 3, tier: 3 as const, due: '2026-12-01', step: 1 as const },
        { kind: 'saying' as const, seed: 7, tier: 1 as const, due: '2026-12-20', step: 1 as const },
      ],
    };
    const next = planSession(data, { date: '2026-12-16', short: false, seedBase: 1, now: 0, progress });
    expect(next.reviewQueue.map((ref) => ref.kind)).toEqual(['saying']);
    expect(countedMs({ type: 'quiz', kind: 'beat', seed: 1 }, -500)).toBe(0);
    expect(countedMs({ type: 'quiz', kind: 'beat', seed: 1 }, Number.NaN)).toBe(0);
  });

  it('专项答错并入复习队列、记录近 20 题用时、统一 isWeak 门槛、对齐配合判断类别种子与备份提醒', () => {
    const now = new Date(2026, 11, 16, 10, 0).getTime();
    let data = defaultTrainingData();
    data = applyQuizPracticeResult(data, { kind: 'wild', seed: 101, tier: 1 }, false, 12_000, now);
    expect(data.reviewQueue).toEqual([{ kind: 'wild', seed: 101, tier: 1, due: '2026-12-17', step: 1 }]);
    expect(data.abilities.wild?.recentMs).toEqual([12_000]);
    expect(recentAverageMs(data.abilities.wild)).toBe(12_000);
    expect(isWeak(data.abilities.wild)).toBe(false);

    for (let i = 0; i < 4; i += 1) {
      data = applyQuizPracticeResult(data, { kind: 'wild', seed: 200 + i, tier: 1 }, i < 2, 4_000, now);
    }
    expect(isWeak(data.abilities.wild)).toBe(true);
    expect(recentAverageMs(data.abilities.wild)).toBe((12_000 + 4 * 4_000) / 5);

    // 老存档无 recentMs 时降级为 totalMs / attempts
    expect(recentAverageMs({ attempts: 4, correct: 3, totalMs: 20_000, recent: [1, 1, 1, 0] })).toBe(5_000);

    // reviewQueueCounts 区分总数与今日到期
    const counts = reviewQueueCounts([
      { kind: 'wild', seed: 1, tier: 1, due: '2026-12-16', step: 1 },
      { kind: 'wild', seed: 2, tier: 1, due: '2026-12-17', step: 1 },
    ], '2026-12-16');
    expect(counts).toEqual({ total: 2, dueToday: 1 });

    // 配合判断固定类别选出的种子，自然类别一定一致
    const blockSeed = pickTeamplaySeedForCategory(1, 'block', 42);
    expect(teamplayCategoryOf(blockSeed, 1)).toBe('block');
    const jiefengSeed = pickTeamplaySeedForCategory(2, 'jiefeng', 99);
    expect(teamplayCategoryOf(jiefengSeed, 2)).toBe('jiefeng');

    // 温和备份提醒逻辑
    const day = 24 * 60 * 60 * 1000;
    expect(shouldRemindBackup({ totalAttempts: 10, sessionCount: 1, now })).toBe(false);
    expect(shouldRemindBackup({ totalAttempts: 30, sessionCount: 0, now })).toBe(true);
    expect(shouldRemindBackup({ totalAttempts: 5, sessionCount: 2, now })).toBe(true);
    expect(shouldRemindBackup({ totalAttempts: 40, sessionCount: 3, lastBackupAt: now - 3 * day, now })).toBe(false);
    expect(shouldRemindBackup({ totalAttempts: 40, sessionCount: 3, lastBackupAt: now - 8 * day, now })).toBe(true);
    expect(shouldRemindBackup({ totalAttempts: 40, sessionCount: 3, dismissedAt: now - 2 * day, now })).toBe(false);
  });
});
