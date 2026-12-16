import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { AppButton, AppCard, SegmentBars, SubHeader } from '@/components/app';
import { generateQuiz } from '@/domain/quiz';
import {
  countedMs,
  levelKeyForProblem,
  recordItemResult,
  SEGMENT_NAMES,
  segmentProgress,
  summarizeSession,
  supplementFrom,
} from '@/lib/dailyTraining';
import { applyActiveToday, applyQuizAnswer, loadStats, loadTraining, updateStoredData } from '@/lib/storage';
import type { PlannedItem, SessionState, TrainingData } from '@/types/training';
import { ArrangeMode } from './ArrangeMode';
import { LessonView } from './LessonView';
import { MemoryMode } from './MemoryMode';
import { ChoiceQuizView, FindQuizView } from './QuizViews';
import { RandomArrange } from './RandomArrange';
import { CoachTable } from './CoachTable';
import { dealArrangeHand } from '@/domain/arrangeDeal';
import { generateReplay } from '@/domain/memoryReplay';
import { ReplayQuiz } from './MemoryReplay';

function formatDuration(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function completedMs(session: SessionState): number {
  return session.results.reduce((sum, result, index) => sum + countedMs(session.items[index]?.item, result.ms), 0);
}

function SessionHeader({ session, startedAt, onPause }: { session: SessionState; startedAt: number; onPause: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const current = session.items[session.index]?.segment;
  const segments = segmentProgress(session).map((segment) => ({
    key: segment.segment,
    label: SEGMENT_NAMES[segment.segment],
    done: segment.done,
    total: segment.total,
    current: segment.segment === current,
  }));
  return (
    <SubHeader
      title={session.short ? '今天的 10 分钟' : '今天的训练'}
      meta={`已练 ${formatDuration(completedMs(session) + countedMs(session.items[session.index]?.item, now - startedAt))} · 第 ${session.index + 1}/${session.items.length} 项`}
      onClose={onPause}
      closeLabel="暂停"
      progress={<SegmentBars segments={segments} />}
    />
  );
}

function ItemContent({ planned, lessonRevisions, saveKey, onResult, onPause }: {
  planned: PlannedItem;
  lessonRevisions: TrainingData['lessonRevisions'];
  saveKey: string;
  onResult: (correct: boolean | null, ms: number) => void;
  onPause: () => void;
}) {
  const [startedAt] = useState(() => Date.now());
  const { item } = planned;
  const quiz = useMemo(() => (item.type === 'quiz' ? generateQuiz(item.kind, item.seed, item.tier) : null), [item]);
  const deal = useMemo(() => (item.type === 'randomArrange' ? dealArrangeHand(item.seed, item.tier) : null), [item]);
  const replay = useMemo(() => (item.type === 'replay' ? generateReplay(item.seed, item.tier) : null), [item]);
  switch (item.type) {
    case 'lesson':
      return <LessonView lessonId={item.lessonId} fromRevision={supplementFrom({ lessonRevisions }, item.lessonId, item.fromRevision)} onDone={() => onResult(null, Date.now() - startedAt)} />;
    case 'arrange':
      return <ArrangeMode levelKey={levelKeyForProblem(item.problemId)} problemId={item.problemId} embedded onBack={onPause}
        onFinish={(correct) => onResult(correct, Date.now() - startedAt)} />;
    case 'randomArrange':
      return <RandomArrange deal={deal!} embedded onBack={onPause} finishLabel="继续今天的训练"
        onFinish={(passed, ms) => onResult(passed, ms)} />;
    case 'memory':
      return <MemoryMode levelKey={levelKeyForProblem(item.problemId)} problemId={item.problemId} embedded onBack={onPause}
        onFinish={(correct) => onResult(correct, Date.now() - startedAt)} />;
    case 'replay':
      return <ReplayQuiz replay={replay!} onDone={(answer) => onResult(answer.correct, answer.ms)} />;
    case 'table':
      return <CoachTable seed={item.seed} saveKey={saveKey} embedded onPause={onPause} finishLabel="继续今天的训练"
        onFinish={(won, ms) => onResult(won, ms)} />;
    case 'quiz':
      if (quiz?.mode === 'find') return <FindQuizView quiz={quiz} review={item.review} onDone={(answer) => onResult(answer.correct, answer.ms)} />;
      if (quiz?.mode === 'choice') return <ChoiceQuizView quiz={quiz} review={item.review} onDone={(answer) => onResult(answer.correct, answer.ms)} />;
      return null;
  }
}

function SummaryView({ data, onExit }: { data: TrainingData; onExit: () => void }) {
  const summary = summarizeSession(data.session!, data);
  return (
    <div className="space-y-4">
      <AppCard className="border-ok/25 bg-ok/10">
        <p className="flex items-center gap-2 text-lg font-bold text-ok-foreground">
          <CheckCircle2 className="h-6 w-6" />今天练完了
        </p>
        <p className="mt-1 text-sm text-foreground/90">
          答对 {summary.correct}/{summary.answered} 题 · 用时约 {Math.max(1, Math.round(summary.totalMs / 60000))} 分钟
        </p>
        {summary.lessons.length > 0 && <p className="mt-1 text-sm text-muted-foreground">学了：{summary.lessons.join('、')}</p>}
        {summary.tables.played > 0 && (
          <p className="mt-1 text-sm text-muted-foreground">
            教练牌桌打了 {summary.tables.played} 副，你们队头游 {summary.tables.won} 副。
          </p>
        )}
      </AppCard>
      <AppCard>
        <h3 className="text-sm font-bold text-muted-foreground">各项表现</h3>
        <div className="mt-2 space-y-2">
          {summary.byAbility.map((line) => (
            <div key={line.key} className="flex justify-between text-sm">
              <span className="text-foreground">{line.name}{summary.weakest?.key === line.key ? '（最需要加强）' : ''}</span>
              <span className="text-muted-foreground">{line.correct}/{line.answered}</span>
            </div>
          ))}
        </div>
      </AppCard>
      <AppCard className="border-warning/25 bg-warning/10">
        <p className="text-sm text-warning-foreground">{summary.tomorrow}</p>
      </AppCard>
      <AppButton block onClick={onExit}>回到首页</AppButton>
    </div>
  );
}

export function DailyTraining({ onExit }: { onExit: () => void }) {
  const [data, setData] = useState<TrainingData>(loadTraining);
  const [itemStartedAt, setItemStartedAt] = useState(() => Date.now());
  const session = data.session;
  if (!session) return null;
  if (session.index >= session.items.length) return <SummaryView data={data} onExit={onExit} />;

  const planned = session.items[session.index];
  const onResult = (correct: boolean | null, ms: number) => {
    const next = recordItemResult(loadTraining(), { correct, ms }, Date.now());
    const countQuiz = ['quiz', 'randomArrange', 'replay'].includes(planned.item.type) && correct !== null;
    const statsPatch = countQuiz
      ? { stats: applyQuizAnswer(loadStats(), correct) }
      : planned.item.type === 'table'
        ? { stats: applyActiveToday(loadStats()) }
        : {};
    updateStoredData({ training: next, ...statsPatch });
    setData(next);
    setItemStartedAt(Date.now());
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="space-y-4">
      <SessionHeader key={session.index} session={session} startedAt={itemStartedAt} onPause={onExit} />
      <ItemContent key={`${session.id}-${session.index}`} planned={planned} lessonRevisions={data.lessonRevisions} saveKey={`${session.id}-${session.index}`} onResult={onResult} onPause={onExit} />
    </div>
  );
}
