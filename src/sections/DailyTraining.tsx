import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Pause } from 'lucide-react';
import { generateQuiz } from '@/domain/quiz';
import {
  countedMs,
  levelKeyForProblem,
  recordItemResult,
  SEGMENT_NAMES,
  segmentProgress,
  summarizeSession,
} from '@/lib/dailyTraining';
import { loadTraining, recordQuizAnswer, saveTraining } from '@/lib/storage';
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
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-white">{session.short ? '今天的 10 分钟' : '今天的训练'}</h2>
          <p className="text-xs text-gray-400">已练 {formatDuration(completedMs(session) + countedMs(session.items[session.index]?.item, now - startedAt))} · 第 {session.index + 1}/{session.items.length} 项</p>
        </div>
        <button type="button" onClick={onPause} className="flex min-h-11 items-center gap-1 rounded-lg bg-white/10 px-3 text-sm text-gray-200">
          <Pause className="h-4 w-4" />暂停
        </button>
      </div>
      <div className="flex gap-1.5" aria-label="训练进度">
        {segmentProgress(session).map((segment) => (
          <div key={segment.segment} className="flex-1">
            <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-yellow-400" style={{ width: `${(segment.done / segment.total) * 100}%` }} />
            </div>
            <p className={`mt-1 text-[11px] ${segment.segment === current ? 'font-bold text-yellow-300' : 'text-gray-400'}`}>
              {SEGMENT_NAMES[segment.segment]} {segment.done}/{segment.total}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

function ItemContent({ planned, saveKey, onResult, onPause }: {
  planned: PlannedItem;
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
      return <LessonView lessonId={item.lessonId} onDone={() => onResult(null, Date.now() - startedAt)} />;
    case 'arrange':
      return <ArrangeMode levelKey={levelKeyForProblem(item.problemId)} problemId={item.problemId} onBack={onPause}
        onFinish={(correct) => onResult(correct, Date.now() - startedAt)} />;
    case 'randomArrange':
      return <RandomArrange deal={deal!} onBack={onPause} finishLabel="继续今天的训练"
        onFinish={(passed, ms) => onResult(passed, ms)} />;
    case 'memory':
      return <MemoryMode levelKey={levelKeyForProblem(item.problemId)} problemId={item.problemId} onBack={onPause}
        onFinish={(correct) => onResult(correct, Date.now() - startedAt)} />;
    case 'replay':
      return <ReplayQuiz replay={replay!} onDone={(answer) => onResult(answer.correct, answer.ms)} />;
    case 'table':
      return <CoachTable seed={item.seed} saveKey={saveKey} onPause={onPause} finishLabel="继续今天的训练"
        onFinish={(won, ms) => onResult(won, ms)} />;
    case 'quiz':
      if (quiz?.mode === 'find') return <FindQuizView quiz={quiz} review={item.review} onDone={(answer) => onResult(answer.correct, answer.ms)} />;
      if (quiz?.mode === 'choice') return <ChoiceQuizView quiz={quiz} review={item.review} onDone={(answer) => onResult(answer.correct, answer.ms)} />;
      return null;
  }
}

function SummaryView({ data, onExit }: { data: TrainingData; onExit: () => void }) {
  const summary = summarizeSession(data.session!, data.lessonsDone);
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-green-500/30 bg-green-900/20 p-4">
        <p className="flex items-center gap-2 text-lg font-bold text-green-300"><CheckCircle2 className="h-6 w-6" />今天练完了</p>
        <p className="mt-1 text-sm text-gray-200">
          答对 {summary.correct}/{summary.answered} 题 · 用时约 {Math.max(1, Math.round(summary.totalMs / 60000))} 分钟
        </p>
        {summary.lessons.length > 0 && <p className="mt-1 text-sm text-gray-300">学了：{summary.lessons.join('、')}</p>}
        {summary.tables.played > 0 && <p className="mt-1 text-sm text-gray-300">教练牌桌打了 {summary.tables.played} 副，你们队头游 {summary.tables.won} 副。</p>}
      </div>
      <div className="space-y-2 rounded-xl bg-[#1a3d26] p-4">
        <h3 className="text-sm font-bold text-gray-300">各项表现</h3>
        {summary.byAbility.map((line) => (
          <div key={line.key} className="flex justify-between text-sm">
            <span className="text-gray-200">{line.name}{summary.weakest?.key === line.key ? '（最需要加强）' : ''}</span>
            <span className="text-gray-300">{line.correct}/{line.answered}</span>
          </div>
        ))}
      </div>
      <p className="rounded-xl border border-yellow-500/30 bg-yellow-900/20 p-3 text-sm text-yellow-100">{summary.tomorrow}</p>
      <button type="button" onClick={onExit} className="min-h-11 w-full rounded-xl bg-yellow-500 font-bold text-black">回到首页</button>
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
    saveTraining(next);
    if (['quiz', 'randomArrange', 'replay'].includes(planned.item.type) && correct !== null) recordQuizAnswer(correct);
    setData(next);
    setItemStartedAt(Date.now());
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="space-y-4">
      <SessionHeader key={session.index} session={session} startedAt={itemStartedAt} onPause={onExit} />
      <ItemContent key={`${session.id}-${session.index}`} planned={planned} saveKey={`${session.id}-${session.index}`} onResult={onResult} onPause={onExit} />
    </div>
  );
}
