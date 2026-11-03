import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearTrainingData, loadProgress, loadStats, recordAttempt, updateProblemProgress } from './storage';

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

describe('confirmed unlock and mastery policy', () => {
  it('opens revised arrange and memory entries for new users and does not inherit a locked old arrange level', () => {
    expect(loadProgress().levels['arr-1-v2'].status).toBe('available');
    expect(loadProgress().levels['mem-1-v2'].status).toBe('available');
    values.set('guandan_progress_v1', JSON.stringify({
      levels: {
        'arr-1': { status: 'locked', passedCount: 0, masteredCount: 0 },
        'mem-1': { status: 'locked', passedCount: 0, masteredCount: 0 },
      },
      problemMap: {},
    }));
    expect(loadProgress().levels['arr-1-v2'].status).toBe('available');
    expect(loadProgress().levels['mem-1-v2'].status).toBe('available');
  });

  it('unlocks the next revised memory level only after all four revised questions pass', () => {
    for (const id of ['m1-v2', 'm2-v2', 'm3-v2']) updateProblemProgress(id, 'memory', true, 'mem-1-v2');
    expect(loadProgress().levels['mem-2-v2']).toBeUndefined();
    updateProblemProgress('m4-v2', 'memory', true, 'mem-1-v2');
    expect(loadProgress().levels['mem-2-v2'].status).toBe('available');
  });

  it('retains legacy achievements without granting revised-question mastery', () => {
    values.set('guandan_progress_v1', JSON.stringify({
      levels: { 'mem-1': { status: 'mastered', passedCount: 0, masteredCount: 4 } },
      problemMap: { m1: { problemId: 'm1', type: 'memory', status: 'mastered', attempts: 3, correctStreak: 3 } },
    }));
    const progress = loadProgress();
    expect(progress.problemMap.m1.status).toBe('mastered');
    expect(progress.problemMap['m1-v2']).toBeUndefined();
    expect(progress.levels['mem-1-v2'].masteredCount).toBe(0);
    expect(progress.levels['mem-2-v2']).toBeUndefined();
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

  it('clears statistics, progress, and the reserved draft key together', () => {
    values.set('guandan_stats_v1', '{}');
    values.set('guandan_progress_v1', '{}');
    values.set('guandan_drafts_v1', '{}');
    clearTrainingData();
    expect(values.size).toBe(0);
  });
});
