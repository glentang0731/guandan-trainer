import { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, Clock, Zap } from 'lucide-react';
import { AppButton, AppCard, Chip, ConfirmDialog, HeroCard } from '@/components/app';
import { LESSON_ORDER } from '@/data/lessons';
import { QUIZ_KINDS, TIER_NAMES } from '@/domain/quiz';
import type { QuizKind } from '@/domain/quiz';
import { abilityAccuracy, ABILITY_NAMES, isGraduated, isSessionActive, startNewSession, tierFor } from '@/lib/dailyTraining';
import { getLocalDateKey, loadStats, loadTraining } from '@/lib/storage';
import type { AbilityKey } from '@/types/training';

const isQuizKind = (key: AbilityKey): key is QuizKind => (QUIZ_KINDS as string[]).includes(key);

interface HomePageProps {
  onOpenTraining: () => void;
}

function greeting(now = new Date()): string {
  const hour = now.getHours();
  if (hour < 11) return '早上好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
}

function formatDate(now = new Date()): string {
  const week = ['日', '一', '二', '三', '四', '五', '六'][now.getDay()];
  return `${now.getMonth() + 1} 月 ${now.getDate()} 日 · 星期${week}`;
}

export function HomePage({ onOpenTraining }: HomePageProps) {
  const [now, setNow] = useState(() => new Date());
  const [stats, setStats] = useState(loadStats);
  const [training, setTraining] = useState(loadTraining);
  const [abandonOpen, setAbandonOpen] = useState(false);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'hidden') return;
      setNow(new Date());
      setStats(loadStats());
      setTraining(loadTraining());
    };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  const session = training.session;
  const active = isSessionActive(session);
  const doneToday = !!session && !active && session.date === getLocalDateKey(now);

  const start = (short: boolean) => {
    startNewSession(short);
    onOpenTraining();
  };

  const abilities = (Object.keys(ABILITY_NAMES) as AbilityKey[])
    .map((key) => ({ key, stats: training.abilities[key] }))
    .filter((entry) => entry.stats && entry.stats.attempts > 0);

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">{formatDate(now)}</p>
          <h2 className="text-display text-foreground">{greeting(now)}，Glen</h2>
        </div>
        {stats.streakDays > 0 && <Chip tone="warn">连续 {stats.streakDays} 天</Chip>}
      </div>

      <HeroCard>
        {doneToday && (
          <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-white/90">
            <CheckCircle2 className="h-5 w-5" />今天已经练完了
          </p>
        )}
        <p className="text-sm text-white/75">{active ? '接着上次练' : '今天的训练 · 约 25 分钟'}</p>
        <h3 className="mt-1 text-xl font-bold">
          {active && session
            ? `已完成 ${session.index}/${session.items.length} 项，从断开的地方继续`
            : '短课、热身、理牌或记牌、打一副'}
        </h3>
        <AppButton
          className="mt-5 bg-white text-primary hover:bg-white"
          block
          onClick={active ? onOpenTraining : () => start(false)}
        >
          <Zap className="h-5 w-5" />
          {active ? '继续训练' : doneToday ? '再练一节' : '开始今天的训练'}
          <ArrowRight className="h-5 w-5" />
        </AppButton>
        <AppButton
          variant="ghost"
          block
          className="mt-1 text-white/85 active:bg-white/10"
          onClick={() => (active ? setAbandonOpen(true) : start(true))}
        >
          <Clock className="h-4 w-4" />
          {active ? (session?.short ? '放弃这节，重新开 10 分钟' : '放弃这节，改练 10 分钟') : '只练 10 分钟'}
        </AppButton>
      </HeroCard>

      <ConfirmDialog
        open={abandonOpen}
        title={session?.short ? '放弃当前 10 分钟训练？' : '放弃这节，改练 10 分钟？'}
        confirmLabel="确定重新开始"
        danger
        onCancel={() => setAbandonOpen(false)}
        onConfirm={() => {
          setAbandonOpen(false);
          start(true);
        }}
      >
        {session ? `当前已完成 ${session.index}/${session.items.length} 项，放弃后这节未完成的进度（含没打完的牌局）会被清空，已经答过的题和学完的短课会保留。` : ''}
      </ConfirmDialog>

      <div className="grid grid-cols-3 gap-2">
        <Stat value={stats.streakDays} label="连续天数" />
        <Stat value={`${training.lessonsDone.length}/${LESSON_ORDER.length}`} label="已学短课" />
        <Stat value={training.sessionCount} label="累计课数" />
      </div>

      {abilities.length > 0 ? (
        <AppCard>
          <div className="mb-1 flex items-center justify-between">
            <h3 className="text-title">各项能力</h3>
            <span className="text-xs text-muted-foreground">最近 20 题</span>
          </div>
          <div className="divide-y divide-border/70">
            {abilities.map(({ key, stats: ability }) => {
              const accuracy = Math.round((abilityAccuracy(ability) ?? 0) * 100);
              const seconds = Math.round(ability!.totalMs / ability!.attempts / 1000);
              const weak = accuracy < 70;
              return (
                <div key={key} className="py-3">
                  <div className="mb-2 flex items-center justify-between gap-2 text-sm">
                    <span className="font-semibold text-foreground">
                      {ABILITY_NAMES[key]}
                      {isQuizKind(key) && (
                        <Chip tone={weak ? 'warn' : 'default'} className="ml-1.5 align-middle">
                          {weak ? '多练' : isGraduated(key, ability) ? '已毕业' : TIER_NAMES[tierFor(ability)]}
                        </Chip>
                      )}
                    </span>
                    <span className="shrink-0 text-muted-foreground">{accuracy}% · {seconds} 秒</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                    <div
                      className={`h-full rounded-full ${weak ? 'bg-destructive' : 'bg-primary'}`}
                      style={{ width: `${accuracy}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </AppCard>
      ) : (
        <AppCard>
          <p className="text-sm text-muted-foreground">练过几题后，这里会显示各项正确率和用时。</p>
        </AppCard>
      )}
    </div>
  );
}

function Stat({ value, label }: { value: number | string; label: string }) {
  return (
    <AppCard className="px-2 py-3 text-center" padded={false}>
      <div className="text-xl font-bold text-foreground">{value}</div>
      <div className="mt-0.5 text-xs text-muted-foreground">{label}</div>
    </AppCard>
  );
}
