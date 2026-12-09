import { useState } from 'react';
import { ArrowLeft, CheckCircle2, XCircle, RotateCcw, Users } from 'lucide-react';
import { decisionProblems, getAvailableProblemIds, getProblemById } from '@/lib/pokerData';
import { recordAttempt, updateProblemProgress, loadProgress, getLevelConfig } from '@/lib/storage';
import { CardTable } from '@/components/CardTable';

interface DecisionModeProps {
  levelKey: string;
  onBack: () => void;
}

export function DecisionMode({ levelKey, onBack }: DecisionModeProps) {
  const levelConfig = getLevelConfig(levelKey);
  const [problem, setProblem] = useState(() => {
    const cfg = getLevelConfig(levelKey);
    const pool = getAvailableProblemIds(cfg?.problemIds || [], loadProgress());
    const pid = pool[Math.floor(Math.random() * pool.length)];
    return getProblemById(decisionProblems, pid) || decisionProblems[0];
  });
  const [selected, setSelected] = useState<number | null>(null);
  const [phase, setPhase] = useState<'answering' | 'submitted'>('answering');
  const [progress, setProgress] = useState(loadProgress);
  const [startTime, setStartTime] = useState(() => Date.now());

  const reset = () => {
    const cfg = getLevelConfig(levelKey);
    const pool = getAvailableProblemIds(cfg?.problemIds || [], loadProgress());
    const pid = pool[Math.floor(Math.random() * pool.length)];
    setProblem(getProblemById(decisionProblems, pid) || decisionProblems[0]);
    setSelected(null);
    setPhase('answering');
    setProgress(loadProgress());
    setStartTime(Date.now());
  };

  const submit = () => {
    if (selected === null) return;
    const correct = selected === problem.correctIndex;
    recordAttempt({
      id: `${problem.id}-${Date.now()}`,
      type: 'decision',
      problemId: problem.id,
      correct,
      timestamp: Date.now(),
      timeSpent: Math.round((Date.now() - startTime) / 1000),
    });
    updateProblemProgress(problem.id, 'decision', correct, levelKey);
    setProgress(loadProgress());
    setPhase('submitted');
  };

  const levelStatus = progress.levels[levelKey];

  return (
    <div className="-mx-4 min-h-[calc(100vh-2rem)] space-y-4 bg-[#0f2818] px-4 py-3 text-white">
      <div className="flex items-center gap-3">
        <button onClick={onBack} className="p-2 rounded-lg bg-white/10 hover:bg-white/20 transition-colors shrink-0">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-white truncate">残局决策室 · 第{levelConfig?.stage}关</h2>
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
            <div className="h-full bg-red-500 rounded-full transition-all" style={{ width: `${(levelStatus.masteredCount / (levelConfig?.problemIds.length || 1)) * 100}%` }} />
          </div>
        </div>
      )}

      <div className="bg-[#1a3d26] rounded-2xl p-4 border border-[#2a6b40]/50">
        <p className="text-white text-sm leading-relaxed">{problem.scenario}</p>
      </div>

      <CardTable cards={problem.yourHand} title="你的手牌" size="sm" />

      <div className="bg-[#1a3d26] rounded-xl p-4 border border-[#2a6b40]/30">
        <div className="flex items-center gap-2 mb-3">
          <Users className="w-4 h-4 text-blue-400" />
          <span className="text-sm font-bold text-blue-400">牌桌局势</span>
        </div>
        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="bg-[#0f2818] rounded-lg p-2">
            <div className="text-xs text-gray-400">队友</div>
            <div className="text-lg font-bold text-green-400">{problem.teammateCards}张</div>
          </div>
          <div className="bg-[#0f2818] rounded-lg p-2">
            <div className="text-xs text-gray-400">敌方A</div>
            <div className="text-lg font-bold text-red-400">{problem.enemyCards[0]}张</div>
          </div>
          <div className="bg-[#0f2818] rounded-lg p-2">
            <div className="text-xs text-gray-400">敌方B</div>
            <div className="text-lg font-bold text-red-400">{problem.enemyCards[1]}张</div>
          </div>
        </div>
      </div>

      <div className="text-sm font-medium text-gray-300">轮到你出牌，你该怎么做？</div>

      <div className="space-y-2">
        {problem.options.map((opt, idx) => {
          const isSelected = selected === idx;
          const isCorrect = idx === problem.correctIndex;
          const showResult = phase === 'submitted';
          const correctClass = showResult && isCorrect ? 'bg-green-600/30 border-green-500 text-green-300' : '';
          const wrongClass = showResult && isSelected && !isCorrect ? 'bg-red-600/30 border-red-500 text-red-300' : '';
          const selectedClass = !showResult && isSelected ? 'bg-red-500/20 border-red-400 text-red-300' : 'bg-[#1a3d26] border-[#2a6b40]/50 text-white';

          return (
            <button
              key={idx}
              disabled={phase === 'submitted'}
              onClick={() => phase === 'answering' && setSelected(idx)}
              className={`w-full text-left p-4 rounded-xl border transition-all ${correctClass || wrongClass || selectedClass}`}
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
          onClick={submit}
          disabled={selected === null}
          className="w-full py-3 rounded-xl bg-red-500 text-white font-bold disabled:opacity-40"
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
                {selected === problem.correctIndex ? '决策正确，掌握+1' : '决策失误'}
              </span>
            </div>
            <p className="text-sm text-gray-300 leading-relaxed">{problem.explanation}</p>
          </div>
          <button onClick={reset} className="w-full py-3 rounded-xl bg-white/10 text-white font-medium flex items-center justify-center gap-2">
            <RotateCcw className="w-4 h-4" />
            再来一局
          </button>
        </div>
      )}
    </div>
  );
}
