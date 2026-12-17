import { useEffect, useState } from 'react';
import { ArrowRight, BookOpen, CheckCircle2, Clock, Dices, ShieldAlert, Sparkles, Zap } from 'lucide-react';
import { AppButton, AppCard, Chip, ConfirmDialog, HeroCard } from '@/components/app';
import { LESSON_ORDER } from '@/data/lessons';
import { TIER_NAMES } from '@/domain/quizTypes';
import {
  abilityAccuracy,
  ABILITY_NAMES,
  isGraduated,
  isSessionActive,
  isWeak,
  recentAverageMs,
  reviewQueueCounts,
  shouldRemindBackup,
  startNewSession,
  tierFor,
} from '@/lib/dailyTraining';
import { getLocalDateKey, loadStats, loadTraining } from '@/lib/storage';
import { dismissBackupReminder, loadUiPrefs } from '@/lib/uiPrefs';
import type { AbilityKey, PlannedItem } from '@/types/training';

interface HomePageProps {
  onOpenTraining: () => void;
  onPracticeAbility: (ability: AbilityKey) => void;
  onOpenBackup: () => void;
  onGoTab: (tab: 'training' | 'cheatsheet') => void;
}

function summarizeSessionItems(items: PlannedItem[]): string[] {
  let lessons = 0;
  let quizzes = 0;
  let arrange = 0;
  let memory = 0;
  let tables = 0;
  for (const { item } of items) {
    if (item.type === 'lesson') lessons += 1;
    else if (item.type === 'quiz') quizzes += 1;
    else if (item.type === 'arrange' || item.type === 'randomArrange') arrange += 1;
    else if (item.type === 'memory' || item.type === 'replay') memory += 1;
    else if (item.type === 'table') tables += 1;
  }
  const parts: string[] = [];
  if (lessons > 0) parts.push(`短课 ${lessons} 节`);
  if (quizzes > 0) parts.push(`判断 ${quizzes} 题`);
  if (arrange > 0) parts.push(`理牌 ${arrange} 题`);
  if (memory > 0) parts.push(`记牌 ${memory} 题`);
  if (tables > 0) parts.push(`牌桌 ${tables} 副`);
  return parts;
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

export function HomePage({ onOpenTraining, onPracticeAbility, onOpenBackup, onGoTab }: HomePageProps) {
  const [now, setNow] = useState(() => new Date());
  const [stats, setStats] = useState(loadStats);
  const [training, setTraining] = useState(loadTraining);
  const [dismissedAt, setDismissedAt] = useState(() => loadUiPrefs().backupReminderDismissedAt);
  const [abandonOpen, setAbandonOpen] = useState(false);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'hidden') return;
      setNow(new Date());
      setStats(loadStats());
      setTraining(loadTraining());
      setDismissedAt(loadUiPrefs().backupReminderDismissedAt);
    };
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  const today = getLocalDateKey(now);
  const session = training.session;
  const active = isSessionActive(session);
  const doneToday = !!session && !active && session.date === today;
  const reviewCounts = reviewQueueCounts(training.reviewQueue, today);
  const showBackupReminder = shouldRemindBackup({
    totalAttempts: stats.totalAttempts,
    sessionCount: training.sessionCount,
    lastBackupAt: training.lastBackupAt,
    dismissedAt,
    now: now.getTime(),
  });

  const start = (short: boolean) => {
    startNewSession(short);
    onOpenTraining();
  };

  const abilities = (Object.keys(ABILITY_NAMES) as AbilityKey[])
    .map((key) => ({ key, stats: training.abilities[key] }))
    .filter((entry) => entry.stats && entry.stats.attempts > 0);

  const isBrandNew = training.lessonsDone.length === 0 && stats.totalAttempts === 0;
  const sessionSummary = active && session
    ? summarizeSessionItems(session.index > 0 ? session.items.slice(session.index) : session.items)
    : isBrandNew
      ? ['短课入门', '快速判断', '理牌或记牌', '打一副']
      : ['短课/复习', '热身判断', '理牌或记牌', '打一副'];

  const heroEyebrow = active && session
    ? session.index === 0
      ? isBrandNew
        ? `零基础第 1 课 · ${session.short ? '约 10 分钟' : '约 25 分钟'}`
        : session.short
          ? '10 分钟训练已就绪'
          : '今天的训练已就绪'
      : '接着上次练'
    : isBrandNew
      ? '零基础第 1 课 · 约 25 分钟'
      : '今天的训练 · 约 25 分钟';

  const heroTitle = active && session
    ? session.index === 0
      ? isBrandNew
        ? `已为你排好 ${session.items.length} 项，先从第一条短课开始`
        : `已排好 ${session.items.length} 项，随时开始`
      : `已完成 ${session.index}/${session.items.length} 项，从断开的地方继续`
    : isBrandNew
      ? '先花几分钟认清大小和牌型，再边练边打'
      : '短课、热身、理牌或记牌、打一副';

  const heroPrimaryLabel = active
    ? session && session.index === 0
      ? '开始这节训练'
      : '继续训练'
    : doneToday
      ? '再练一节'
      : isBrandNew
        ? '开始第 1 课'
        : '开始今天的训练';

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">{formatDate(now)}</p>
          <h2 className="text-display text-foreground">{greeting(now)}</h2>
        </div>
        {stats.streakDays > 0 && <Chip tone="warn">连续 {stats.streakDays} 天</Chip>}
      </div>

      <HeroCard>
        {doneToday && (
          <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-white/90">
            <CheckCircle2 className="h-5 w-5" />今天已经练完了
          </p>
        )}
        <p className="text-sm text-white/75">{heroEyebrow}</p>
        <h3 className="mt-1 text-xl font-bold leading-snug">{heroTitle}</h3>
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {active && session && session.index > 0 && (
            <span className="text-xs text-white/75">还剩：</span>
          )}
          {sessionSummary.map((part) => (
            <span
              key={part}
              className="inline-flex items-center rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-medium text-white"
            >
              {part}
            </span>
          ))}
        </div>
        {reviewCounts.total > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            <span className="inline-flex items-center rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-medium text-white">
              {reviewCounts.dueToday > 0
                ? `今日待复习 ${reviewCounts.dueToday} 道错题${reviewCounts.total > reviewCounts.dueToday ? `（队列共 ${reviewCounts.total} 题）` : ''}`
                : `错题队列共 ${reviewCounts.total} 题，明天起陆续复习`}
            </span>
          </div>
        )}
        <AppButton
          className="mt-5 bg-white text-primary hover:bg-white"
          block
          onClick={active ? onOpenTraining : () => start(false)}
        >
          <Zap className="h-5 w-5" />
          {heroPrimaryLabel}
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

      {showBackupReminder && (
        <AppCard className="border-warning/35 bg-warning/10">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-warning-foreground" />
            <div className="min-w-0 flex-1 space-y-2">
              <p className="text-sm leading-relaxed text-foreground">
                {training.lastBackupAt
                  ? '已经超过 7 天没备份了。进度只存在这台手机的浏览器里，建议顺手导出存一份。'
                  : '你已经练了不少题，还没做过备份。进度只存在这台手机的浏览器里，建议顺手存一份。'}
              </p>
              <div className="flex flex-wrap gap-2">
                <AppButton className="px-3 text-xs" onClick={onOpenBackup}>去备份</AppButton>
                <AppButton
                  variant="ghost"
                  className="px-2 text-xs text-muted-foreground"
                  onClick={() => {
                    const ts = Date.now();
                    dismissBackupReminder(ts);
                    setDismissedAt(ts);
                  }}
                >
                  7 天后再提醒
                </AppButton>
              </div>
            </div>
          </div>
        </AppCard>
      )}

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
            <span className="text-xs text-muted-foreground">最近 20 题 · 点任意一项去练</span>
          </div>
          <div className="divide-y divide-border/70">
            {abilities.map(({ key, stats: ability }) => {
              const accuracy = Math.round((abilityAccuracy(ability) ?? 0) * 100);
              const avgMs = recentAverageMs(ability) ?? 0;
              const seconds = Math.round(avgMs / 1000);
              const weak = isWeak(ability);
              const graduated = isGraduated(key, ability);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onPracticeAbility(key)}
                  className="block min-h-14 w-full py-3 text-left transition-colors active:bg-secondary/50"
                >
                  <div className="mb-2 flex items-center justify-between gap-2 text-sm">
                    <span className="font-semibold text-foreground">
                      {ABILITY_NAMES[key]}
                      <Chip tone={weak ? 'warn' : graduated ? 'primary' : 'default'} className="ml-1.5 align-middle">
                        {weak ? '多练' : graduated ? '已毕业' : TIER_NAMES[tierFor(ability)]}
                      </Chip>
                    </span>
                    <span className="flex shrink-0 items-center gap-1 text-muted-foreground">
                      <span>{accuracy}% · {seconds} 秒</span>
                      <ArrowRight className="h-3.5 w-3.5 opacity-60" />
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                    <div
                      className={`h-full rounded-full ${weak ? 'bg-destructive' : 'bg-primary'}`}
                      style={{ width: `${accuracy}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </AppCard>
      ) : (
        <AppCard className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-1.5 text-title text-foreground">
                <Sparkles className="h-4 w-4 text-primary" />新手 3 步上手
              </h3>
              <p className="mt-0.5 text-xs text-muted-foreground">练过几题后，这里会自动切换成各项正确率和用时</p>
            </div>
          </div>
          <div className="divide-y divide-border/70">
            <button
              type="button"
              onClick={active ? onOpenTraining : () => start(false)}
              className="flex min-h-14 w-full items-center gap-3 py-2.5 text-left transition-colors active:bg-secondary/50"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/12 text-xs font-bold text-primary">
                1
              </span>
              <span className="min-w-0 flex-1">
                <b className="block text-sm text-foreground">每天点上面绿卡练 1 节</b>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  按顺序学短课、做题、上桌打一副，不用自己挑内容
                </span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </button>
            <button
              type="button"
              onClick={() => onGoTab('training')}
              className="flex min-h-14 w-full items-center gap-3 py-2.5 text-left transition-colors active:bg-secondary/50"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/12 text-xs font-bold text-primary">
                2
              </span>
              <span className="min-w-0 flex-1">
                <b className="flex items-center gap-1 text-sm text-foreground">
                  想单练或直接打牌，去「训练」
                  <Dices className="h-3.5 w-3.5 text-muted-foreground" />
                </b>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  随时看全部 13 节短课、补弱项，或开一局教练牌桌
                </span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </button>
            <button
              type="button"
              onClick={() => onGoTab('cheatsheet')}
              className="flex min-h-14 w-full items-center gap-3 py-2.5 text-left transition-colors active:bg-secondary/50"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/12 text-xs font-bold text-primary">
                3
              </span>
              <span className="min-w-0 flex-1">
                <b className="flex items-center gap-1 text-sm text-foreground">
                  忘了大小或口诀，翻「速查」
                  <BookOpen className="h-3.5 w-3.5 text-muted-foreground" />
                </b>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  牌力顺序、逢人配用法和实战口诀一屏查完
                </span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </button>
          </div>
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
