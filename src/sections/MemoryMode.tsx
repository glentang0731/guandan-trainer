import { useState } from 'react';
import { ArrowLeft, CheckCircle2, XCircle, RotateCcw } from 'lucide-react';
import { memoryProblems, getAvailableProblemIds, getProblemById } from '@/lib/pokerData';
import { recordAttempt, updateProblemProgress, loadProgress, getLevelConfig } from '@/lib/storage';
import { recordIntroDailyResult } from '@/lib/dailyTraining';
import { pickNextProblemId } from '@/lib/problemRotation';

interface MemoryModeProps {
  levelKey: string;
  onBack: () => void;
  /** 每日训练指定的题目；答完后显示“继续”并回调 onFinish。 */
  problemId?: string;
  onFinish?: (correct: boolean) => void;
  embedded?: boolean;
}

function getNextProblem(levelKey: string, fixedId?: string) {
  const cfg = getLevelConfig(levelKey);
  const pool = getAvailableProblemIds(cfg?.problemIds || [], loadProgress());
  const pid = fixedId ?? pickNextProblemId(levelKey, pool);
  return (pid && getProblemById(memoryProblems, pid)) || memoryProblems[0];
}

export function MemoryMode({ levelKey, onBack, problemId, onFinish, embedded = false }: MemoryModeProps) {
  const levelConfig = getLevelConfig(levelKey);
  const [problem, setProblem] = useState(() => getNextProblem(levelKey, problemId));
  const [selected, setSelected] = useState<number | null>(null);
  const [phase, setPhase] = useState<'answering' | 'submitted'>('answering');
  const [progress, setProgress] = useState(loadProgress);
  const [startTime, setStartTime] = useState(() => Date.now());

  const reset = () => {
    setProblem(getNextProblem(levelKey));
    setSelected(null);
    setPhase('answering');
    setProgress(loadProgress());
    setStartTime(Date.now());
  };

  const submit = () => {
    if (selected === null || phase !== 'answering') return;
    const correct = selected === problem.correctIndex;
    const elapsedMs = Math.max(0, Date.now() - startTime);
    recordAttempt({
      id: `${problem.id}-${Date.now()}`,
      type: 'memory',
      problemId: problem.id,
      correct,
      timestamp: Date.now(),
      timeSpent: Math.round(elapsedMs / 1000),
    });
    if (!embedded) recordIntroDailyResult('memory', correct, elapsedMs);
    updateProblemProgress(problem.id, 'memory', correct, levelKey);
    setProgress(loadProgress());
    setPhase('submitted');
  };

  const levelStatus = progress.levels[levelKey];

  return (
    <div className={embedded ? 'space-y-4 rounded-2xl bg-[#0f2818] p-3 text-white shadow-soft' : 'space-y-4 pb-2 text-white'}>
      <div className="flex items-center gap-3">
        {!embedded && (
          <button type="button" onClick={onBack} aria-label={onFinish ? '暂停，回到首页' : '返回训练中心'} className="min-h-11 min-w-11 p-2 rounded-lg bg-white/10 hover:bg-white/20 transition-colors shrink-0">
            <ArrowLeft className="w-5 h-5" />
          </button>
        )}
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-white truncate">记牌特训 · 第{levelConfig?.stage}关</h2>
          <p className="text-xs text-gray-400">{levelConfig?.title}</p>
        </div>
      </div>

      {levelStatus && (
        <div className="bg-[#1a3d26] rounded-xl p-3 border border-[#2a6b40]/30">
          <div className="flex justify-between text-xs text-gray-400 mb-1">
            <span>关卡进度</span>
            <span>{levelStatus.masteredCount}/{levelConfig?.problemIds.length} 掌握</span>
          </div>
          <div className="h-2 bg-[#0f2818] rounded-full overflow-hidden">
            <div className="h-full bg-blue-500 rounded-full transition-all" style={{ width: `${(levelStatus.masteredCount / (levelConfig?.problemIds.length || 1)) * 100}%` }} />
          </div>
        </div>
      )}

      <div className="bg-[#1a3d26] rounded-2xl p-5 border border-[#2a6b40]/50">
        <p className="text-white text-base leading-relaxed font-medium">{problem.question}</p>
      </div>

      <div className="space-y-2">
        {problem.options.map((opt, idx) => {
          const isSelected = selected === idx;
          const isCorrect = idx === problem.correctIndex;
          const showResult = phase === 'submitted';
          const correctClass = showResult && isCorrect ? 'bg-green-600/30 border-green-500 text-green-300' : '';
          const wrongClass = showResult && isSelected && !isCorrect ? 'bg-red-600/30 border-red-500 text-red-300' : '';
          const selectedClass = !showResult && isSelected ? 'bg-blue-500/20 border-blue-400 text-blue-300' : 'bg-[#1a3d26] border-[#2a6b40]/50 text-white';

          return (
            <button
              key={idx}
              type="button"
              disabled={phase === 'submitted'}
              onClick={() => phase === 'answering' && setSelected(idx)}
              className={`min-h-11 w-full text-left p-4 rounded-xl border transition-all ${correctClass || wrongClass || selectedClass}`}
            >
              <div className="flex items-center gap-3">
                <span className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center text-xs font-bold shrink-0">
                  {String.fromCharCode(65 + idx)}
                </span>
                <span className="text-sm">{opt}</span>
                {showResult && isCorrect && <CheckCircle2 className="w-5 h-5 text-green-400 ml-auto shrink-0" />}
                {showResult && isSelected && !isCorrect && <XCircle className="w-5 h-5 text-red-400 ml-auto shrink-0" />}
              </div>
            </button>
          );
        })}
      </div>

      {phase === 'answering' ? (
        <button
          type="button"
          onClick={submit}
          disabled={selected === null}
          className="min-h-11 w-full py-3 rounded-xl bg-blue-500 text-white font-bold disabled:opacity-40"
        >
          确认答案
        </button>
      ) : (
        <div className="space-y-3">
          <div className={`rounded-xl p-4 border ${selected === problem.correctIndex ? 'bg-green-900/30 border-green-500/30' : 'bg-red-900/30 border-red-500/30'}`}>
            <div className="flex items-center gap-2 mb-2">
              {selected === problem.correctIndex ? (
                <CheckCircle2 className="w-5 h-5 text-green-400" />
              ) : (
                <XCircle className="w-5 h-5 text-red-400" />
              )}
              <span className={`font-bold ${selected === problem.correctIndex ? 'text-green-400' : 'text-red-400'}`}>
                {selected === problem.correctIndex
                  ? `回答正确 · 连续正确 ${Math.min(progress.problemMap[problem.id]?.correctStreak ?? 0, 3)}/3${progress.problemMap[problem.id]?.status === 'mastered' ? ' · 已掌握' : ' · 已通过'}`
                  : '回答错误 · 连续正确已重置'}
              </span>
            </div>
            <p className="text-sm text-gray-300 leading-relaxed">{problem.explanation}</p>
          </div>
          {onFinish ? (
            <button type="button" onClick={() => onFinish(selected === problem.correctIndex)} className="min-h-11 w-full rounded-xl bg-white/10 py-3 font-medium text-white">
              继续今天的训练
            </button>
          ) : (
            <button type="button" onClick={reset} className="min-h-11 w-full py-3 rounded-xl bg-white/10 text-white font-medium flex items-center justify-center gap-2">
              <RotateCcw className="w-4 h-4" />
              再来一题
            </button>
          )}
        </div>
      )}
    </div>
  );
}
