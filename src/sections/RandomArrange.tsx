import { useMemo, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { ArrowLeft, CheckCircle2, Lightbulb, RotateCcw, Undo2, XCircle } from 'lucide-react';
import { CardView } from '@/components/CardView';
import { GroupedHandView } from '@/components/GroupedHandView';
import { ARRANGE_PASS_MARGIN, ARRANGE_WILDS, dealArrangeHand, reviewArrangement } from '@/domain/arrangeDeal';
import type { ArrangeDeal, ArrangeReview } from '@/domain/arrangeDeal';
import { classifyHand, getPreferredPattern, isWildCard } from '@/domain/guandanRules';
import type { HandPattern } from '@/domain/guandanRules';
import { solveHand } from '@/domain/handSolver';
import type { HandSolution } from '@/domain/handSolver';
import { playSignature } from '@/domain/moveGenerator';
import type { Play } from '@/domain/moveGenerator';
import { describePattern, TIER_NAMES } from '@/domain/quiz';
import type { QuizTier } from '@/domain/quiz';
import { recordPracticeResult } from '@/lib/dailyTraining';
import { orderForPattern, sortByPower } from '@/lib/cardSort';
import type { HandSortMode } from '@/lib/handLayout';
import { loadUiPrefs, setHandSortMode } from '@/lib/uiPrefs';
import { SUIT_SYMBOLS } from '@/types/guandan';
import type { GameLevel } from '@/types/guandan';

/** 理牌目标用时（需求文档第 9 节）。 */
const TARGET_MS = 120_000;

interface RandomArrangeProps {
  deal: ArrangeDeal;
  onBack: () => void;
  /** 交卷后点“继续/再来一手”时回调，参数为是否达标。 */
  onFinish: (passed: boolean, ms: number) => void;
  finishLabel: string;
  embedded?: boolean;
}

function wildNote(pattern: HandPattern, level: string): string {
  const substitutions = pattern.wildAssignments.filter((item) => !item.natural);
  if (substitutions.length === 0) return '';
  const target = substitutions.map((item) => (pattern.type === 'straightFlush' ? `${SUIT_SYMBOLS[item.asSuit]}${item.asRank}` : item.asRank));
  return `（红桃 ${level} 当 ${target.join('、')}）`;
}

function formatSeconds(ms: number): string {
  const seconds = Math.round(ms / 1000);
  return seconds >= 60 ? `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒` : `${seconds} 秒`;
}

function PlayRow({ play, level, title, action }: { play: Play; level: string; title: string; action?: ReactNode }) {
  const cards = useMemo(() => orderForPattern(play.cards, play.pattern, level), [play, level]);
  return (
    <div className="rounded-xl border border-[#2a6b40]/30 bg-[#1a3d26] p-2.5">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-green-200">{title} · {describePattern(play.pattern)}<span className="text-xs font-normal text-yellow-200">{wildNote(play.pattern, level)}</span></p>
        {action}
      </div>
      <div className="flex flex-wrap gap-1">
        {cards.map((card) => <CardView key={card.id} card={card} level={level as GameLevel} size="sm" />)}
      </div>
    </div>
  );
}

export function RandomArrange({ deal, onBack, onFinish, finishLabel, embedded = false }: RandomArrangeProps) {
  const level = deal.level;
  const cards = useMemo(() => sortByPower(deal.cards, level), [deal.cards, level]);
  const [selected, setSelected] = useState<string[]>([]);
  const [chosenSignature, setChosenSignature] = useState<string | null>(null);
  const [plays, setPlays] = useState<Play[]>([]);
  const [result, setResult] = useState<{ review: ArrangeReview; solution: HandSolution; ms: number } | null>(null);
  /** 成绩只认第一次交卷；看过答案后再改仅作练习，不改成绩。 */
  const [firstSubmission, setFirstSubmission] = useState<{ passed: boolean; ms: number } | null>(null);
  const [showSolution, setShowSolution] = useState(false);
  const [message, setMessage] = useState('');
  const [startedAt, setStartedAt] = useState(() => performance.now());
  const [sortMode, setSortMode] = useState<HandSortMode>(() => loadUiPrefs().handSortMode);

  const handleSortChange = (mode: HandSortMode) => {
    setSortMode(mode);
    setHandSortMode(mode);
  };

  const usedIds = useMemo(() => new Set(plays.flatMap((play) => play.cards.map((card) => card.id ?? ''))), [plays]);
  const remainingCards = useMemo(() => cards.filter((card) => !usedIds.has(card.id ?? '')), [cards, usedIds]);
  const selectedCards = useMemo(() => remainingCards.filter((card) => selected.includes(card.id ?? '')), [remainingCards, selected]);
  const candidates = useMemo(() => {
    const unique = new Map<string, HandPattern>();
    for (const pattern of classifyHand(selectedCards, level).patterns) {
      const key = playSignature(pattern);
      if (!unique.has(key)) unique.set(key, pattern);
    }
    return [...unique.values()];
  }, [selectedCards, level]);
  const preferred = getPreferredPattern(candidates, level);
  const active = candidates.find((pattern) => playSignature(pattern) === chosenSignature) ?? preferred;
  const lastSelected = selectedCards.find((card) => card.id === selected.at(-1));
  const sameRank = lastSelected && lastSelected.suit !== null && !isWildCard(lastSelected, level)
    ? remainingCards.filter((card) => card.rank === lastSelected.rank && !isWildCard(card, level) && !selected.includes(card.id ?? ''))
    : [];

  const remaining = remainingCards.length;

  const toggleCard = (id: string) => {
    if (usedIds.has(id)) return;
    setMessage('');
    setChosenSignature(null);
    setSelected((previous) => (previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id]));
  };

  const toggleColumn = (cardIds: string[]) => {
    const available = cardIds.filter((id) => !usedIds.has(id));
    if (available.length === 0) return;
    setMessage('');
    setChosenSignature(null);
    setSelected((previous) => {
      const allSelected = available.every((id) => previous.includes(id));
      if (allSelected) return previous.filter((id) => !available.includes(id));
      const added = available.filter((id) => !previous.includes(id));
      return [...previous, ...added];
    });
  };

  const confirm = () => {
    if (!active) return;
    setPlays((previous) => [...previous, { cards: selectedCards, pattern: active }]);
    setSelected([]);
    setChosenSignature(null);
  };

  const restore = (index: number) => {
    const play = plays[index];
    setPlays((previous) => previous.filter((_, item) => item !== index));
    setSelected((previous) => [...previous, ...play.cards.map((card) => card.id ?? '')]);
    setChosenSignature(playSignature(play.pattern));
  };

  const submit = (event: MouseEvent) => {
    if (remaining > 0) {
      setMessage(`还有 ${remaining} 张没分组。`);
      return;
    }
    const solution = solveHand(deal.cards, level);
    const review = reviewArrangement(deal.cards, level, plays, solution);
    const ms = Math.max(0, event.timeStamp - startedAt);
    if (!firstSubmission) setFirstSubmission({ passed: review.passed, ms });
    setResult({ review, solution, ms });
    window.scrollTo({ top: 0 });
  };

  const backToEdit = (event: MouseEvent) => {
    setResult(null);
    setShowSolution(false);
    setStartedAt(event.timeStamp - (result?.ms ?? 0));
  };

  return (
    <div className={embedded ? 'space-y-3 rounded-2xl bg-[#0f2818] p-3 text-white shadow-soft' : 'space-y-3 pb-2 text-white'}>
      <div className="flex items-center gap-2">
        {!embedded && (
          <button type="button" onClick={onBack} aria-label="返回" className="min-h-11 min-w-11 rounded-lg bg-white/10 p-2">
            <ArrowLeft className="h-5 w-5" />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold text-white">随机理牌 · {TIER_NAMES[deal.tier]}</h2>
          <p className="text-xs text-yellow-200">打 {level} · 红桃 {level} 是配（{ARRANGE_WILDS[deal.tier] > 0 ? `手里有 ${ARRANGE_WILDS[deal.tier]} 张` : '这手没有'}）</p>
        </div>
        <p className="shrink-0 text-right text-xs text-gray-300">已分 {usedIds.size}/{cards.length}<br />{plays.length} 手</p>
      </div>

      {result && (
        <div className="space-y-2">
          <ResultPanel result={result} firstSubmission={firstSubmission} />
          <div className="flex gap-2">
            <button type="button" onClick={backToEdit} className="flex min-h-11 flex-1 items-center justify-center gap-1 rounded-xl bg-white/10 text-sm text-white">
              <RotateCcw className="h-4 w-4" />回去改
            </button>
            <button
              type="button"
              onClick={() => onFinish(firstSubmission?.passed ?? result.review.passed, firstSubmission?.ms ?? result.ms)}
              className="min-h-11 flex-1 rounded-xl bg-yellow-500 font-bold text-black"
            >
              {finishLabel}
            </button>
          </div>
          <button type="button" onClick={() => setShowSolution((value) => !value)}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-white/5 text-sm text-gray-200">
            <Lightbulb className="h-4 w-4 text-yellow-400" />{showSolution ? '收起' : `看一种 ${result.solution.hands} 手的分法`}
          </button>
          {showSolution && result.solution.plays.map((play, index) => (
            <PlayRow key={`solution-${index}`} play={play} level={level} title={`参考第 ${index + 1} 手`} />
          ))}
        </div>
      )}

      {!result && (
        <GroupedHandView
          cards={remainingCards}
          level={level as GameLevel}
          sortMode={sortMode}
          onSortChange={handleSortChange}
          selectedIds={selected}
          onToggleCard={toggleCard}
          onToggleColumn={toggleColumn}
          onClearSelection={() => { setSelected([]); setChosenSignature(null); setMessage(''); }}
          emptyText="27 张牌已全部分好，可以交卷"
        />
      )}

      {!result && selected.length > 0 && (
        <div className="space-y-2 rounded-xl border border-yellow-500/30 bg-yellow-900/20 p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-yellow-100">
              已选 {selected.length} 张：{active ? <b>{describePattern(active)}<span className="font-normal">{wildNote(active, level)}</span></b> : <span className="text-red-300">还不成牌型</span>}
            </p>
            <button type="button" onClick={() => setSelected([])} className="min-h-11 shrink-0 rounded-lg bg-white/10 px-3 text-xs text-gray-200">清空</button>
          </div>
          {sameRank.length > 0 && (
            <button type="button" onClick={() => setSelected((previous) => [...previous, ...sameRank.map((card) => card.id ?? '')])}
              className="min-h-11 w-full rounded-lg bg-white/10 text-sm text-gray-100">
              把另外 {sameRank.length} 张 {lastSelected!.rank} 也选上
            </button>
          )}
          {candidates.length > 1 && (
            <div className="space-y-1">
              <p className="text-xs text-gray-300">这几张有多种组法，选一种：</p>
              <div className="flex flex-wrap gap-2">
                {candidates.map((pattern) => (
                  <button key={playSignature(pattern)} type="button" aria-pressed={pattern === active}
                    onClick={() => setChosenSignature(playSignature(pattern))}
                    className={`min-h-11 rounded-lg px-3 text-sm ${pattern === active ? 'bg-yellow-500 font-bold text-black' : 'bg-white/10 text-gray-100'}`}>
                    {describePattern(pattern)}{wildNote(pattern, level)}
                  </button>
                ))}
              </div>
            </div>
          )}
          <button type="button" onClick={confirm} disabled={!active} className="min-h-11 w-full rounded-xl bg-yellow-500 font-bold text-black disabled:opacity-40">
            {active ? `组成这一手（第 ${plays.length + 1} 手）` : '换几张试试'}
          </button>
        </div>
      )}

      {!result && (
        <div className="flex gap-2">
          <button type="button" onClick={() => plays.length > 0 && restore(plays.length - 1)} disabled={plays.length === 0}
            className="flex min-h-11 flex-1 items-center justify-center gap-1 rounded-xl bg-white/10 text-sm text-white disabled:opacity-30">
            <Undo2 className="h-4 w-4" />退回上一手
          </button>
          <button type="button" onClick={submit} className={`min-h-11 flex-1 rounded-xl font-bold ${remaining === 0 ? 'bg-yellow-500 text-black' : 'bg-gray-600 text-gray-300'}`}>
            {remaining === 0 ? '交卷' : `还差 ${remaining} 张`}
          </button>
        </div>
      )}
      {message && <p role="status" className="rounded-lg bg-yellow-900/20 p-2 text-sm text-yellow-100">{message}</p>}

      {plays.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-bold text-gray-200">我的分法</h3>
          {plays.map((play, index) => (
            <PlayRow key={play.cards.map((card) => card.id).join('-')} play={play} level={level} title={`第 ${index + 1} 手`}
              action={!result && (
                <button type="button" onClick={() => restore(index)} className="min-h-11 shrink-0 rounded-lg bg-white/10 px-3 text-xs text-gray-200">退回</button>
              )} />
          ))}
        </div>
      )}

    </div>
  );
}

/** 训练页里单独练：交卷后记一次理牌成绩，再发一手新牌。 */
export function RandomArrangePractice({ tier, onBack }: { tier: QuizTier; onBack: () => void }) {
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 2 ** 32));
  const deal = useMemo(() => dealArrangeHand(seed, tier), [seed, tier]);
  return (
    <RandomArrange key={seed} deal={deal} onBack={onBack} finishLabel="再来一手"
      onFinish={(passed, ms) => {
        recordPracticeResult('arrange', passed, ms);
        setSeed((value) => (value + 0x9e3779b9) >>> 0);
        window.scrollTo({ top: 0 });
      }} />
  );
}

function ResultPanel({ result, firstSubmission }: { result: { review: ArrangeReview; ms: number }; firstSubmission: { passed: boolean; ms: number } | null }) {
  const { review, ms } = result;
  const over = review.userHands - review.minHands;
  const revisedAfterFirst = Boolean(firstSubmission && (firstSubmission.passed !== review.passed || firstSubmission.ms !== ms));
  return (
    <div className={`space-y-2 rounded-xl border p-3 ${review.passed ? 'border-green-500/30 bg-green-900/30' : 'border-yellow-500/30 bg-yellow-900/20'}`}>
      <p className={`flex items-center gap-2 font-bold ${review.passed ? 'text-green-300' : 'text-yellow-200'}`}>
        {review.passed ? <CheckCircle2 className="h-5 w-5" /> : <XCircle className="h-5 w-5" />}
        {review.passed ? '达标' : '还没达标'}：你分了 {review.userHands} 手，这手牌最少 {review.minHands} 手
      </p>
      <p className="text-sm text-gray-200">
        {over <= 0 ? '和最少手数一样。' : review.passed ? `只比最少多 ${over} 手，算达标（最多可多 ${ARRANGE_PASS_MARGIN} 手）。` : `比最少多 ${over} 手；不超过 ${review.minHands + ARRANGE_PASS_MARGIN} 手算达标。`}
        用时 {formatSeconds(ms)}{ms > TARGET_MS ? '，目标是 2 分钟内。' : '。'}
      </p>
      {revisedAfterFirst && firstSubmission && (
        <p className="rounded-lg bg-black/20 px-2.5 py-1.5 text-xs text-yellow-200">
          成绩只认第一次交卷（首次：{firstSubmission.passed ? '达标' : '未达标'}），本次修改仅作练习。
        </p>
      )}
      {review.notes.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-sm text-gray-200">
          {review.notes.map((note) => <li key={note}>{note}</li>)}
        </ul>
      )}
    </div>
  );
}
