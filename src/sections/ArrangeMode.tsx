import { useState, useCallback, useMemo } from 'react';
import { ArrowLeft, RotateCcw, CheckCircle2, XCircle, Lightbulb, AlertCircle } from 'lucide-react';
import { CardTable } from '@/components/CardTable';
import { CardView } from '@/components/CardView';
import { arrangeProblems, getAvailableProblemIds, getProblemById, validateHand } from '@/lib/pokerData';
import { recordAttempt, updateProblemProgress, loadProgress, getLevelConfig } from '@/lib/storage';
import type { Card } from '@/types/guandan';

interface ArrangeModeProps {
  levelKey: string;
  onBack: () => void;
}

export function ArrangeMode({ levelKey, onBack }: ArrangeModeProps) {
  const [problem, setProblem] = useState(() => {
    const cfg = getLevelConfig(levelKey);
    const pool = getAvailableProblemIds(cfg?.problemIds || [], loadProgress());
    const pid = pool[Math.floor(Math.random() * pool.length)];
    return getProblemById(arrangeProblems, pid) || arrangeProblems[0];
  });
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [userHands, setUserHands] = useState<{ cards: Card[]; label: string }[]>([]);
  const [phase, setPhase] = useState<'arranging' | 'submitted' | 'next'>('arranging');
  const [feedback, setFeedback] = useState<string>('');
  const [isCorrect, setIsCorrect] = useState(false);
  const [progress, setProgress] = useState(loadProgress);
  const [startTime, setStartTime] = useState(() => Date.now());
  const [handAnalyses, setHandAnalyses] = useState<{ idx: number; cards: Card[]; validation: { valid: boolean; type: string } }[]>([]);
  const [showOptimal, setShowOptimal] = useState(false);

  const reset = useCallback(() => {
    const cfg = getLevelConfig(levelKey);
    const pool = getAvailableProblemIds(cfg?.problemIds || [], loadProgress());
    const pid = pool[Math.floor(Math.random() * pool.length)];
    const newProblem = getProblemById(arrangeProblems, pid) || arrangeProblems[0];
    setProblem(newProblem);
    setSelectedIndices([]);
    setUserHands([]);
    setPhase('arranging');
    setFeedback('');
    setIsCorrect(false);
    setHandAnalyses([]);
    setShowOptimal(false);
    setProgress(loadProgress());
    setStartTime(Date.now());
  }, [levelKey]);

  const toggleCard = (idx: number) => {
    if (phase !== 'arranging') return;
    if (usedIndices.has(idx)) return; // already assigned
    setSelectedIndices(prev =>
      prev.includes(idx) ? prev.filter(i => i !== idx) : [...prev, idx]
    );
  };

  const confirmHand = () => {
    if (selectedIndices.length === 0) return;
    const hand = selectedIndices.map(i => problem.cards[i]);
    const labels = ['单张', '对子', '三张', '炸弹/三带二', '顺子', '连对/钢板', '7张+', '8张+'];
    const handLabel = labels[Math.min(hand.length - 1, labels.length - 1)] || `${hand.length}张`;
    setUserHands(prev => [...prev, { cards: hand, label: handLabel }]);
    setSelectedIndices([]);
  };

  const undoLastHand = () => {
    if (userHands.length === 0) return;
    setUserHands(prev => prev.slice(0, -1));
  };

  const assignedCount = userHands.reduce((sum, h) => sum + h.cards.length, 0);
  const allAssigned = assignedCount === 27;

  const usedIndices = (() => {
    const used = new Set<number>();
    userHands.forEach((hand) => {
      hand.cards.forEach(card => {
        const idx = problem.cards.findIndex(
          (c, ci) => !used.has(ci) && c.rank === card.rank && c.suit === card.suit && (c.isWild === card.isWild)
        );
        if (idx >= 0) used.add(idx);
      });
    });
    return used;
  })();

  const handLabels = useMemo(() => {
    const map: Record<number, string> = {};
    const used = new Set<number>();
    userHands.forEach((hand, hIdx) => {
      hand.cards.forEach(card => {
        const idx = problem.cards.findIndex(
          (c, ci) => !used.has(ci) && c.rank === card.rank && c.suit === card.suit && (c.isWild === card.isWild)
        );
        if (idx >= 0) {
          used.add(idx);
          map[idx] = `${hIdx + 1}`;
        }
      });
    });
    return map;
  }, [userHands, problem]);

  const submit = () => {
    if (!allAssigned) return;

    // Validate each hand's card type
    const invalidHands: { idx: number; type: string }[] = [];
    userHands.forEach((hand, idx) => {
      const result = validateHand(hand.cards, problem.level);
      if (!result.valid) {
        invalidHands.push({ idx: idx + 1, type: result.type });
      }
    });

    // Build per-hand analysis
    const analyses = userHands.map((hand, idx) => ({
      idx: idx + 1,
      cards: hand.cards,
      validation: validateHand(hand.cards, problem.level),
    }));
    setHandAnalyses(analyses);

    if (invalidHands.length > 0) {
      const details = invalidHands.map(h => `第${h.idx}手(${h.type})`).join('、');
      setFeedback(`以下手牌不合法，请重新分配：${details}`);
      setIsCorrect(false);
      setPhase('submitted');
      return;
    }

    const handCount = userHands.length;
    const optimal = problem.optimalCount;

    // Arrange: must be <= optimal to count as correct
    const correct = handCount <= optimal;
    let msg = '';

    if (handCount <= optimal) {
      msg = `优秀！你理成了 ${handCount} 手，达到了最优水平（最优 ${optimal} 手）。`;
    } else if (handCount <= optimal + 1) {
      msg = `不错！你理了 ${handCount} 手，接近最优（${optimal} 手）。再想想哪里还能合并？`;
    } else if (handCount <= optimal + 3) {
      msg = `还有优化空间。你理了 ${handCount} 手，最优约 ${optimal} 手。试试找更大的连对或钢板？`;
    } else {
      msg = `需要多练习。你理了 ${handCount} 手，最优约 ${optimal} 手。建议先找炸弹，再凑顺子/连对/钢板。`;
    }

    setIsCorrect(correct);
    setFeedback(msg);
    setPhase('submitted');

    recordAttempt({
      id: `${problem.id}-${Date.now()}`,
      type: 'arrange',
      problemId: problem.id,
      correct,
      timestamp: Date.now(),
      timeSpent: Math.round((Date.now() - startTime) / 1000),
    });

    updateProblemProgress(problem.id, 'arrange', correct, levelKey);
    setProgress(loadProgress());
  };

  const levelInfo = getLevelConfig(levelKey);
  const levelStatus = progress.levels[levelKey];

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center gap-3">
        <button onClick={onBack} className="p-2 rounded-lg bg-white/10 hover:bg-white/20 transition-colors shrink-0">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-white truncate">理牌工坊 · 第{levelInfo?.stage}关</h2>
          <p className="text-xs text-gray-400">{levelInfo?.title} · 打 {problem.level} · 红桃{problem.level}为逢人配</p>
        </div>
      </div>

      {/* Level progress */}
      {levelStatus && (
        <div className="bg-[#1a3d26] rounded-xl p-3 border border-[#2a6b40]/30">
          <div className="flex justify-between text-xs text-gray-400 mb-1">
            <span>关卡进度</span>
            <span>{levelStatus.masteredCount}/{levelInfo?.problemIds.length} 掌握</span>
          </div>
          <div className="h-2 bg-[#0f2818] rounded-full overflow-hidden">
            <div className="h-full bg-yellow-500 rounded-full transition-all" style={{ width: `${(levelStatus.masteredCount / (levelInfo?.problemIds.length || 1)) * 100}%` }} />
          </div>
        </div>
      )}

      {/* Counter */}
      <div className="flex items-center justify-between bg-[#1a3d26] rounded-xl px-4 py-2 border border-[#2a6b40]/30">
        <span className="text-sm text-gray-300">已分配</span>
        <span className={`text-lg font-bold ${allAssigned ? 'text-green-400' : 'text-yellow-400'}`}>
          {assignedCount}<span className="text-gray-500 text-sm">/27</span>
        </span>
        <span className="text-sm text-gray-300">已分{userHands.length}手</span>
      </div>

      {/* Card Pool */}
      <CardTable
        cards={problem.cards}
        subtitle={phase === 'arranging' ? '点击选牌，已分配的牌会变暗' : undefined}
        onCardClick={toggleCard}
        selectedIndices={selectedIndices}
        disabledIndices={Array.from(usedIndices)}
        handLabels={handLabels}
        size="sm"
      />

      {/* Selected hand preview */}
      {selectedIndices.length > 0 && phase === 'arranging' && (
        <div className="bg-yellow-900/20 rounded-xl p-3 border border-yellow-500/30">
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm text-yellow-300">当前选择 ({selectedIndices.length}张)</span>
            <div className="flex gap-2">
              <button onClick={() => setSelectedIndices([])} className="text-xs px-2 py-1 rounded bg-white/10 text-gray-300">清空</button>
              <button onClick={confirmHand} className="text-xs px-3 py-1 rounded bg-yellow-500 text-black font-bold">确认组成一手</button>
            </div>
          </div>
          <div className="flex flex-wrap gap-1">
            {selectedIndices.map(i => (
              <CardView key={i} card={problem.cards[i]} size="sm" />
            ))}
          </div>
        </div>
      )}

      {/* User hands - CardView display */}
      {userHands.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-xs text-gray-400 font-bold uppercase tracking-wider">已分好的手牌</h4>
          {userHands.map((hand, idx) => (
            <div key={idx} className="bg-[#1a3d26] rounded-xl p-3 border border-[#2a6b40]/30">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-gray-400">第{idx + 1}手 · {hand.label}</span>
                <span className="text-xs text-gray-500">{hand.cards.length}张</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {hand.cards.map((c, ci) => (
                  <CardView key={ci} card={c} size="sm" />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Actions */}
      {phase === 'arranging' && (
        <div className="space-y-3">
          <div className="flex gap-3">
            <button onClick={undoLastHand} disabled={userHands.length === 0} className="flex-1 py-3 rounded-xl bg-white/10 text-white font-medium disabled:opacity-30">
              撤销上一手
            </button>
            <button
              onClick={submit}
              disabled={!allAssigned}
              className={`flex-1 py-3 rounded-xl font-bold transition-colors ${
                allAssigned
                  ? 'bg-yellow-500 text-black hover:bg-yellow-400'
                  : 'bg-gray-600 text-gray-400 cursor-not-allowed'
              }`}
            >
              {allAssigned ? '提交评分' : `还有 ${27 - assignedCount} 张牌未分配`}
            </button>
          </div>
          {!allAssigned && (
            <div className="flex items-center gap-2 text-xs text-yellow-500/80 justify-center">
              <AlertCircle className="w-4 h-4" />
              <span>牌没分完，无法提交</span>
            </div>
          )}
          {feedback && phase === 'arranging' && (
            <div className="flex items-start gap-2 text-xs text-red-400 bg-red-900/20 rounded-lg p-3 border border-red-500/30">
              <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{feedback}</span>
            </div>
          )}
        </div>
      )}

      {/* Feedback - Per-hand Analysis */}
      {phase === 'submitted' && (
        <div className="space-y-3">
          {/* Summary Banner */}
          <div className={`rounded-xl p-4 border ${isCorrect ? 'bg-green-900/30 border-green-500/30' : 'bg-yellow-900/20 border-yellow-500/30'}`}>
            <div className="flex items-center gap-2 mb-2">
              {isCorrect ? <CheckCircle2 className="w-5 h-5 text-green-400" /> : <XCircle className="w-5 h-5 text-yellow-400" />}
              <span className={`font-bold ${isCorrect ? 'text-green-400' : 'text-yellow-400'}`}>
                {isCorrect ? '达到优秀，掌握+1' : '未达到优秀，继续练习'}
              </span>
            </div>
            <p className="text-sm text-gray-300 leading-relaxed">{feedback}</p>
          </div>

          {/* Per-hand Analysis */}
          <div className="space-y-2">
            <h4 className="text-xs text-gray-400 font-bold uppercase tracking-wider">系统逐手判定</h4>
            {handAnalyses.map((a) => (
              <div key={a.idx} className={`bg-[#1a3d26] rounded-xl p-3 border ${a.validation.valid ? 'border-[#2a6b40]/30' : 'border-red-500/30 bg-red-900/10'}`}>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className={`text-xs font-bold ${a.validation.valid ? 'text-green-400' : 'text-red-400'}`}>
                      {a.validation.valid ? '✓' : '✗'} 第{a.idx}手 · {a.validation.type}
                    </span>
                  </div>
                  <span className="text-xs text-gray-500">{a.cards.length}张</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {a.cards.map((c, ci) => (
                    <CardView key={ci} card={c} size="sm" />
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Optimal Solution Toggle */}
          <button
            onClick={() => setShowOptimal(!showOptimal)}
            className="w-full py-2 rounded-lg bg-white/5 text-sm text-gray-400 hover:bg-white/10 transition-colors flex items-center justify-center gap-2"
          >
            <Lightbulb className="w-4 h-4 text-yellow-400" />
            {showOptimal ? '收起参考最优解' : '查看参考最优解'}
          </button>
          {showOptimal && (
            <div className="bg-[#1a3d26] rounded-xl p-4 border border-[#2a6b40]/30">
              <p className="text-sm text-gray-300 leading-relaxed">{problem.explanation}</p>
            </div>
          )}

          <button onClick={reset} className="w-full py-3 rounded-xl bg-white/10 text-white font-medium flex items-center justify-center gap-2">
            <RotateCcw className="w-4 h-4" />
            再来一题
          </button>
        </div>
      )}

      {/* Tips */}
      <div className="bg-[#1a3d26] rounded-xl p-4 border border-[#2a6b40]/30">
        <div className="flex items-center gap-2 mb-2">
          <Lightbulb className="w-4 h-4 text-yellow-400" />
          <span className="text-sm font-bold text-yellow-400">理牌口诀</span>
        </div>
        <ul className="text-xs text-gray-400 space-y-1 list-disc list-inside">
          <li>先找炸弹，再凑顺子/连对/钢板</li>
          <li>逢人配优先配炸弹，其次配顺子</li>
          <li>小对子绑进三带二，大对子留着走公交</li>
          <li>理完默数27张，零漏牌是底线</li>
        </ul>
      </div>
    </div>
  );
}
