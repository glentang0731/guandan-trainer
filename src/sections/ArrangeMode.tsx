import { useCallback, useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, Lightbulb, RotateCcw, Undo2, XCircle } from 'lucide-react';
import { ArrangeRoundContext } from '@/components/ArrangeRoundContext';
import { CardView } from '@/components/CardView';
import { GroupedHandView } from '@/components/GroupedHandView';
import { arrangeProblems, getAvailableProblemIds, getProblemById } from '@/lib/pokerData';
import { recordAttempt, updateProblemProgress, loadProgress, getLevelConfig, getLevelCounts } from '@/lib/storage';
import { recordIntroDailyResult } from '@/lib/dailyTraining';
import { orderForPattern, sortByPower } from '@/lib/cardSort';
import type { HandSortMode } from '@/lib/handLayout';
import { pickNextProblemId } from '@/lib/problemRotation';
import { loadUiPrefs, setHandSortMode } from '@/lib/uiPrefs';
import { classifyHand, getPreferredPattern, isWildCard, PATTERN_GUIDE, patternLabel } from '@/domain/guandanRules';
import { describePattern } from '@/domain/quiz';
import { SUIT_SYMBOLS } from '@/types/guandan';
import type { HandPattern } from '@/domain/guandanRules';
import type { Card, WildAssignment } from '@/types/guandan';

type UserHand = { cards: Card[]; pattern: HandPattern };

interface ArrangeModeProps {
  levelKey: string;
  onBack: () => void;
  /** 每日训练指定的题目；做完后显示“继续”并回调 onFinish。 */
  problemId?: string;
  onFinish?: (correct: boolean) => void;
  embedded?: boolean;
}

function patternKey(pattern: HandPattern): string {
  const declarations = pattern.wildAssignments
    .map((assignment) => `${assignment.cardId}:${assignment.asRank}:${assignment.asSuit}:${assignment.natural}`)
    .sort()
    .join(',');
  return `${pattern.type}|${pattern.mainRank ?? ''}|${pattern.sequenceHigh ?? ''}|${declarations}`;
}

function describeWild(assignments: WildAssignment[], cardById: Map<string, Card>): string {
  const substitutions = assignments
    .filter((assignment) => !assignment.natural)
    .map((assignment) => {
      const physical = cardById.get(assignment.cardId);
      const suit = SUIT_SYMBOLS[assignment.asSuit];
      const source = physical ? `${physical.rank}${physical.suit ? SUIT_SYMBOLS[physical.suit] : ''}` : '逢人配';
      return `${source}替代为 ${assignment.asRank}${suit}`;
    });
  return substitutions.length > 0 ? substitutions.join('、') : assignments.length > 0 ? '逢人配按本牌使用' : '';
}

function getInitialProblem(levelKey: string, fixedId?: string) {
  const cfg = getLevelConfig(levelKey);
  const pool = getAvailableProblemIds(cfg?.problemIds ?? [], loadProgress());
  const ids = pool.length > 0 ? pool : (cfg?.problemIds ?? []);
  const pid = fixedId ?? pickNextProblemId(levelKey, ids);
  const problem = (pid && getProblemById(arrangeProblems, pid)) || arrangeProblems[0];
  return { ...problem, cards: sortByPower(problem.cards, problem.level) };
}

export function ArrangeMode({ levelKey, onBack, problemId, onFinish, embedded = false }: ArrangeModeProps) {
  const [problem, setProblem] = useState(() => getInitialProblem(levelKey, problemId));
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [candidateChoice, setCandidateChoice] = useState<{ selectionKey: string; patternKey: string } | null>(null);
  const [userHands, setUserHands] = useState<UserHand[]>([]);
  const [phase, setPhase] = useState<'arranging' | 'submitted'>('arranging');
  const [feedback, setFeedback] = useState('');
  const [isCorrect, setIsCorrect] = useState(false);
  /** 成绩与过关只认第一次提交，返回修改再交仅作练习、不重复记统计。 */
  const [firstOutcome, setFirstOutcome] = useState<{ correct: boolean } | null>(null);
  const [isRevisedSubmission, setIsRevisedSubmission] = useState(false);
  const [showReference, setShowReference] = useState(false);
  const [progress, setProgress] = useState(loadProgress);
  const [startTime, setStartTime] = useState(() => Date.now());
  const [sortMode, setSortMode] = useState<HandSortMode>(() => loadUiPrefs().handSortMode);

  const handleSortChange = (mode: HandSortMode) => {
    setSortMode(mode);
    setHandSortMode(mode);
  };

  const reset = useCallback(() => {
    const newProblem = getInitialProblem(levelKey);
    setProblem(newProblem);
    setSelectedIds([]);
    setCandidateChoice(null);
    setUserHands([]);
    setPhase('arranging');
    setFeedback('');
    setIsCorrect(false);
    setFirstOutcome(null);
    setIsRevisedSubmission(false);
    setShowReference(false);
    setProgress(loadProgress());
    setStartTime(Date.now());
  }, [levelKey]);

  const usedIds = useMemo(() => new Set(userHands.flatMap((hand) => hand.cards.map((card) => card.id ?? ''))),
    [userHands]);
  const remainingCards = useMemo(() => problem.cards.filter((card) => !usedIds.has(card.id ?? '')), [problem.cards, usedIds]);
  const assignedCount = usedIds.size;
  const allAssigned = assignedCount === problem.cards.length && selectedIds.length === 0;
  const selectionKey = [...selectedIds].sort().join('|');
  const selectedCards = useMemo(() => remainingCards.filter((card) => selectedIds.includes(card.id ?? '')), [remainingCards, selectedIds]);
  const selectionResult = useMemo(() => classifyHand(selectedCards, problem.level), [selectedCards, problem.level]);
  const candidatePatterns = useMemo(() => {
    const unique = new Map<string, HandPattern>();
    for (const pattern of selectionResult.patterns) unique.set(patternKey(pattern), pattern);
    return [...unique.values()];
  }, [selectionResult.patterns]);
  const storedCandidateKey = candidateChoice?.selectionKey === selectionKey ? candidateChoice.patternKey : '';
  const preferredPattern = getPreferredPattern(candidatePatterns, problem.level);
  const activePattern = candidatePatterns.find((pattern) => patternKey(pattern) === storedCandidateKey) ?? preferredPattern;
  const cardById = useMemo(() => new Map(problem.cards.map((card) => [card.id ?? '', card])), [problem.cards]);
  const lastSelected = selectedCards.find((card) => card.id === selectedIds.at(-1));
  const sameRank = lastSelected && lastSelected.suit !== null && !isWildCard(lastSelected, problem.level)
    ? remainingCards.filter((card) => card.rank === lastSelected.rank && !isWildCard(card, problem.level) && !selectedIds.includes(card.id ?? ''))
    : [];

  const toggleCard = (id: string) => {
    if (phase !== 'arranging' || usedIds.has(id)) return;
    setFeedback('');
    setSelectedIds((previous) => (previous.includes(id)
      ? previous.filter((item) => item !== id)
      : [...previous, id]));
  };

  const toggleColumn = (cardIds: string[]) => {
    if (phase !== 'arranging') return;
    const available = cardIds.filter((id) => !usedIds.has(id));
    if (available.length === 0) return;
    setFeedback('');
    setSelectedIds((previous) => {
      const allSelected = available.every((id) => previous.includes(id));
      if (allSelected) return previous.filter((id) => !available.includes(id));
      const added = available.filter((id) => !previous.includes(id));
      return [...previous, ...added];
    });
  };

  const chooseCandidate = (key: string) => {
    setCandidateChoice({ selectionKey, patternKey: key });
    setFeedback('');
  };

  const confirmHand = () => {
    if (phase !== 'arranging') return;
    if (selectedIds.length === 0) {
      setFeedback('先从手牌区选一张或多张牌。');
      return;
    }
    if (!selectionResult.valid || !activePattern) {
      setFeedback(selectionResult.reason ?? '当前组合不符合已确认规则，请调整选牌。');
      return;
    }
    const current = classifyHand(selectedCards, problem.level, activePattern.wildAssignments);
    const exactPattern = current.patterns.find((pattern) => patternKey(pattern) === patternKey(activePattern));
    if (!current.valid || !exactPattern) {
      setFeedback(current.reason ?? '所选牌型声明已失效，请重新选择。');
      return;
    }
    setUserHands((previous) => [...previous, { cards: selectedCards, pattern: exactPattern }]);
    setSelectedIds([]);
    setCandidateChoice(null);
    setFeedback('');
  };

  const restoreHand = (handIndex: number) => {
    if (phase !== 'arranging') return;
    const hand = userHands[handIndex];
    if (!hand) return;
    const ids = hand.cards.map((card) => card.id ?? '').filter(Boolean);
    setUserHands((previous) => previous.filter((_, index) => index !== handIndex));
    setSelectedIds((previous) => [...previous, ...ids.filter((id) => !previous.includes(id))]);
    setCandidateChoice(null);
    setFeedback('已将这组牌退回选牌区，可重新分组。');
  };

  const undoLastHand = () => {
    if (userHands.length === 0) return;
    restoreHand(userHands.length - 1);
  };

  const submit = () => {
    if (phase !== 'arranging') return;
    if (selectedIds.length > 0) {
      setFeedback('当前还有牌未组成一手，请先确认这组牌型或清空选择。');
      return;
    }
    if (!allAssigned) {
      setFeedback(`还差 ${problem.cards.length - assignedCount} 张牌未分组，不能提交。`);
      return;
    }

    const invalidHand = userHands.findIndex((hand) => {
      if (hand.pattern.rulesetId !== problem.rulesetId) return true;
      const result = classifyHand(hand.cards, problem.level, hand.pattern.wildAssignments);
      return !result.valid || !result.patterns.some((pattern) => pattern.type === hand.pattern.type);
    });
    if (invalidHand >= 0) {
      setFeedback(`第 ${invalidHand + 1} 手在当前规则下无法复核，请退回修改。`);
      setIsCorrect(false);
      setPhase('submitted');
      return;
    }

    const handCount = userHands.length;
    const correct = handCount <= problem.targetHands;
    const message = correct
      ? `完成：你分成 ${handCount} 手，不多于参考分法的 ${problem.targetHands} 手。`
      : `每手都合法，但共 ${handCount} 手，比参考分法多。可以返回重组，或点下面看一种参考分法。`;

    setIsCorrect(correct);
    setFeedback(message);
    setPhase('submitted');
    setShowReference(false);

    if (!firstOutcome) {
      setFirstOutcome({ correct });
      setIsRevisedSubmission(false);
      const elapsedMs = Math.max(0, Date.now() - startTime);
      recordAttempt({
        id: `${problem.id}-${Date.now()}`,
        type: 'arrange',
        problemId: problem.id,
        correct,
        timestamp: Date.now(),
        timeSpent: Math.round(elapsedMs / 1000),
      });
      if (!embedded) recordIntroDailyResult('arrange', correct, elapsedMs);
      updateProblemProgress(problem.id, 'arrange', correct, levelKey);
      setProgress(loadProgress());
    } else {
      setIsRevisedSubmission(true);
    }
    window.scrollTo({ top: 0 });
  };

  const returnToEdit = () => {
    setPhase('arranging');
    setShowReference(false);
    setStartTime(Date.now());
    setFeedback('可以退回任意一组重新分配；成绩已按第一次提交记录，重改仅作练习。');
  };

  const levelInfo = getLevelConfig(levelKey);
  const levelStatus = progress.levels[levelKey];
  const counts = getLevelCounts(levelKey, progress);
  const referenceHands = problem.referenceGroups.map((hand) => ({
    hand,
    cards: hand.cardIds.flatMap((id) => {
      const card = cardById.get(id);
      return card ? [card] : [];
    }),
  }));

  return (
    <div className={embedded ? 'space-y-4 rounded-2xl bg-[#0f2818] p-3 text-white shadow-soft' : 'space-y-4 pb-2 text-white'}>
      <div className="flex items-center gap-3">
        {!embedded && (
          <button type="button" onClick={onBack} aria-label={onFinish ? '暂停，回到首页' : '返回训练中心'} className="min-h-11 min-w-11 rounded-lg bg-white/10 p-2 transition-colors hover:bg-white/20">
            <ArrowLeft className="h-5 w-5" />
          </button>
        )}
        <div className="min-w-0">
          <h2 className="truncate text-lg font-bold text-white">理牌工坊 · 第{levelInfo?.stage}关</h2>
          <p className="text-xs text-gray-400">{levelInfo?.title} · 打 {problem.level} · 红桃{problem.level}是逢人配</p>
        </div>
      </div>

      {levelStatus && (
        <div className="rounded-xl border border-[#2a6b40]/30 bg-[#1a3d26] p-3">
          <div className="mb-1 flex justify-between text-xs text-gray-400">
            <span>关卡进度</span>
            <span>{counts.passed}/{counts.total} 通过 · {counts.mastered}/{counts.total} 掌握</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[#0f2818]">
            <div className="h-full rounded-full bg-yellow-500 transition-all" style={{ width: `${(counts.passed / Math.max(counts.total, 1)) * 100}%` }} />
          </div>
        </div>
      )}

      <ArrangeRoundContext level={problem.level} cards={problem.cards} />
      <div className="flex items-center justify-between gap-2 rounded-xl border border-yellow-500/30 bg-yellow-900/20 px-3 py-2">
        <p className="text-sm font-semibold text-yellow-100">目标：不超过 {problem.targetHands} 手</p>
        <p className="text-sm text-gray-300">
          已分 <span className={`font-bold ${allAssigned ? 'text-green-400' : 'text-yellow-400'}`}>{assignedCount}</span>/{problem.cards.length} 张 · {userHands.length} 手
        </p>
      </div>

      {phase === 'arranging' && (
        <GroupedHandView
          cards={remainingCards}
          level={problem.level}
          sortMode={sortMode}
          onSortChange={handleSortChange}
          selectedIds={selectedIds}
          onToggleCard={toggleCard}
          onToggleColumn={toggleColumn}
          onClearSelection={() => { setSelectedIds([]); setCandidateChoice(null); setFeedback(''); }}
          emptyText="全部手牌已分好，可以提交分组"
        />
      )}

      {selectedIds.length > 0 && phase === 'arranging' && (
        <div className="space-y-2.5 rounded-xl border border-yellow-500/30 bg-yellow-900/20 p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-yellow-100">
              已选 {selectedIds.length} 张：{activePattern ? (
                <b>
                  {describePattern(activePattern)}
                  {activePattern.wildAssignments.length > 0 ? <span className="font-normal text-xs"> · {describeWild(activePattern.wildAssignments, cardById)}</span> : null}
                </b>
              ) : (
                <span className="text-red-300">还不成牌型</span>
              )}
            </p>
            <button type="button" onClick={() => { setSelectedIds([]); setCandidateChoice(null); setFeedback(''); }} className="min-h-11 shrink-0 rounded-lg bg-white/10 px-3 text-xs text-gray-200">
              清空
            </button>
          </div>
          {sameRank.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedIds((previous) => [...previous, ...sameRank.map((card) => card.id ?? '')])}
              className="min-h-11 w-full rounded-lg bg-white/10 text-sm text-gray-100"
            >
              把另外 {sameRank.length} 张 {lastSelected!.rank} 也选上
            </button>
          )}
          {candidatePatterns.length > 1 && (
            <div className="space-y-1">
              <p className="text-xs text-gray-300">这几张有多种组法，选一种：</p>
              <div className="flex flex-wrap gap-2">
                {candidatePatterns.map((pattern) => {
                  const key = patternKey(pattern);
                  const isActive = activePattern ? patternKey(activePattern) === key : false;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => chooseCandidate(key)}
                      className={`min-h-11 rounded-lg px-3 text-sm ${isActive ? 'bg-yellow-500 font-bold text-black' : 'bg-white/10 text-gray-100'}`}
                    >
                      {patternLabel(pattern)}{pattern.wildAssignments.length > 0 ? ` · ${describeWild(pattern.wildAssignments, cardById)}` : ''}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {!activePattern && (
            <p className="rounded-lg border border-red-500/30 bg-red-900/20 p-2 text-xs text-red-200" role="status">
              {selectionResult.reason ?? '当前选牌还不能组成已支持的合法牌型。可以增减牌后重试。'}
            </p>
          )}
          <button
            type="button"
            onClick={confirmHand}
            disabled={!activePattern}
            className="min-h-11 w-full rounded-xl bg-yellow-500 px-4 py-2 font-bold text-black disabled:cursor-not-allowed disabled:opacity-40"
          >
            {activePattern ? `组成这一手（第 ${userHands.length + 1} 手）` : '换几张试试'}
          </button>
        </div>
      )}

      {userHands.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-bold text-gray-200">我的分法</h3>
          {userHands.map((hand, index) => (
            <div key={`${problem.id}-${hand.pattern.cardIds.join('-')}`} className="rounded-xl border border-[#2a6b40]/30 bg-[#1a3d26] p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-green-200">第 {index + 1} 手 · {describePattern(hand.pattern)}</p>
                  <p className="text-xs text-gray-400">{hand.cards.length} 张{hand.pattern.wildAssignments.length > 0 ? ` · ${describeWild(hand.pattern.wildAssignments, cardById)}` : ''}</p>
                </div>
                {phase === 'arranging' && (
                  <button type="button" onClick={() => restoreHand(index)} className="flex min-h-11 items-center gap-1 rounded-lg bg-white/10 px-3 text-xs text-gray-200">
                    <Undo2 className="h-4 w-4" />退回
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1">
                {orderForPattern(hand.cards, hand.pattern, problem.level).map((card) => (
                  <CardView key={card.id} card={card} level={problem.level} size="sm" />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {phase === 'arranging' && (
        <div className="space-y-2">
          <div className="flex gap-3">
            <button type="button" onClick={undoLastHand} disabled={userHands.length === 0} className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-white/10 font-medium text-white disabled:opacity-30">
              <Undo2 className="h-4 w-4" />撤销上一手
            </button>
            <button type="button" onClick={submit} disabled={!allAssigned} className={`min-h-11 flex-1 rounded-xl font-bold transition-colors ${allAssigned ? 'bg-yellow-500 text-black hover:bg-yellow-400' : 'cursor-not-allowed bg-gray-600 text-gray-300'}`}>
              {allAssigned ? '提交分组' : `还差 ${problem.cards.length - assignedCount} 张`}
            </button>
          </div>
          {feedback && <p role="status" className="rounded-lg border border-yellow-500/20 bg-yellow-900/10 p-3 text-sm text-yellow-100">{feedback}</p>}
        </div>
      )}

      {phase === 'submitted' && (
        <div className="space-y-3">
          <div className={`rounded-xl border p-4 ${isCorrect ? 'border-green-500/30 bg-green-900/30' : 'border-yellow-500/30 bg-yellow-900/20'}`}>
            <div className="mb-2 flex items-center gap-2">
              {isCorrect ? <CheckCircle2 className="h-5 w-5 text-green-400" /> : <XCircle className="h-5 w-5 text-yellow-300" />}
              <span className={`font-bold ${isCorrect ? 'text-green-300' : 'text-yellow-200'}`}>
                {isCorrect ? '达到参考手数，题目通过' : '合法分组已识别，还可再合并'}
              </span>
            </div>
            <p className="text-sm leading-relaxed text-gray-200">{feedback}</p>
            {isRevisedSubmission && firstOutcome && (
              <p className="mt-2 rounded-lg bg-black/20 px-2.5 py-1.5 text-xs text-yellow-200">
                本关成绩与通过状态只认第一次提交（首次：{firstOutcome.correct ? '已通过' : '未达标'}），本次修改仅作练习、不重复记统计。
              </p>
            )}
          </div>

          <button type="button" onClick={returnToEdit} className="min-h-11 w-full rounded-xl bg-white/10 py-2 text-sm font-medium text-white">回去改着练</button>
          <button type="button" onClick={() => setShowReference((value) => !value)} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-white/5 py-2 text-sm text-gray-200 hover:bg-white/10">
            <Lightbulb className="h-4 w-4 text-yellow-400" />{showReference ? '收起参考分法' : '查看一组已验证参考分法'}
          </button>
          {showReference && (
            <div className="space-y-2 rounded-xl border border-[#2a6b40]/30 bg-[#1a3d26] p-3">
              <p className="text-xs leading-relaxed text-gray-300">这是一种合法的参考分法，不一定是手数最少的分法。</p>
              {referenceHands.map(({ hand, cards }, index) => (
                <div key={`${problem.id}-reference-${index}`} className="rounded-lg bg-black/10 p-2">
                  <p className="mb-1 text-xs font-semibold text-green-200">第 {index + 1} 手 · {PATTERN_GUIDE.find((guide) => guide.type === hand.type)?.name ?? hand.type} · {cards.length} 张</p>
                  <div className="flex flex-wrap gap-1">{cards.map((card) => <CardView key={card.id} card={card} level={problem.level} size="sm" />)}</div>
                  {hand.wildAssignments.length > 0 && (
                    <p className="mt-1 text-xs text-yellow-200">{describeWild(hand.wildAssignments, cardById)}</p>
                  )}
                </div>
              ))}
            </div>
          )}

          {onFinish ? (
            <button type="button" onClick={() => onFinish(firstOutcome?.correct ?? isCorrect)} className="min-h-11 w-full rounded-xl bg-yellow-500 font-bold text-black">
              继续今天的训练
            </button>
          ) : (
            <button type="button" onClick={reset} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-yellow-500 font-bold text-black">
              <RotateCcw className="h-4 w-4" />再练一题
            </button>
          )}
        </div>
      )}
    </div>
  );
}
