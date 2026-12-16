import { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Gamepad2,
  Handshake,
  Layers,
  ListChecks,
  Lock,
  MessageSquareQuote,
  Star,
  Target,
} from 'lucide-react';
import { AppButton, AppCard, Chip } from '@/components/app';
import { LESSON_ORDER } from '@/data/lessons';
import { getAllLevelConfigs, getLevelCounts, getLocalDateKey, loadProgress, loadTraining } from '@/lib/storage';
import {
  abilityAccuracy,
  isGraduated,
  isWeak,
  KIND_PREREQUISITES,
  lessonUpdates,
  reviewQueueCounts,
  tierFor,
} from '@/lib/dailyTraining';
import { ARRANGE_WILDS } from '@/domain/arrangeDeal';
import { peekActiveMatch } from '@/domain/matchTable';
import { QUIZ_KIND_NAMES, QUIZ_TIERS, TIER_NAMES } from '@/domain/quiz';
import type { QuizKind, QuizTier } from '@/domain/quiz';
import type { UserProgress } from '@/types/guandan';
import { cn } from '@/lib/utils';

const BASIC_GRID_KINDS: readonly QuizKind[] = ['identify', 'compare', 'beat', 'wild'];

interface TrainingPageProps {
  onLessons: () => void;
  onArrange: (levelKey: string) => void;
  onRandomArrange: (tier: QuizTier) => void;
  onMemory: (levelKey: string) => void;
  onSimulation: () => void;
  onMatch: () => void;
  onQuizPractice: (kind: QuizKind) => void;
  onMemoryReplay: () => void;
}

export function TrainingPage({
  onLessons,
  onArrange,
  onRandomArrange,
  onMemory,
  onSimulation,
  onMatch,
  onQuizPractice,
  onMemoryReplay,
}: TrainingPageProps) {
  const [arrangeLevelsOpen, setArrangeLevelsOpen] = useState(false);
  const [memoryLevelsOpen, setMemoryLevelsOpen] = useState(false);

  const progress = loadProgress();
  const training = loadTraining();
  const today = getLocalDateKey(new Date());
  const recommended = tierFor(training.abilities.arrange);
  const hasSavedTable = !!training.tables.free?.state;
  const tableStats = training.tableStats;
  const match = peekActiveMatch(training.match);
  const reviewCounts = reviewQueueCounts(training.reviewQueue, today);
  const pendingLessonUpdates = lessonUpdates(training);

  const allLevels = getAllLevelConfigs();
  const arrangeLevels = allLevels.filter((level) => level.type === 'arrange');
  const memoryLevels = allLevels.filter((level) => level.type === 'memory');
  const sumPassed = (levels: typeof allLevels) => levels.reduce(
    (acc, level) => {
      const counts = getLevelCounts(level.id, progress);
      return { passed: acc.passed + counts.passed, total: acc.total + counts.total };
    },
    { passed: 0, total: 0 },
  );
  const arrangeSummary = sumPassed(arrangeLevels);
  const memorySummary = sumPassed(memoryLevels);

  const learned = (kind: QuizKind) => KIND_PREREQUISITES[kind].every((id) => training.lessonsDone.includes(id));

  const kindMeta = (kind: QuizKind) => {
    const ability = training.abilities[kind];
    const graduated = isGraduated(kind, ability);
    const weak = isWeak(ability);
    const accuracy = abilityAccuracy(ability);
    const hasUpdate = learned(kind) && lessonUpdates(training, KIND_PREREQUISITES[kind]).length > 0;
    const sub = !learned(kind)
      ? '先上短课'
      : hasUpdate
        ? '短课有新页，先补上'
        : graduated
          ? '挑战 · 随时重练'
          : weak && accuracy !== null
            ? `难度：${TIER_NAMES[tierFor(ability)]} · ${Math.round(accuracy * 100)}%`
            : `难度：${TIER_NAMES[tierFor(ability)]}`;
    return { graduated, weak, sub };
  };

  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <SectionTitle
          title="上桌打牌"
          subtitle={tableStats.games > 0 ? `已打 ${tableStats.games} 副，头游 ${tableStats.wins} 副` : '和三个基础水平电脑打，不限时，可提示、复盘'}
        />
        <AppCard className="space-y-2">
          <div className="mb-1 flex items-center gap-2">
            <span className="rounded-xl bg-accent p-2 text-accent-foreground"><Gamepad2 className="h-5 w-5" /></span>
            <h3 className="font-bold text-foreground">教练牌桌</h3>
          </div>
          <AppButton block className="min-h-14 justify-between px-3" onClick={onMatch}>
            <span className="min-w-0 flex-1 text-left">
              <b className="block">{match ? '接着打整局' : '打整局'}</b>
              <span className="block text-xs font-normal opacity-90">
                {match
                  ? `第 ${match.dealNumber} 副 · 你们队 ${match.levels.us} 级，对手 ${match.levels.them} 级`
                  : '从 2 打到过 A：进贡、还贡、升级都按规则来'}
              </span>
            </span>
            <ArrowRight className="h-5 w-5 shrink-0" />
          </AppButton>
          <AppButton variant="secondary" block className="min-h-12 justify-between px-3" onClick={onSimulation}>
            <span className="min-w-0 flex-1 text-left">
              <b className="block text-sm">{hasSavedTable ? '接着打那一副' : '只打一副'}</b>
              <span className="block text-xs font-normal text-muted-foreground">随机级牌，不进贡，适合时间少的时候</span>
            </span>
            <ArrowRight className="h-5 w-5 shrink-0 text-muted-foreground" />
          </AppButton>
        </AppCard>
      </section>

      <section className="space-y-3">
        <SectionTitle title="短课回看" subtitle="随时翻看规则、口诀和配合要点，不影响每日训练进度" />
        <button
          type="button"
          onClick={onLessons}
          className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-border bg-card p-4 text-left shadow-soft"
        >
          <span className="rounded-xl bg-accent p-2 text-accent-foreground"><BookOpen className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-1.5">
              <b className="text-foreground">全部短课目录</b>
              <Chip tone={pendingLessonUpdates.length > 0 ? 'warn' : 'primary'}>
                {pendingLessonUpdates.length > 0
                  ? `${pendingLessonUpdates.length} 节有新页`
                  : `${training.lessonsDone.length}/${LESSON_ORDER.length} 已学`}
              </Chip>
            </span>
            <span className="mt-0.5 block text-xs text-muted-foreground">
              基础规则 6 节 · 整局流程 2 节 · 实战口诀 3 节 · 配合跟牌 2 节
            </span>
          </span>
          <ArrowRight className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>
      </section>

      <section className="space-y-3">
        <SectionTitle
          title="专项练习"
          subtitle={
            reviewCounts.total > 0
              ? `单独练某一项；答错的题也会并入复习队列（当前待复习 ${reviewCounts.total} 题${reviewCounts.dueToday > 0 ? `，今天到期 ${reviewCounts.dueToday} 题` : ''}）`
              : '单独练某一项；答错的题也会并入复习队列，难度跟着近期正确率走'
          }
        />

        <AppCard className="space-y-3">
          <div className="flex items-center gap-2">
            <Target className="h-5 w-5 text-primary" />
            <h3 className="font-bold text-foreground">基础牌型与压牌</h3>
          </div>
          <p className="text-xs text-muted-foreground">5 类基本功；已毕业的题型每日训练不再出，这里随时能重练。</p>
          <div className="grid grid-cols-2 gap-2">
            {BASIC_GRID_KINDS.map((kind) => {
              const info = kindMeta(kind);
              return (
                <button
                  key={kind}
                  type="button"
                  onClick={() => onQuizPractice(kind)}
                  className={cn(
                    'flex min-h-14 flex-col justify-center rounded-xl border px-3 py-2 text-left',
                    info.weak ? 'border-destructive/35 bg-destructive/5' : 'border-border bg-secondary',
                  )}
                >
                  <span className="flex flex-wrap items-center gap-1 text-sm font-bold text-foreground">
                    {QUIZ_KIND_NAMES[kind]}
                    {info.graduated && <Chip tone="primary">已毕业</Chip>}
                    {!info.graduated && info.weak && <Chip tone="warn">多练</Chip>}
                  </span>
                  <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">{info.sub}</span>
                </button>
              );
            })}
            {(() => {
              const info = kindMeta('find');
              return (
                <button
                  type="button"
                  onClick={() => onQuizPractice('find')}
                  className={cn(
                    'col-span-2 flex min-h-14 items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left',
                    info.weak ? 'border-destructive/35 bg-destructive/5' : 'border-border bg-secondary',
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-foreground">
                      {QUIZ_KIND_NAMES.find}
                      {info.weak && <Chip tone="warn">多练</Chip>}
                    </span>
                    <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">
                      从一手牌里挑出能压过桌上的组合 · {info.sub}
                    </span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </button>
              );
            })()}
          </div>
        </AppCard>

        <AppCard className="space-y-3">
          <div className="flex items-center gap-2">
            <ListChecks className="h-5 w-5 text-primary" />
            <h3 className="font-bold text-foreground">整局流程题</h3>
          </div>
          <p className="text-xs text-muted-foreground">谁向谁进贡、还什么牌、抗不抗贡、升几级。没学过的先上短课。</p>
          <div className="grid grid-cols-2 gap-2">
            {(['tribute', 'upgrade'] as const).map((kind) => {
              const info = kindMeta(kind);
              return (
                <button
                  key={kind}
                  type="button"
                  onClick={() => onQuizPractice(kind)}
                  className={cn(
                    'min-h-14 rounded-xl border px-2 py-2 text-sm font-bold text-foreground',
                    info.weak ? 'border-destructive/35 bg-destructive/5' : 'border-border bg-secondary',
                  )}
                >
                  <span className="inline-flex flex-wrap items-center justify-center gap-1">
                    {QUIZ_KIND_NAMES[kind]}
                    {info.weak && <Chip tone="warn">多练</Chip>}
                  </span>
                  <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">{info.sub}</span>
                </button>
              );
            })}
          </div>
        </AppCard>

        {([
          { kind: 'saying' as const, title: '口诀题', text: '朋友常说的口诀：什么场景用、口诀怎么说。没学过的先上短课。', icon: <MessageSquareQuote className="h-5 w-5" /> },
          { kind: 'teamplay' as const, title: '配合判断', text: '还贡、拆不拆、队友配合、顶牌、接风，按教练思路判对错。没学过的先上短课。', icon: <Handshake className="h-5 w-5" /> },
        ]).map((entry) => {
          const info = kindMeta(entry.kind);
          return (
            <button
              key={entry.kind}
              type="button"
              onClick={() => onQuizPractice(entry.kind)}
              className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-border bg-card p-4 text-left shadow-soft"
            >
              <span className="rounded-xl bg-accent p-2 text-accent-foreground">{entry.icon}</span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5">
                  <b className="text-foreground">{entry.title}</b>
                  {info.weak && <Chip tone="warn">多练</Chip>}
                </span>
                <span className="block text-xs text-muted-foreground">{entry.text}</span>
                <span className="mt-0.5 block text-[11px] text-muted-foreground">{info.sub}</span>
              </span>
              <ArrowRight className="h-5 w-5 shrink-0 text-muted-foreground" />
            </button>
          );
        })}

        {/* 方案 1：理牌练习卡（随机理牌 + 卡内折叠入门固定关） */}
        <AppCard className="space-y-3">
          <div className="flex items-center gap-2">
            <Layers className="h-5 w-5 text-primary" />
            <h3 className="font-bold text-foreground">理牌练习</h3>
            {isWeak(training.abilities.arrange) && <Chip tone="warn">多练</Chip>}
          </div>
          <p className="text-xs text-muted-foreground">每次发一手新的 27 张，交卷后和最少手数比较。</p>
          <div className="grid grid-cols-3 gap-2">
            {QUIZ_TIERS.map((tier) => (
              <button
                key={tier}
                type="button"
                onClick={() => onRandomArrange(tier)}
                className={cn(
                  'min-h-14 rounded-xl px-2 py-2 text-sm font-bold',
                  tier === recommended ? 'bg-primary text-primary-foreground' : 'border border-border bg-secondary text-foreground',
                )}
              >
                {TIER_NAMES[tier]}
                <span className="block text-[11px] font-normal opacity-80">
                  {ARRANGE_WILDS[tier] === 0 ? '没有配' : `${ARRANGE_WILDS[tier]} 张配`}
                  {tier === recommended ? ' · 推荐' : ''}
                </span>
              </button>
            ))}
          </div>
          <InlineLevelsFold
            open={arrangeLevelsOpen}
            onToggle={() => setArrangeLevelsOpen((value) => !value)}
            count={arrangeLevels.length}
            passed={arrangeSummary.passed}
            total={arrangeSummary.total}
            levels={arrangeLevels}
            progress={progress}
            onStart={onArrange}
          />
        </AppCard>

        {/* 方案 1：记牌练习卡（看回放答题 + 卡内折叠入门固定关） */}
        <AppCard className="space-y-3">
          <div className="flex items-center gap-2">
            <Brain className="h-5 w-5 text-primary" />
            <h3 className="font-bold text-foreground">记牌练习</h3>
            {isWeak(training.abilities.memory) && <Chip tone="warn">多练</Chip>}
          </div>
          <button
            type="button"
            onClick={onMemoryReplay}
            className="flex min-h-14 w-full items-center justify-between gap-2 rounded-xl border border-border bg-secondary px-3 py-2.5 text-left"
          >
            <span className="min-w-0 flex-1">
              <b className="block text-sm text-foreground">看回放答题</b>
              <span className="block text-xs text-muted-foreground">
                电脑打一段，看完问大王、级牌还剩多少 · 难度：{TIER_NAMES[tierFor(training.abilities.memory)]}
              </span>
            </span>
            <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          </button>
          <InlineLevelsFold
            open={memoryLevelsOpen}
            onToggle={() => setMemoryLevelsOpen((value) => !value)}
            count={memoryLevels.length}
            passed={memorySummary.passed}
            total={memorySummary.total}
            levels={memoryLevels}
            progress={progress}
            onStart={onMemory}
          />
        </AppCard>
      </section>
    </div>
  );
}

function InlineLevelsFold({
  open,
  onToggle,
  count,
  passed,
  total,
  levels,
  progress,
  onStart,
}: {
  open: boolean;
  onToggle: () => void;
  count: number;
  passed: number;
  total: number;
  levels: ReturnType<typeof getAllLevelConfigs>;
  progress: UserProgress;
  onStart: (levelKey: string) => void;
}) {
  return (
    <div className="border-t border-dashed border-border pt-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="flex min-h-11 w-full items-center justify-between gap-2 text-left text-xs text-muted-foreground"
      >
        <span>
          <b className="text-foreground">入门固定关</b> · {count} 关（已通过 {passed}/{total} 题）
        </span>
        {open ? <ChevronUp className="h-4 w-4 shrink-0" /> : <ChevronDown className="h-4 w-4 shrink-0" />}
      </button>
      {open && (
        <div className="mt-2 space-y-2">
          {levels.map((level) => {
            const key = level.id;
            const status = progress.levels[key]?.status || 'locked';
            const counts = getLevelCounts(key, progress);
            const isLocked = status === 'locked';
            const isMastered = status === 'mastered';
            return (
              <div
                key={key}
                className={cn(
                  'rounded-xl border border-border bg-secondary/45 p-3',
                  isLocked && 'opacity-60',
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-foreground">
                      {isLocked && <Lock className="h-3.5 w-3.5 text-muted-foreground" />}
                      {isMastered && <CheckCircle2 className="h-3.5 w-3.5 text-ok" />}
                      <span className={cn(isLocked && 'text-muted-foreground')}>
                        第 {level.stage} 关 · {level.title}
                      </span>
                      {isMastered && <Star className="h-3.5 w-3.5 fill-warning text-warning" />}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">{level.description}</p>
                  </div>
                  {!isLocked && (
                    <AppButton className="shrink-0 px-3 text-xs" onClick={() => onStart(key)}>
                      开始
                    </AppButton>
                  )}
                </div>
                <div className="mt-2">
                  <div className="mb-1 flex justify-between text-[11px] text-muted-foreground">
                    <span>{counts.passed}/{counts.total} 通过 · {counts.mastered}/{counts.total} 掌握</span>
                    <span>{isMastered ? '已毕业' : isLocked ? '未解锁' : '进行中'}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                    <div
                      className={cn('h-full rounded-full', isMastered ? 'bg-ok' : 'bg-primary')}
                      style={{ width: `${(counts.passed / Math.max(counts.total, 1)) * 100}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function SectionTitle({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="min-w-0">
      <h2 className="text-title text-foreground">{title}</h2>
      <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>
    </div>
  );
}
