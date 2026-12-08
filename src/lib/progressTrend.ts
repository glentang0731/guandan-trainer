import type { AbilityKey, DayAbility, DayStats } from '@/types/training';
import { addDays } from '@/lib/dailyTraining';

export interface TrendDay extends DayAbility {
  date: string;
}

export const TREND_DAYS = 14;
/** 一段时间里少于这么多题，正确率和用时的比较不作数。 */
const MIN_COMPARED = 5;

function sumDay(day: DayStats | undefined, ability: AbilityKey | null): DayAbility {
  const lines = ability ? [day?.[ability]] : Object.values(day ?? {});
  return lines.reduce<DayAbility>(
    (sum, line) => (line ? { answered: sum.answered + line.answered, correct: sum.correct + line.correct, totalMs: sum.totalMs + line.totalMs } : sum),
    { answered: 0, correct: 0, totalMs: 0 },
  );
}

/** 截至 today 的最近 14 天（含今天，旧的在前）；ability 为 null 时把各项能力加在一起。 */
export function trendDays(daily: Record<string, DayStats>, today: string, ability: AbilityKey | null = null): TrendDay[] {
  return Array.from({ length: TREND_DAYS }, (_, i) => {
    const date = addDays(today, i - TREND_DAYS + 1);
    return { date, ...sumDay(daily[date], ability) };
  });
}

function total(days: readonly TrendDay[]): DayAbility {
  return days.reduce((sum, day) => ({ answered: sum.answered + day.answered, correct: sum.correct + day.correct, totalMs: sum.totalMs + day.totalMs }), { answered: 0, correct: 0, totalMs: 0 });
}

export interface WeekCompare {
  recent: DayAbility;
  before: DayAbility;
  /** 两段都做够 5 题才比较；正确率差 5 个百分点以内算持平。 */
  accuracy: '提高' | '下降' | '持平' | null;
  /** 平均用时差 10% 以内算持平。 */
  speed: '变快' | '变慢' | '持平' | null;
}

/** 最近 7 天和再往前 7 天比。 */
export function compareWeeks(days: readonly TrendDay[]): WeekCompare {
  const before = total(days.slice(0, 7));
  const recent = total(days.slice(7));
  if (recent.answered < MIN_COMPARED || before.answered < MIN_COMPARED) return { recent, before, accuracy: null, speed: null };
  const accuracyDiff = recent.correct / recent.answered - before.correct / before.answered;
  const recentMs = recent.totalMs / recent.answered;
  const beforeMs = before.totalMs / before.answered;
  return {
    recent,
    before,
    accuracy: accuracyDiff >= 0.05 ? '提高' : accuracyDiff <= -0.05 ? '下降' : '持平',
    speed: beforeMs === 0 ? null : recentMs <= beforeMs * 0.9 ? '变快' : recentMs >= beforeMs * 1.1 ? '变慢' : '持平',
  };
}

export function percent(line: DayAbility): string {
  return line.answered === 0 ? '—' : `${Math.round((line.correct / line.answered) * 100)}%`;
}

export function averageTime(line: DayAbility): string {
  if (line.answered === 0) return '—';
  const seconds = Math.round(line.totalMs / line.answered / 1000);
  return seconds < 60 ? `${seconds} 秒` : `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`;
}
