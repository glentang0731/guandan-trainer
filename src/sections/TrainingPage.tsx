import { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Gamepad2,
  Handshake,
  Layers,
  Lock,
  MessageSquareQuote,
  Star,
  Target,
} from 'lucide-react';
import { AppButton, AppCard, Chip } from '@/components/app';
import { LESSON_ORDER } from '@/data/lessons';
import type { LessonId } from '@/data/lessons';
import { getAllLevelConfigs, getLevelCounts, getLocalDateKey, loadProgress, loadTraining } from '@/lib/storage';
import {
  abilityAccuracy,
  ABILITY_NAMES,
  isGraduated,
  isWeak,
  KIND_PREREQUISITES,
  lessonUpdates,
  reviewQueueCounts,
  tierFor,
} from '@/lib/dailyTraining';
import { ARRANGE_WILDS } from '@/domain/arrangeDeal';
import { peekActiveMatch } from '@/domain/matchTable';
import { QUIZ_KIND_NAMES, QUIZ_TIERS, TIER_NAMES } from '@/domain/quizTypes';
import type { QuizKind, QuizTier } from '@/domain/quizTypes';
import type { UserProgress } from '@/types/guandan';
import type { AbilityKey } from '@/types/training';
import { cn } from '@/lib/utils';

type TrainingSectionTab = 'practice' | 'skills' | 'table';

const BASIC_GRID_KINDS: readonly QuizKind[] = ['identify', 'compare', 'beat', 'wild'];
const BASIC_LESSON_IDS: readonly LessonId[] = ['power', 'basic', 'sequence', 'bombs', 'follow', 'wild'];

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
  const [sectionTab, setSectionTab] = useState<TrainingSectionTab>('practice');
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

  const basicLessonsDoneCount = BASIC_LESSON_IDS.filter((id) => training.lessonsDone.includes(id)).length;
  const weakAbilities = (Object.keys(ABILITY_NAMES) as AbilityKey[])
    .filter((key) => {
      const ability = training.abilities[key];
      if (!isWeak(ability)) return false;
      if (key === 'arrange' || key === 'memory') return true;
      return learned(key);
    })
    .map((key) => ({ key, accuracy: abilityAccuracy(training.abilities[key]) ?? 0 }))
    .sort((a, b) => a.accuracy - b.accuracy);

  const openAbility = (key: AbilityKey) => {
    if (key === 'arrange') {
      onRandomArrange(recommended);
      return;
    }
    if (key === 'memory') {
      onMemoryReplay();
      return;
    }
    onQuizPractice(key);
  };

  const recommendation = (() => {
    if (basicLessonsDoneCount < BASIC_LESSON_IDS.length) {
      return {
        chip: '新手起步',
        chipTone: 'primary' as const,
        title: `先把基础规则短课过一遍（已学 ${basicLessonsDoneCount}/${BASIC_LESSON_IDS.length}）`,
        desc: '花几分钟认清牌力、牌型和逢人配，再做题或上桌打牌更顺手。',
        cta: '去看短课',
        onClick: onLessons,
      };
    }
    if (pendingLessonUpdates.length > 0) {
      return {
        chip: '短课更新',
        chipTone: 'warn' as const,
        title: `有 ${pendingLessonUpdates.length} 节短课新增了要点页`,
        desc: '花 1 分钟补完新页，对应的配合判断新题型就会解锁。',
        cta: '去补新页',
        onClick: onLessons,
      };
    }
    if (weakAbilities.length > 0) {
      const top = weakAbilities[0];
      return {
        chip: '重点补弱',
        chipTone: 'warn' as const,
        title: `「${ABILITY_NAMES[top.key]}」近 20 题正确率 ${Math.round(top.accuracy * 100)}%`,
        desc: '单独练几题拉回手感，答错的题会自动并入错题复习队列。',
        cta: '去练这项',
        onClick: () => openAbility(top.key),
      };
    }
    if (match) {
      return {
        chip: '继续牌局',
        chipTone: 'primary' as const,
        title: `整局第 ${match.dealNumber} 副进行中（你们 ${match.levels.us} 级 vs 对手 ${match.levels.them} 级）`,
        desc: '随时接着打，支持教练提示、口诀提醒和赛后复盘。',
        cta: '接着打',
        onClick: onMatch,
      };
    }
    return {
      chip: '实战巩固',
      chipTone: 'primary' as const,
      title: '基础已经稳了，去教练牌桌打一局实战',
      desc: '从 2 打到过 A，进贡、还贡、升级都按规则来，每步可看提示。',
      cta: '去打整局',
      onClick: onMatch,
    };
  })();

  const hasPracticeNotice = pendingLessonUpdates.length > 0 || weakAbilities.some((w) => w.key !== 'arrange' && w.key !== 'memory');
  const hasSkillsNotice = isWeak(training.abilities.arrange) || isWeak(training.abilities.memory);
  const hasTableNotice = !!match || hasSavedTable;

  return (
    <div className="space-y-4">
      <AppCard className="border-primary/25 bg-accent/45">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Compass className="h-4 w-4 shrink-0 text-primary" />
              <span className="text-xs font-semibold text-primary">现在建议先练</span>
              <Chip tone={recommendation.chipTone}>{recommendation.chip}</Chip>
            </div>
            <p className="text-sm font-bold leading-snug text-foreground">{recommendation.title}</p>
            <p className="text-xs leading-relaxed text-muted-foreground">{recommendation.desc}</p>
          </div>
          <AppButton className="shrink-0 px-3 text-xs" onClick={recommendation.onClick}>
            {recommendation.cta}
            <ArrowRight className="h-3.5 w-3.5" />
          </AppButton>
        </div>
      </AppCard>

      <div
        role="tablist"
        aria-label="训练分类"
        className="grid grid-cols-3 gap-1 rounded-2xl border border-border bg-secondary/75 p-1"
      >
        {([
          { id: 'practice' as const, label: '短课与专项', dot: hasPracticeNotice },
          { id: 'skills' as const, label: '理牌与记牌', dot: hasSkillsNotice },
          { id: 'table' as const, label: '教练牌桌', dot: hasTableNotice },
        ]).map((item) => {
          const active = sectionTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSectionTab(item.id)}
              className={cn(
                'relative flex min-h-11 items-center justify-center gap-1 rounded-xl px-2 py-2 text-xs transition-all',
                active
                  ? 'bg-card font-bold text-primary shadow-sm ring-1 ring-border/70'
                  : 'font-medium text-muted-foreground',
              )}
            >
              <span>{item.label}</span>
              {item.dot && !active && (
                <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
              )}
            </button>
          );
        })}
      </div>

      {sectionTab === 'practice' && (
        <div role="tabpanel" className="space-y-3">
          {reviewCounts.total > 0 && (
            <p className="rounded-xl border border-border bg-card px-3 py-2 text-xs text-muted-foreground">
              专项答错的题会并入错题复习队列：当前待复习 <b className="text-foreground">{reviewCounts.total}</b> 题
              {reviewCounts.dueToday > 0 ? `（今天到期 ${reviewCounts.dueToday} 题）` : ''}。
            </p>
          )}

          <AppCard className="space-y-2.5">
            <StepHeading step="1" title="规则与实战短课" subtitle="按顺序打底，随时回看，不影响每日训练进度" />
            <button
              type="button"
              onClick={onLessons}
              className="flex min-h-14 w-full items-center gap-3 rounded-xl border border-border bg-secondary/70 p-3 text-left transition-colors active:bg-secondary"
            >
              <span className="rounded-xl bg-accent p-2 text-accent-foreground">
                <BookOpen className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5">
                  <b className="text-sm text-foreground">全部短课目录</b>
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
              <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </button>
          </AppCard>

          <AppCard className="space-y-3">
            <StepHeading step="2" title="基础牌型与整局流程" subtitle="难度跟着近期正确率走；已毕业题型随时可重练" />
            <div className="space-y-2">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                <Target className="h-3.5 w-3.5 text-primary" />基础 5 类
              </p>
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
                        info.weak ? 'border-destructive/35 bg-destructive/5' : 'border-border bg-secondary/70',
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
                      key="find"
                      type="button"
                      onClick={() => onQuizPractice('find')}
                      className={cn(
                        'col-span-2 flex min-h-14 items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left',
                        info.weak ? 'border-destructive/35 bg-destructive/5' : 'border-border bg-secondary/70',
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
            </div>

            <div className="space-y-2 border-t border-dashed border-border pt-3">
              <p className="text-xs font-semibold text-muted-foreground">整局流程（进贡、还贡、抗贡、升级）</p>
              <div className="grid grid-cols-2 gap-2">
                {(['tribute', 'upgrade'] as const).map((kind) => {
                  const info = kindMeta(kind);
                  return (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => onQuizPractice(kind)}
                      className={cn(
                        'flex min-h-14 flex-col justify-center rounded-xl border px-3 py-2 text-left',
                        info.weak ? 'border-destructive/35 bg-destructive/5' : 'border-border bg-secondary/70',
                      )}
                    >
                      <span className="flex flex-wrap items-center gap-1 text-sm font-bold text-foreground">
                        {QUIZ_KIND_NAMES[kind]}
                        {info.weak && <Chip tone="warn">多练</Chip>}
                      </span>
                      <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">{info.sub}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </AppCard>

          <AppCard className="space-y-2.5">
            <StepHeading step="3" title="实战口诀与配合判断" subtitle="熟悉规则后再练；没学过的短课会先带你过一遍" />
            <div className="divide-y divide-border/70">
              {([
                {
                  kind: 'saying' as const,
                  title: '口诀题',
                  text: '朋友常说的口诀：什么场景用、口诀怎么说',
                  icon: <MessageSquareQuote className="h-5 w-5" />,
                },
                {
                  kind: 'teamplay' as const,
                  title: '配合判断',
                  text: '还贡、拆不拆、队友配合、顶牌、接风，按教练思路判对错',
                  icon: <Handshake className="h-5 w-5" />,
                },
              ]).map((entry) => {
                const info = kindMeta(entry.kind);
                return (
                  <button
                    key={entry.kind}
                    type="button"
                    onClick={() => onQuizPractice(entry.kind)}
                    className="flex min-h-14 w-full items-center gap-3 py-3 text-left first:pt-1 last:pb-1"
                  >
                    <span className="rounded-xl bg-accent p-2 text-accent-foreground">{entry.icon}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <b className="text-sm text-foreground">{entry.title}</b>
                        {info.weak && <Chip tone="warn">多练</Chip>}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">{entry.text}</span>
                      <span className="mt-0.5 block text-[11px] text-muted-foreground">{info.sub}</span>
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </button>
                );
              })}
            </div>
          </AppCard>
        </div>
      )}

      {sectionTab === 'skills' && (
        <div role="tabpanel" className="space-y-3">
          <AppCard className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="rounded-xl bg-accent p-2 text-accent-foreground"><Layers className="h-5 w-5" /></span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h3 className="font-bold text-foreground">理牌练习</h3>
                  {isWeak(training.abilities.arrange) && <Chip tone="warn">多练</Chip>}
                </div>
                <p className="text-xs text-muted-foreground">每次发一手新的 27 张，交卷后和最少手数比较</p>
              </div>
            </div>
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

          <AppCard className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="rounded-xl bg-accent p-2 text-accent-foreground"><Brain className="h-5 w-5" /></span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h3 className="font-bold text-foreground">记牌练习</h3>
                  {isWeak(training.abilities.memory) && <Chip tone="warn">多练</Chip>}
                </div>
                <p className="text-xs text-muted-foreground">练记大王、小王、级牌与红桃级牌剩余张数</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onMemoryReplay}
              className="flex min-h-14 w-full items-center justify-between gap-2 rounded-xl border border-border bg-secondary/70 px-3 py-2.5 text-left"
            >
              <span className="min-w-0 flex-1">
                <b className="block text-sm text-foreground">看回放答题</b>
                <span className="block text-xs text-muted-foreground">
                  电脑打一段，看完问外面还剩多少 · 难度：{TIER_NAMES[tierFor(training.abilities.memory)]}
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
        </div>
      )}

      {sectionTab === 'table' && (
        <div role="tabpanel" className="space-y-3">
          <AppCard className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="rounded-xl bg-accent p-2 text-accent-foreground"><Gamepad2 className="h-5 w-5" /></span>
              <div className="min-w-0 flex-1">
                <h3 className="font-bold text-foreground">教练牌桌</h3>
                <p className="text-xs text-muted-foreground">
                  {tableStats.games > 0
                    ? `已打 ${tableStats.games} 副，头游 ${tableStats.wins} 副`
                    : '和三个基础水平电脑打，不限时，可提示、复盘'}
                </p>
              </div>
            </div>
            <div className="space-y-2">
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
            </div>
          </AppCard>

          <AppCard className="space-y-1.5 text-xs leading-relaxed text-muted-foreground">
            <p className="font-semibold text-foreground">牌桌里能用什么辅助？</p>
            <p>· 不限时思考，随时点「提示」看教练建议和理由，点「能出什么」看全部合法出法。</p>
            <p>· 支持手动理成一摞、按牌力/花色/点数排序，以及口诀提醒和随堂记牌提问（右上角齿轮可开关）。</p>
            <p>· 每副打完自动生成逐手复盘，对照自己与教练的差别。</p>
          </AppCard>
        </div>
      )}
    </div>
  );
}

function StepHeading({ step, title, subtitle }: { step: string; title: string; subtitle: string }) {
  return (
    <div className="flex items-start gap-2.5">
      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/12 text-xs font-bold text-primary">
        {step}
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-bold text-foreground">{title}</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>
      </div>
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
