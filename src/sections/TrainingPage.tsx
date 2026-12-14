import { useState } from 'react';
import { Layers, Brain, ArrowRight, Lock, CheckCircle2, Star, Gamepad2, ListChecks, ChevronDown, ChevronUp, MessageSquareQuote, Handshake } from 'lucide-react';
import { AppButton, AppCard } from '@/components/app';
import { getAllLevelConfigs, loadProgress, loadTraining } from '@/lib/storage';
import { KIND_PREREQUISITES, lessonUpdates, tierFor } from '@/lib/dailyTraining';
import type { MatchQuizKind } from './MatchQuizPractice';
import { ARRANGE_WILDS } from '@/domain/arrangeDeal';
import { peekActiveMatch } from '@/domain/matchTable';
import { QUIZ_KIND_NAMES, QUIZ_TIERS, TIER_NAMES } from '@/domain/quiz';
import type { QuizTier } from '@/domain/quiz';
import { cn } from '@/lib/utils';

interface TrainingPageProps {
  onArrange: (levelKey: string) => void;
  onRandomArrange: (tier: QuizTier) => void;
  onMemory: (levelKey: string) => void;
  onSimulation: () => void;
  onMatch: () => void;
  onMatchQuiz: (kind: MatchQuizKind) => void;
  onMemoryReplay: () => void;
}

export function TrainingPage({
  onArrange,
  onRandomArrange,
  onMemory,
  onSimulation,
  onMatch,
  onMatchQuiz,
  onMemoryReplay,
}: TrainingPageProps) {
  const [levelsOpen, setLevelsOpen] = useState(false);
  const [levelTab, setLevelTab] = useState<'arrange' | 'memory'>('arrange');
  const progress = loadProgress();
  const training = loadTraining();
  const recommended = tierFor(training.abilities.arrange);
  const hasSavedTable = !!training.tables.free;
  const tableStats = training.tableStats;
  const match = peekActiveMatch(training.match);
  const levels = getAllLevelConfigs().filter((level) => level.type === levelTab);
  const learned = (kind: MatchQuizKind) => KIND_PREREQUISITES[kind].every((id) => training.lessonsDone.includes(id));

  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <SectionTitle title="上桌打牌" subtitle={tableStats.games > 0 ? `已打 ${tableStats.games} 副，头游 ${tableStats.wins} 副` : '和三个基础水平电脑打，不限时，可提示、复盘'} />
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
        <SectionTitle title="专项练习" subtitle="单独练某一项；难度跟着你最近的正确率走" />
        <AppCard className="space-y-3">
          <div className="flex items-center gap-2">
            <ListChecks className="h-5 w-5 text-primary" />
            <h3 className="font-bold text-foreground">整局流程题</h3>
          </div>
          <p className="text-xs text-muted-foreground">谁向谁进贡、还什么牌、抗不抗贡、升几级。没学过的先上一节短课。</p>
          <div className="grid grid-cols-2 gap-2">
            {(['tribute', 'upgrade'] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => onMatchQuiz(kind)}
                className="min-h-14 rounded-xl border border-border bg-secondary px-2 py-2 text-sm font-bold text-foreground"
              >
                {QUIZ_KIND_NAMES[kind]}
                <span className="block text-[11px] font-normal text-muted-foreground">
                  {training.lessonsDone.includes(kind) ? `难度：${TIER_NAMES[tierFor(training.abilities[kind])]}` : '先上短课'}
                </span>
              </button>
            ))}
          </div>
        </AppCard>

        {([
          { kind: 'saying' as const, title: '口诀题', text: '朋友常说的口诀：什么场景用、口诀怎么说。没学过的先上短课。', icon: <MessageSquareQuote className="h-5 w-5" /> },
          { kind: 'teamplay' as const, title: '配合判断', text: '还贡还哪张、拆不拆牌去压、队友的牌压不压、下家快出完怎么顶、接风先出什么。按教练思路判对错，没学过的先上短课。', icon: <Handshake className="h-5 w-5" /> },
        ]).map((entry) => (
          <button
            key={entry.kind}
            type="button"
            onClick={() => onMatchQuiz(entry.kind)}
            className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-border bg-card p-4 text-left shadow-soft"
          >
            <span className="rounded-xl bg-accent p-2 text-accent-foreground">{entry.icon}</span>
            <span className="min-w-0 flex-1">
              <b className="block text-foreground">{entry.title}</b>
              <span className="block text-xs text-muted-foreground">{entry.text}</span>
              <span className="mt-0.5 block text-[11px] text-muted-foreground">
                {!learned(entry.kind) ? '先上短课' : lessonUpdates(training, KIND_PREREQUISITES[entry.kind]).length > 0
                  ? '短课有新内容，先补上' : `难度：${TIER_NAMES[tierFor(training.abilities[entry.kind])]}`}
              </span>
            </span>
            <ArrowRight className="h-5 w-5 shrink-0 text-muted-foreground" />
          </button>
        ))}

        <AppCard className="space-y-3">
          <div className="flex items-center gap-2">
            <Layers className="h-5 w-5 text-primary" />
            <h3 className="font-bold text-foreground">随机理牌</h3>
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
        </AppCard>

        <button
          type="button"
          onClick={onMemoryReplay}
          className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-border bg-card p-4 text-left shadow-soft"
        >
          <span className="rounded-xl bg-accent p-2 text-accent-foreground"><Brain className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1">
            <b className="block text-foreground">看回放答题</b>
            <span className="block text-xs text-muted-foreground">
              电脑打一段，看完问大王、级牌还剩多少。难度：{TIER_NAMES[tierFor(training.abilities.memory)]}
            </span>
          </span>
          <ArrowRight className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>
      </section>

      <section className="space-y-3">
        <button
          type="button"
          aria-expanded={levelsOpen}
          onClick={() => setLevelsOpen((value) => !value)}
          className="flex w-full items-center justify-between gap-2 text-left"
        >
          <SectionTitle title="入门关卡" subtitle="固定题，通过后解锁下一关；同一题连续答对三次算掌握" />
          {levelsOpen ? <ChevronUp className="h-5 w-5 shrink-0 text-muted-foreground" /> : <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground" />}
        </button>

        {levelsOpen && (
          <>
            <div className="flex gap-2">
              {([
                { id: 'arrange' as const, label: '理牌', icon: <Layers className="h-4 w-4" /> },
                { id: 'memory' as const, label: '记牌', icon: <Brain className="h-4 w-4" /> },
              ]).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLevelTab(tab.id)}
                  className={cn(
                    'flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl text-sm font-bold',
                    levelTab === tab.id ? 'bg-accent text-accent-foreground' : 'bg-secondary text-muted-foreground',
                  )}
                >
                  {tab.icon}
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="space-y-3">
              {levels.map((level) => {
                const key = level.id;
                const status = progress.levels[key]?.status || 'locked';
                const passed = progress.levels[key]?.passedCount || 0;
                const mastered = progress.levels[key]?.masteredCount || 0;
                const total = level.problemIds.length;
                const isLocked = status === 'locked';
                const isMastered = status === 'mastered';
                return (
                  <AppCard key={key} className={cn(isLocked && 'opacity-60')}>
                    <div className="mb-3 flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <div className={cn('rounded-lg p-2', isLocked ? 'bg-secondary' : isMastered ? 'bg-ok/10' : 'bg-accent')}>
                          {isLocked ? <Lock className="h-5 w-5 text-muted-foreground" /> : isMastered ? <CheckCircle2 className="h-5 w-5 text-ok" /> : level.type === 'arrange' ? <Layers className="h-5 w-5 text-primary" /> : <Brain className="h-5 w-5 text-primary" />}
                        </div>
                        <div>
                          <h3 className={cn('font-bold', isLocked ? 'text-muted-foreground' : 'text-foreground')}>
                            第{level.stage}关 · {level.title}
                          </h3>
                          <p className="text-xs text-muted-foreground">{level.description}</p>
                        </div>
                      </div>
                      {isMastered && <Star className="h-5 w-5 fill-warning text-warning" />}
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="mb-1 flex justify-between text-xs text-muted-foreground">
                          <span>{passed}/{total} 通过 · {mastered}/{total} 掌握</span>
                          <span>{isMastered ? '已毕业' : isLocked ? '未解锁' : '进行中'}</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                          <div className={cn('h-full rounded-full', isMastered ? 'bg-ok' : 'bg-primary')} style={{ width: `${(passed / Math.max(total, 1)) * 100}%` }} />
                        </div>
                      </div>
                      {!isLocked && (
                        <AppButton
                          className="shrink-0"
                          onClick={() => (level.type === 'arrange' ? onArrange(key) : onMemory(key))}
                        >
                          开始
                          <ArrowRight className="h-4 w-4" />
                        </AppButton>
                      )}
                    </div>
                  </AppCard>
                );
              })}
            </div>
          </>
        )}
        {!levelsOpen && (
          <p className="text-xs text-muted-foreground">
            点上面展开。固定关卡是入门题；日常更推荐「专项练习」里的随机理牌和回放题。
          </p>
        )}
      </section>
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
