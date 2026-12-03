import { useState } from 'react';
import { ArrowRight, CheckCircle2, Clock, Zap } from 'lucide-react';
import { LESSON_ORDER } from '@/data/lessons';
import { QUIZ_KINDS, TIER_NAMES } from '@/domain/quiz';
import type { QuizKind } from '@/domain/quiz';
import { abilityAccuracy, ABILITY_NAMES, isSessionActive, startNewSession, tierFor } from '@/lib/dailyTraining';
import { getLocalDateKey, loadStats, loadTraining } from '@/lib/storage';
import type { AbilityKey } from '@/types/training';

const isQuizKind = (key: AbilityKey): key is QuizKind => (QUIZ_KINDS as string[]).includes(key);

interface HomePageProps {
  onOpenTraining: () => void;
}

export function HomePage({ onOpenTraining }: HomePageProps) {
  const [stats] = useState(loadStats);
  const [training] = useState(loadTraining);
  const session = training.session;
  const active = isSessionActive(session);
  const doneToday = !!session && !active && session.date === getLocalDateKey(new Date());

  const start = (short: boolean) => {
    startNewSession(short);
    onOpenTraining();
  };

  const abilities = (Object.keys(ABILITY_NAMES) as AbilityKey[])
    .map((key) => ({ key, stats: training.abilities[key] }))
    .filter((entry) => entry.stats && entry.stats.attempts > 0);

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-[#2a6b40] bg-gradient-to-br from-[#1a5c33] to-[#0f2818] p-5">
        {doneToday && (
          <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-green-300"><CheckCircle2 className="h-5 w-5" />今天已经练完了</p>
        )}
        <h2 className="text-xl font-bold text-white">{active ? '接着上次练' : '今天的训练'}</h2>
        <p className="mt-1 text-sm text-gray-300">
          {active && session ? `已完成 ${session.index}/${session.items.length} 项，从断开的地方继续。` : '约 25–30 分钟：短课、热身判断题、理牌或记牌、打一副教练牌。'}
        </p>
        <button type="button" onClick={active ? onOpenTraining : () => start(false)}
          className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-yellow-500 font-bold text-black">
          <Zap className="h-5 w-5" />
          {active ? '继续训练' : doneToday ? '再练一节' : '开始今天的训练'}
          <ArrowRight className="h-5 w-5" />
        </button>
        <button type="button" onClick={() => start(true)} className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-white/10 text-sm text-gray-100">
          <Clock className="h-4 w-4" />{active ? '放弃这节，改练 10 分钟' : '只练 10 分钟'}
        </button>
        <div className="mt-4 flex gap-3">
          <Stat value={stats.streakDays} label="连续天数" />
          <Stat value={`${training.lessonsDone.length}/${LESSON_ORDER.length}`} label="已学短课" />
          <Stat value={training.sessionCount} label="累计课数" />
        </div>
      </div>

      {abilities.length > 0 && (
        <div className="space-y-3 rounded-xl border border-[#2a6b40]/50 bg-[#1a3d26] p-4">
          <h3 className="text-sm font-bold text-gray-300">各项能力（最近 20 题）</h3>
          {abilities.map(({ key, stats: ability }) => {
            const accuracy = Math.round((abilityAccuracy(ability) ?? 0) * 100);
            const seconds = Math.round(ability!.totalMs / ability!.attempts / 1000);
            return (
              <div key={key}>
                <div className="mb-1 flex justify-between text-sm">
                  <span className="text-gray-200">
                    {ABILITY_NAMES[key]}
                    {isQuizKind(key) && <span className="ml-1.5 text-xs text-gray-400">{TIER_NAMES[tierFor(ability)]}</span>}
                  </span>
                  <span className="text-gray-400">正确率 {accuracy}% · 平均 {seconds} 秒</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[#0f2818]">
                  <div className="h-full rounded-full bg-yellow-500" style={{ width: `${accuracy}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Stat({ value, label }: { value: number | string; label: string }) {
  return (
    <div className="flex-1 rounded-xl bg-[#0f2818]/60 px-2 py-2 text-center">
      <div className="text-xl font-bold text-yellow-400">{value}</div>
      <div className="text-xs text-gray-400">{label}</div>
    </div>
  );
}
