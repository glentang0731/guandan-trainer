import { describe, expect, it } from 'vitest';
import type { DayStats } from '@/types/training';
import { averageTime, compareWeeks, percent, trendDays } from './progressTrend';

const line = (answered: number, correct: number, totalMs = answered * 5000) => ({ answered, correct, totalMs });

describe('进度趋势', () => {
  it('取截至今天的 14 天，没练的日子记 0；可以按一项能力看，也可以合起来看', () => {
    const daily: Record<string, DayStats> = {
      '2026-11-20': { beat: line(9, 9) },
      '2026-11-25': { beat: line(4, 2), memory: line(2, 1) },
      '2026-12-08': { beat: line(5, 5) },
    };
    const all = trendDays(daily, '2026-12-08');
    expect(all).toHaveLength(14);
    expect(all[0].date).toBe('2026-11-25');
    expect(all.at(-1)!.date).toBe('2026-12-08');
    expect(all[0]).toMatchObject({ answered: 6, correct: 3 });
    expect(all.slice(1, 13).every((day) => day.answered === 0)).toBe(true);
    expect(trendDays(daily, '2026-12-08', 'memory')[0]).toMatchObject({ answered: 2, correct: 1 });
    expect(trendDays(daily, '2026-12-08', 'wild').every((day) => day.answered === 0)).toBe(true);
  });

  it('最近 7 天和前 7 天比：两段都够 5 题才比；正确率差 5 个百分点、用时差一成以上才算变化', () => {
    const days = (beforeLine: ReturnType<typeof line>, recentLine: ReturnType<typeof line>) => {
      const daily: Record<string, DayStats> = { '2026-11-26': { beat: beforeLine }, '2026-12-08': { beat: recentLine } };
      return compareWeeks(trendDays(daily, '2026-12-08'));
    };
    expect(days(line(10, 6, 80_000), line(10, 9, 50_000))).toMatchObject({ accuracy: '提高', speed: '变快' });
    expect(days(line(10, 9, 50_000), line(10, 6, 80_000))).toMatchObject({ accuracy: '下降', speed: '变慢' });
    expect(days(line(20, 16, 100_000), line(20, 17, 95_000))).toMatchObject({ accuracy: '持平', speed: '持平' });
    expect(days(line(4, 1), line(10, 10))).toMatchObject({ accuracy: null, speed: null, before: { answered: 4 } });
  });

  it('百分比和平均用时的写法', () => {
    expect(percent(line(0, 0))).toBe('—');
    expect(percent(line(3, 2))).toBe('67%');
    expect(averageTime(line(0, 0))).toBe('—');
    expect(averageTime(line(2, 1, 13_000))).toBe('7 秒');
    expect(averageTime(line(1, 1, 95_000))).toBe('1 分 35 秒');
  });
});
