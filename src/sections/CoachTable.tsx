import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { ArrowLeft, CheckCircle2, ChevronDown, ChevronUp, FastForward, Lightbulb, ListChecks, Settings2, XCircle } from 'lucide-react';
import { CardView } from '@/components/CardView';
import { GroupedHandView } from '@/components/GroupedHandView';
import { applyGameAction, createTableGame, FINISH_NAMES, getDealResult } from '@/domain/guandanGame';
import type { GameAction, TableGame } from '@/domain/guandanGame';
import { classifyHand, getPreferredPattern, RULESET_ID } from '@/domain/guandanRules';
import type { HandPattern } from '@/domain/guandanRules';
import { playSignature } from '@/domain/moveGenerator';
import type { Play } from '@/domain/moveGenerator';
import { describePattern, typeLabel } from '@/domain/quiz';
import { differingNote, matchSayings, PARTNER_TIPS_PER_DAY, tableTips } from '@/domain/sayings';
import { decideAction } from '@/domain/tableAI';
import { explainIllegal, legalOptions, playChoices, replayDeal, reviewDeal } from '@/domain/tableCoach';
import type { DecisionReview, ReviewStep } from '@/domain/tableCoach';
import { orderForPattern, sortByPower } from '@/lib/cardSort';
import { addCustomGroup, reconcileCustomGroups } from '@/lib/handLayout';
import type { HandSortMode } from '@/lib/handLayout';
import { lastQuizMark, playCount, TABLE_QUIZ_EVERY, tableQuestion } from '@/domain/memoryReplay';
import { extractCurrentRound } from '@/lib/roundLog';
import { recordPracticeResult, recordTableResult, tierFor } from '@/lib/dailyTraining';
import { ChoiceQuizView } from './QuizViews';
import { SayingReviewBlock, SayingTips } from './SayingTableParts';
import { addPartnerTip, getLocalDateKey, loadHandGroups, loadTraining, partnerTipAllowed, saveHandGroups, saveTraining } from '@/lib/storage';
import { loadUiPrefs, setHandSortMode } from '@/lib/uiPrefs';
import { SUIT_SYMBOLS } from '@/types/guandan';
import type { GameLevel } from '@/types/guandan';
import type { SavedTable } from '@/types/training';
import type { GameState, PlayerPosition } from '@/types/simulation';
import { POSITION_NAMES } from '@/types/simulation';

/** 电脑玩家出牌、过牌、以及自己出完后快进时的延迟。 */
const AI_PLAY_DELAY_MS = 900;
const AI_PASS_DELAY_MS = 400;
const AI_FINISHED_DELAY_MS = 300;
const PASS_CONFIRM_MS = 3000;
const FAST_FORWARD_MAX_STEPS = 400;

function saveTable(saveKey: string, seed: number, state: GameState | null): void {
  const data = loadTraining();
  const tables = { ...data.tables };
  if (state) tables[saveKey] = { seed, state };
  else delete tables[saveKey];
  saveTraining({ ...data, tables });
}

const choiceKey = playSignature;

/** 本地存档只有在规则版本一致、并且能从种子重放出来时才继续用。 */
function restore(seed: number, saved: SavedTable | undefined): TableGame {
  const fresh = createTableGame(seed);
  if (!saved || saved.seed !== seed) return fresh;
  const game = { ...fresh, state: saved.state };
  try {
    if (saved.state.table.rulesetId !== RULESET_ID) return fresh;
    replayDeal(game);
    return game;
  } catch {
    return fresh;
  }
}

function wildNote(pattern: HandPattern, level: string): string {
  const substitutions = pattern.wildAssignments.filter((item) => !item.natural);
  if (substitutions.length === 0) return '';
  const target = substitutions.map((item) => (pattern.type === 'straightFlush' ? `${SUIT_SYMBOLS[item.asSuit]}${item.asRank}` : item.asRank));
  return `（红桃 ${level} 当 ${target.join('、')}）`;
}

function MiniPlay({ play, level, size = 'sm' }: { play: Play; level: string; size?: 'xs' | 'sm' }) {
  const cards = useMemo(() => orderForPattern(play.cards, play.pattern, level), [play, level]);
  return (
    <div className={`flex flex-wrap ${size === 'xs' ? 'gap-0.5 pt-1' : 'gap-1'}`}>
      {cards.map((card) => <CardView key={card.id} card={card} level={level as GameLevel} size={size} />)}
    </div>
  );
}

interface RoundAction {
  play?: Play;
}

/** 最近一圈的每一步（按出牌顺序）。桌面已清空时就是刚结束的那一圈。 */
function currentRound(game: TableGame): ReviewStep[] {
  return extractCurrentRound(game);
}

function latestByPlayer(steps: ReviewStep[]): Partial<Record<PlayerPosition, RoundAction>> {
  const round: Partial<Record<PlayerPosition, RoundAction>> = {};
  for (const step of steps) round[step.player] = { play: step.play };
  return round;
}

const BOARD_SEATS: PlayerPosition[] = ['enemy2', 'teammate', 'self', 'enemy1'];

/** 牌桌中间：2×2 固定四方出牌格，一目了然且零滚动。 */
function RoundLog({
  steps,
  level,
  currentPlayer,
  playing,
}: {
  steps: ReviewStep[];
  level: string;
  currentPlayer: PlayerPosition;
  playing: boolean;
}) {
  const byPlayer: Partial<Record<PlayerPosition, ReviewStep>> = {};
  let leadingStep: ReviewStep | null = null;
  for (const step of steps) {
    byPlayer[step.player] = step;
    if (step.play) leadingStep = step;
  }

  return (
    <div className="grid flex-1 grid-cols-2 grid-rows-2 gap-1.5">
      {BOARD_SEATS.map((pos) => {
        const step = byPlayer[pos];
        const isLeading = !!step && !!leadingStep && step.index === leadingStep.index;
        const isCurrent = playing && currentPlayer === pos;
        const cards = step?.play ? orderForPattern(step.play.cards, step.play.pattern, level) : [];
        const overlap = cards.length >= 7 ? '-space-x-3' : cards.length === 6 ? '-space-x-1.5' : 'gap-0.5';

        return (
          <div
            key={pos}
            className={`flex min-w-0 flex-col justify-between rounded-lg border px-1.5 py-1 ${
              isLeading
                ? 'border-yellow-400/70 bg-yellow-900/30'
                : isCurrent
                  ? 'border-white/30 bg-white/10'
                  : 'border-white/10 bg-black/15'
            }`}
          >
            <div className="flex items-center justify-between gap-1 text-[11px] leading-none">
              <span className="shrink-0 font-bold text-white">
                {POSITION_NAMES[pos]}
                {isLeading && <span className="ml-1 rounded bg-yellow-400/20 px-1 py-0.5 text-[10px] font-semibold text-yellow-200">最大</span>}
              </span>
              <span className={`truncate ${step?.play ? 'text-green-200' : 'text-gray-400'}`}>
                {step?.play
                  ? describePattern(step.play.pattern)
                  : step
                    ? '过'
                    : isCurrent
                      ? (pos === 'self' ? '轮到你' : '出牌中…')
                      : ''}
              </span>
            </div>
            <div className="flex h-[44px] items-end pb-0.5 pt-1.5">
              {step?.play ? (
                <div className={`flex flex-nowrap items-center ${overlap}`}>
                  {cards.map((card) => (
                    <CardView key={card.id} card={card} level={level as GameLevel} size="xs" />
                  ))}
                </div>
              ) : step ? (
                <span className="w-full text-center text-xs text-gray-400">过</span>
              ) : (
                <span className={`w-full text-center text-[11px] ${isCurrent ? 'text-yellow-200' : 'text-gray-500'}`}>
                  {isCurrent ? (pos === 'self' ? '请出牌或过' : '思考中…') : '—'}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function PlayLine({ label, play, level }: { label: string; play?: Play; level: string }) {
  return (
    <div className="flex items-start gap-2">
      <p className="w-[4.5rem] shrink-0 pt-1 text-xs leading-tight text-gray-300">
        {label}<span className="block font-bold text-white">{play ? describePattern(play.pattern) : '过'}</span>
        {play && <span className="block text-[11px] text-gray-400">{wildNote(play.pattern, level)}</span>}
      </p>
      {play && <MiniPlay play={play} level={level} size="xs" />}
    </div>
  );
}

function DecisionCard({ item, level }: { item: DecisionReview; level: string }) {
  const [expanded, setExpanded] = useState(false);
  const [showHand, setShowHand] = useState(false);
  const cards = item.planBefore.reduce((total, play) => total + play.cards.length, 0);
  const actualLabel = item.actual ? describePattern(item.actual.pattern) : '过';
  const suggestedLabel = item.suggested ? describePattern(item.suggested.pattern) : '过';
  return (
    <div className={`rounded-lg border ${item.agrees ? 'border-green-500/20 bg-green-900/10' : 'border-yellow-500/30 bg-yellow-900/10'}`}>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((value) => !value)}
        className="flex min-h-11 w-full items-center justify-between gap-2 px-2.5 py-2 text-left text-xs text-gray-200"
      >
        <span className="min-w-0 flex-1">
          <b className={item.agrees ? 'text-green-300' : 'text-yellow-300'}>第 {item.index + 1} 步</b>
          <span className="ml-1.5 text-gray-200">
            你：{actualLabel}{!item.agrees ? ` · 建议：${suggestedLabel}` : ' · 与建议一致'}
          </span>
        </span>
        {expanded ? <ChevronUp className="h-4 w-4 shrink-0 text-gray-400" /> : <ChevronDown className="h-4 w-4 shrink-0 text-gray-400" />}
      </button>
      {expanded && (
        <div className="space-y-1.5 border-t border-white/10 p-2.5">
          <p className="text-xs text-gray-300">{item.situation}</p>
          <PlayLine label="你：" play={item.actual} level={level} />
          {!item.agrees && <PlayLine label="教练建议：" play={item.suggested} level={level} />}
          <p className="text-xs text-gray-200">教练的理由：{item.suggestedReason}</p>
          {item.impact && <p className="text-xs text-gray-300">{item.impact}</p>}
          <button type="button" aria-expanded={showHand} onClick={() => setShowHand((value) => !value)}
            className="min-h-11 w-full rounded-lg bg-white/5 text-xs text-gray-200">
            {showHand ? '收起当时的手牌' : '看当时的手牌'}
          </button>
          {showHand && (
            <div className="space-y-1">
              <p className="text-[11px] text-gray-400">这一步出牌前你手里 {cards} 张，可以分成 {item.planBefore.length} 手（一种最少手数的分法）：</p>
              <div className="flex flex-wrap gap-x-3 gap-y-1">
                {item.planBefore.map((play, index) => (
                  <div key={index} className="min-w-0">
                    <p className="text-[11px] text-gray-400">{describePattern(play.pattern)}{wildNote(play.pattern, level)}</p>
                    <MiniPlay play={play} level={level} size="xs" />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Seat({ position, state, action }: { position: PlayerPosition; state: GameState; action?: RoundAction }) {
  const player = state.players[position];
  const active = state.table.phase === 'playing' && state.table.currentPlayer === position;
  const status = player.finishOrder > 0 ? FINISH_NAMES[player.finishOrder] : `${player.cardCount} 张`;
  return (
    <div className={`min-w-0 flex-1 rounded-xl border p-2 text-center ${active ? 'border-yellow-400 bg-yellow-900/30' : 'border-white/10 bg-[#1a3d26]'}`}>
      <p className="text-sm font-bold text-white">{POSITION_NAMES[position]}{position === 'teammate' ? '' : <span className="text-[11px] font-normal text-gray-400">（对手）</span>}</p>
      <p className={`text-xs ${player.cardCount <= 6 && !player.isOut ? 'font-bold text-red-300' : 'text-gray-300'}`}>{status}</p>
      <p className="mt-0.5 truncate text-[11px] text-gray-200">
        {active ? '出牌中…' : action ? (action.play ? describePattern(action.play.pattern) : '过') : '\u00a0'}
      </p>
    </div>
  );
}

interface CoachTableViewProps {
  game: TableGame;
  /** 每走一步（你或电脑）后的新局面，由外壳存档。 */
  onState: (state: GameState) => void;
  onPause: () => void;
  /** 打完后点结束按钮：won = 你们队拿到头游。 */
  onFinish: (won: boolean, ms: number) => void;
  finishLabel: string;
  title?: string;
  subtitle?: ReactNode;
  /** 标题下方附加内容（整局时用于回看进贡/还贡）。 */
  headerExtra?: ReactNode;
  /** 设置面板底部附加项（整局时用于中途重开）。 */
  settingsExtra?: ReactNode;
  /** 打完后放在名次下面的内容（整局时是升级结算）。 */
  resultExtra?: ReactNode;
  /** 嵌入在每日训练里时隐藏重复顶栏返回按钮，改用圆角毡面卡片。 */
  embedded?: boolean;
  /** 保存自定义理牌分组的 key（如 'free'、每日训练 key、'match'）。 */
  groupSaveKey?: string;
}

/** 只管打一副：出牌、提示、电脑走牌、打完复盘。存档和下一副由外壳负责。 */
export function CoachTableView({ game, onState, onPause, onFinish, finishLabel, title, subtitle, headerExtra, settingsExtra, resultExtra, embedded = false, groupSaveKey }: CoachTableViewProps) {
  const [selected, setSelected] = useState<string[]>([]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [passConfirmPending, setPassConfirmPending] = useState(false);
  const [sortMode, setSortMode] = useState<HandSortMode>(() => loadUiPrefs().handSortMode);
  const [customGroups, setCustomGroups] = useState<string[][]>(() =>
    (groupSaveKey ? reconcileCustomGroups(loadHandGroups(groupSaveKey, game.seed), game.state.players.self.cards) : []),
  );
  const reviewDiffRef = useRef<HTMLDivElement | null>(null);
  const [message, setMessage] = useState<{ tone: 'hint' | 'error'; text: string; saying?: string } | null>(null);
  const [showOptions, setShowOptions] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showSteps, setShowSteps] = useState(false);
  const [showAgreed, setShowAgreed] = useState(false);
  const [startedAt] = useState(() => performance.now());
  const { state, level } = game;
  const plays = playCount(state);
  const [quizOn, setQuizOn] = useState(() => loadTraining().tableQuiz !== false);
  // 按第 12、24、36… 手这些固定节点提问，退出再进来不会把计数清零。
  const [quizFrom, setQuizFrom] = useState(() => lastQuizMark(plays));
  const myTurn = state.table.phase === 'playing' && state.table.currentPlayer === 'self';
  const quizDue = quizOn && myTurn && plays - quizFrom >= TABLE_QUIZ_EVERY;
  const tableQuiz = useMemo(() => (quizDue ? tableQuestion(state, game.seed + plays) : null), [quizDue, state, game.seed, plays]);
  const canAct = myTurn && !tableQuiz;
  const switchQuiz = (on: boolean) => {
    setQuizOn(on);
    setQuizFrom(lastQuizMark(plays));
    saveTraining({ ...loadTraining(), tableQuiz: on });
  };
  const [tipsOn, setTipsOn] = useState(() => loadTraining().sayingTips !== false);
  const switchTips = (on: boolean) => {
    setTipsOn(on);
    saveTraining({ ...loadTraining(), sayingTips: on });
  };
  const matched = useMemo(() => (canAct && tipsOn ? matchSayings(state, 'self') : []), [canAct, tipsOn, state]);
  const tips = useMemo(() => tableTips(state, matched, true), [state, matched]);
  const today = getLocalDateKey(new Date());
  const partnerTurn = `${game.seed}:${state.history.length}`;
  const partnerAllowed = tips.some((scene) => scene.id === 'partner') && partnerTipAllowed(loadTraining(), today, partnerTurn, PARTNER_TIPS_PER_DAY);
  useEffect(() => {
    if (!partnerAllowed) return;
    const training = loadTraining();
    const next = addPartnerTip(training, today, partnerTurn, PARTNER_TIPS_PER_DAY);
    if (next !== training) saveTraining(next);
  }, [partnerAllowed, today, partnerTurn]);
  const sayingScenes = useMemo(() => (partnerAllowed ? tips : tips.filter((scene) => scene.id !== 'partner')), [tips, partnerAllowed]);

  useEffect(() => {
    if (state.table.phase !== 'playing' || state.table.currentPlayer === 'self') return undefined;
    const position = state.table.currentPlayer;
    const decision = decideAction(state, position);
    const delay = state.players.self.isOut
      ? AI_FINISHED_DELAY_MS
      : decision.action.type === 'pass'
        ? AI_PASS_DELAY_MS
        : AI_PLAY_DELAY_MS;
    const timer = setTimeout(() => {
      const result = applyGameAction(state, position, decision.action);
      onState(result.valid ? result.state : applyGameAction(state, position, { type: 'pass' }).state);
    }, delay);
    return () => clearTimeout(timer);
  }, [state, onState]);

  useEffect(() => {
    if (!passConfirmPending) return undefined;
    const timer = setTimeout(() => setPassConfirmPending(false), PASS_CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [passConfirmPending]);

  const hand = useMemo(() => sortByPower(state.players.self.cards, level), [state.players.self.cards, level]);
  const activeGroups = useMemo(() => reconcileCustomGroups(customGroups, hand), [customGroups, hand]);
  const selectedCards = useMemo(() => hand.filter((card) => selected.includes(card.id ?? '')), [hand, selected]);
  const selectedPattern = useMemo(
    () => (selectedCards.length > 0 ? getPreferredPattern(classifyHand(selectedCards, level).patterns, level) : null),
    [selectedCards, level],
  );
  const roundSteps = useMemo(() => currentRound(game), [game]);
  const roundOpen = !!game.state.table.lastHand;
  const round = useMemo(() => (roundOpen ? latestByPlayer(roundSteps) : {}), [roundOpen, roundSteps]);
  const choices = useMemo(() => (myTurn ? playChoices(state, selected) : []), [myTurn, state, selected]);
  const active = choices.find((pattern) => choiceKey(pattern) === chosen) ?? getPreferredPattern(choices, level);
  const options = useMemo(() => (myTurn && showOptions ? legalOptions(state) : []), [myTurn, showOptions, state]);
  const result = useMemo(() => getDealResult(state), [state]);
  const review = useMemo(() => (result ? reviewDeal(game) : null), [result, game]);
  const differences = review?.decisions.filter((item) => !item.agrees) ?? [];
  const agreements = review?.decisions.filter((item) => item.agrees) ?? [];
  const last = state.table.lastHand;
  const playAction: GameAction | null = useMemo(
    () => (selected.length > 0 ? { type: 'play', cardIds: selected, patternType: active?.type, wildAssignments: active?.wildAssignments } : null),
    [selected, active],
  );
  const illegalPlayReason = useMemo(
    () => (canAct && playAction ? explainIllegal(state, playAction) : null),
    [canAct, playAction, state],
  );

  // 牌局结束时自动回顶，方便直接看名次和复盘。
  const hasResult = Boolean(result);
  useEffect(() => {
    if (hasResult) window.scrollTo({ top: 0 });
  }, [hasResult]);

  const updateCustomGroups = useCallback((next: string[][]) => {
    setCustomGroups(next);
    if (groupSaveKey) saveHandGroups(groupSaveKey, game.seed, next);
  }, [groupSaveKey, game.seed]);

  const handleSortChange = (mode: HandSortMode) => {
    setSortMode(mode);
    setHandSortMode(mode);
  };

  const commit = (action: GameAction) => {
    const explanation = explainIllegal(state, action);
    if (explanation) {
      setMessage({ tone: 'error', text: explanation });
      return;
    }
    const nextState = applyGameAction(state, 'self', action).state;
    onState(nextState);
    const reconciled = reconcileCustomGroups(activeGroups, nextState.players.self.cards);
    if (reconciled.length !== activeGroups.length) updateCustomGroups(reconciled);
    setSelected([]);
    setChosen(null);
    setPassConfirmPending(false);
    setMessage(null);
    setShowOptions(false);
  };

  const handlePass = () => {
    if (!last) return;
    if (selected.length > 0 && !passConfirmPending) {
      setPassConfirmPending(true);
      setMessage({ tone: 'hint', text: `你选了 ${selected.length} 张牌，再点一次「过」才算过。` });
      return;
    }
    commit({ type: 'pass' });
  };

  const fastForwardRest = () => {
    if (!state.players.self.isOut || state.table.phase !== 'playing') return;
    let current = state;
    for (let step = 0; step < FAST_FORWARD_MAX_STEPS && current.table.phase === 'playing'; step += 1) {
      const position = current.table.currentPlayer;
      if (position === 'self') break;
      const decision = decideAction(current, position);
      const outcome = applyGameAction(current, position, decision.action);
      current = outcome.valid ? outcome.state : applyGameAction(current, position, { type: 'pass' }).state;
    }
    onState(current);
  };

  const toggleCard = (id: string) => {
    setChosen(null);
    setPassConfirmPending(false);
    setMessage(null);
    setSelected((previous) => (previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id]));
  };

  const toggleColumn = (cardIds: string[]) => {
    setChosen(null);
    setPassConfirmPending(false);
    setMessage(null);
    setSelected((previous) => {
      const allSelected = cardIds.length > 0 && cardIds.every((id) => previous.includes(id));
      if (allSelected) return previous.filter((id) => !cardIds.includes(id));
      const added = cardIds.filter((id) => !previous.includes(id));
      return [...previous, ...added];
    });
  };

  const groupSelected = () => {
    if (selected.length === 0) return;
    updateCustomGroups(addCustomGroup(activeGroups, selected, hand));
    setSelected([]);
    setChosen(null);
    setPassConfirmPending(false);
    setMessage(null);
  };

  const ungroupSelected = () => {
    if (selected.length === 0) return;
    const picked = new Set(selected);
    const next = activeGroups.filter((group) => group.every((id) => !picked.has(id)));
    if (next.length !== activeGroups.length) updateCustomGroups(next);
    setSelected([]);
    setChosen(null);
    setPassConfirmPending(false);
  };

  const resetGroups = () => {
    updateCustomGroups([]);
  };

  const clearSelection = () => {
    setSelected([]);
    setChosen(null);
    setPassConfirmPending(false);
    setMessage(null);
  };

  const pick = (play: Play) => {
    setSelected(play.cards.map((card) => card.id ?? ''));
    setChosen(choiceKey(play.pattern));
    setPassConfirmPending(false);
    setShowOptions(false);
    setMessage(null);
  };

  const hint = () => {
    const decision = decideAction(state, 'self');
    // 每天的次数上限只管自动弹出的提醒；点“提示”是自己要看的，不受限。
    const saying = differingNote(tableTips(state, matchSayings(state, 'self'), true), decision.play, state.players.self.cardCount, level) ?? undefined;
    if (decision.play) {
      pick(decision.play);
      setMessage({ tone: 'hint', text: `教练建议：出 ${describePattern(decision.play.pattern)}${wildNote(decision.play.pattern, level)}（已帮你选好）。${decision.reason}`, saying });
    } else {
      setSelected([]);
      setMessage({ tone: 'hint', text: `教练建议：过。${decision.reason}`, saying });
    }
  };

  const finish = (event: MouseEvent) => {
    if (groupSaveKey) saveHandGroups(groupSaveKey, game.seed, null);
    onFinish(result?.winners === 'us', event.timeStamp - startedAt);
  };

  const lastPlay = last?.pattern ? { cards: last.cards, pattern: last.pattern } : null;

  return (
    <div className={embedded ? 'space-y-3 rounded-2xl bg-[#0f2818] p-3 text-white shadow-soft' : 'space-y-3 pb-2 text-white'}>
      <div className="flex items-center gap-2">
        {!embedded && (
          <button type="button" onClick={onPause} aria-label="暂停，回到上一页" className="min-h-11 min-w-11 rounded-lg bg-white/10 p-2">
            <ArrowLeft className="h-5 w-5" />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold text-white">{title ?? '教练牌桌 · 基础水平电脑'}</h2>
          <div className="text-xs text-yellow-200">{subtitle ?? `打 ${level} · 红桃 ${level} 是配 · 不限时，退出后可接着打`}</div>
        </div>
        {!result && (
          <button
            type="button"
            aria-expanded={showSettings}
            aria-label="牌桌设置"
            onClick={() => setShowSettings((value) => !value)}
            className="min-h-11 min-w-11 rounded-lg bg-white/10 p-2"
          >
            <Settings2 className="h-5 w-5" />
          </button>
        )}
      </div>

      {headerExtra}

      {showSettings && !result && (
        <div className="space-y-2 rounded-xl border border-white/10 bg-[#1a3d26] p-3">
          <p className="text-xs font-bold text-gray-300">牌桌设置</p>
          <button type="button" aria-pressed={quizOn} onClick={() => switchQuiz(!quizOn)} className="flex min-h-11 w-full items-center justify-between rounded-lg bg-white/5 px-3 text-sm text-gray-100">
            <span>随堂记牌提问</span>
            <b className={quizOn ? 'text-yellow-300' : 'text-gray-400'}>{quizOn ? '开' : '关'}</b>
          </button>
          <p className="text-[11px] text-gray-400">
            {quizOn ? `大约每 ${TABLE_QUIZ_EVERY} 手、轮到你时问一题记牌。` : '打开后，打牌中间会穿插记牌小问。'}
          </p>
          <button type="button" aria-pressed={tipsOn} onClick={() => switchTips(!tipsOn)} className="flex min-h-11 w-full items-center justify-between rounded-lg bg-white/5 px-3 text-sm text-gray-100">
            <span>口诀提醒</span>
            <b className={tipsOn ? 'text-yellow-300' : 'text-gray-400'}>{tipsOn ? '开' : '关'}</b>
          </button>
          <p className="text-[11px] text-gray-400">
            {tipsOn ? `轮到你时，用得上的口诀显示在手牌上方，点开看意思。“对家的牌不压”只在你能用炸弹压队友时提醒，每天最多 ${PARTNER_TIPS_PER_DAY} 次。` : '打开后，轮到你时提醒用得上的口诀。'}
          </p>
          {settingsExtra}
        </div>
      )}

      <div className="flex gap-1.5">
        {(['enemy2', 'teammate', 'enemy1'] as PlayerPosition[]).map((position) => (
          <Seat key={position} position={position} state={state} action={round[position]} />
        ))}
      </div>

      <div className="flex h-[204px] flex-col rounded-xl border border-white/10 bg-[#143521] p-2">
        {lastPlay && last ? (
          <>
            <p className="mb-1.5 shrink-0 truncate text-[11px] text-gray-300">
              {result ? '这一副打完了，最后一轮：' : `本轮：要压 ${POSITION_NAMES[last.player]} 的 ${describePattern(lastPlay.pattern)}${wildNote(lastPlay.pattern, level)}`}
            </p>
            <RoundLog
              steps={roundSteps}
              level={level}
              currentPlayer={state.table.currentPlayer}
              playing={state.table.phase === 'playing'}
            />
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center text-center">
            <p className={`text-sm ${myTurn ? 'font-bold text-yellow-300' : 'text-gray-200'}`}>
              {myTurn ? '新一轮 · 轮到你领出：出任何一手合法的牌' : `新一轮 · 等${POSITION_NAMES[state.table.currentPlayer]}领出…`}
            </p>
            {roundSteps.length > 0 && (
              <p className="mt-1 text-[11px] text-gray-400">上一轮已结束，桌面已清空</p>
            )}
          </div>
        )}
      </div>

      {result && review && (
        <div className="space-y-3">
          <div className={`rounded-xl border p-3 ${result.winners === 'us' ? 'border-green-500/30 bg-green-900/30' : 'border-yellow-500/30 bg-yellow-900/20'}`}>
            <p className={`flex items-center gap-2 font-bold ${result.winners === 'us' ? 'text-green-300' : 'text-yellow-200'}`}>
              {result.winners === 'us' ? <CheckCircle2 className="h-5 w-5" /> : <XCircle className="h-5 w-5" />}
              {result.summary}
            </p>
            <p className="mt-1 text-sm text-gray-200">名次：{result.order.map((position, index) => `${FINISH_NAMES[index + 1]} ${POSITION_NAMES[position]}`).join(' · ')}</p>
            {resultExtra}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => reviewDiffRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              className="min-h-11 rounded-xl bg-white/10 text-sm font-semibold text-white"
            >
              看差异复盘（{differences.length}）
            </button>
            <button type="button" onClick={finish} className="min-h-11 rounded-xl bg-yellow-500 text-sm font-bold text-black">
              {finishLabel}
            </button>
          </div>
          <div className="space-y-2 rounded-xl bg-[#1a3d26] p-3">
            <h3 className="text-sm font-bold text-gray-200">复盘总结（基础建议，仅供参考）</h3>
            <p className="text-sm text-gray-200">{review.summary}</p>
            {review.notes.length > 0 && (
              <>
                <p className="text-xs font-bold text-yellow-200">最要注意的地方</p>
                <ul className="list-disc space-y-1 pl-5 text-sm text-gray-200">
                  {review.notes.map((item) => <li key={`${item.index}-${item.text}`}>第 {item.index + 1} 步：{item.text}</li>)}
                </ul>
              </>
            )}
          </div>

          <div className="space-y-2 rounded-xl bg-[#1a3d26] p-3">
            <h3 className="text-sm font-bold text-gray-200">① 开局手牌</h3>
            <p className="text-sm text-gray-200">{review.opening.text}</p>
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              {review.opening.plan.map((play, index) => (
                <div key={index} className="min-w-0">
                  <p className="text-[11px] text-gray-400">{describePattern(play.pattern)}{wildNote(play.pattern, level)}</p>
                  <MiniPlay play={play} level={level} size="xs" />
                </div>
              ))}
            </div>
          </div>

          <div ref={reviewDiffRef} className="space-y-2 rounded-xl bg-[#1a3d26] p-3">
            <h3 className="text-sm font-bold text-gray-200">② 你的每次决定 vs 教练建议</h3>
            {differences.length > 0 && <p className="text-xs text-gray-400">点开任意一条看牌面与教练理由</p>}
            {review.decisions.length === 0 && <p className="text-sm text-gray-300">这一副你还没轮到出牌就结束了。</p>}
            {review.decisions.length > 0 && differences.length === 0
              ? <p className="text-sm text-gray-300">每一次都和教练建议一样。</p>
              : differences.map((item) => <DecisionCard key={item.index} item={item} level={level} />)}
            {agreements.length > 0 && (
              <button type="button" onClick={() => setShowAgreed((value) => !value)} className="min-h-11 w-full rounded-lg bg-white/5 text-sm text-gray-200">
                {showAgreed ? '收起一致的决定' : `再看看和建议一致的 ${agreements.length} 次`}
              </button>
            )}
            {showAgreed && agreements.map((item) => <DecisionCard key={item.index} item={item} level={level} />)}
          </div>

          <SayingReviewBlock items={review.sayings} />

          {review.moments.length > 0 && (
            <div className="space-y-2 rounded-xl bg-[#1a3d26] p-3">
              <h3 className="text-sm font-bold text-gray-200">③ 这一副的关键时刻</h3>
              <ul className="space-y-1 text-sm text-gray-200">
                {review.moments.map((item) => <li key={`${item.index}-${item.text}`}><span className="text-gray-400">第 {item.index + 1} 步：</span>{item.text}</li>)}
              </ul>
            </div>
          )}

          <button type="button" onClick={finish} className="min-h-11 w-full rounded-xl bg-yellow-500 font-bold text-black">{finishLabel}</button>
          <button type="button" onClick={() => setShowSteps((value) => !value)} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-white/5 text-sm text-gray-200">
            <ListChecks className="h-4 w-4" />{showSteps ? '收起' : `回看每一手（共 ${review.steps.length} 步）`}
          </button>
          {showSteps && (
            <ol className="space-y-1 text-sm">
              {review.steps.map((step) => (
                <li key={step.index} className={`rounded-lg px-2 py-1.5 ${step.player === 'self' ? 'bg-yellow-900/20' : 'bg-white/5'}`}>
                  <span className="text-gray-400">{step.index + 1}. </span>
                  <span className="font-semibold text-white">{POSITION_NAMES[step.player]}</span>
                  <span className="text-gray-400">（剩 {step.cardsBefore} 张）</span>
                  {step.play ? <> {step.leads ? '领出' : '压上'} <b className="text-green-200">{describePattern(step.play.pattern)}</b>{wildNote(step.play.pattern, level)}</> : <span className="text-gray-300"> 过</span>}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {!result && (
        <>
          {tableQuiz && (
            <div className="space-y-3 rounded-2xl border border-border bg-card p-3.5 text-foreground shadow-soft">
              <p className="text-xs font-bold text-primary">随堂记牌：先答一题再出牌</p>
              <ChoiceQuizView key={plays} nextLabel="接着打" onDone={(answer) => {
                recordPracticeResult('memory', answer.correct, answer.ms);
                setQuizFrom(lastQuizMark(plays));
              }} quiz={{
                level,
                tier: tierFor(loadTraining().abilities.memory),
                prompt: tableQuiz.prompt,
                groups: [],
                options: tableQuiz.options,
                correctIndex: tableQuiz.correctIndex,
                explanation: tableQuiz.explanation,
              }} />
              <button type="button" onClick={() => switchQuiz(false)} className="min-h-11 w-full rounded-xl border border-border bg-secondary text-sm font-medium text-muted-foreground">不想被打断：关掉随堂提问</button>
            </div>
          )}
          {state.players.self.isOut ? (
            <div className="space-y-2 rounded-xl border border-green-500/30 bg-green-900/25 p-3">
              <p role="status" className="text-sm font-bold text-green-200">
                你已经出完（{FINISH_NAMES[state.players.self.finishOrder]}），正在看其他三家打完…
              </p>
              <button
                type="button"
                onClick={fastForwardRest}
                className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-yellow-500 text-sm font-bold text-black"
              >
                <FastForward className="h-4 w-4" />直接看结果
              </button>
            </div>
          ) : (
            <>
              <div className="flex min-h-[2.25rem] items-center rounded-lg border border-white/10 bg-[#143521] px-2.5 py-1 text-xs text-gray-200">
                {selected.length > 0 ? (
                  <p className="min-w-0 flex-1 truncate">
                    已选 {selected.length} 张：
                    {active ? (
                      <b className="text-yellow-200">{describePattern(active)}{wildNote(active, level)}</b>
                    ) : selectedPattern ? (
                      <b className="text-green-200">{describePattern(selectedPattern)}{wildNote(selectedPattern, level)}</b>
                    ) : (
                      <span className="text-amber-200">还不成牌型</span>
                    )}
                    {illegalPlayReason && <span className="ml-1.5 text-red-300">· {illegalPlayReason}</span>}
                  </p>
                ) : (
                  <p className="min-w-0 flex-1 truncate text-gray-300">
                    你的手牌（{hand.length} 张）{round.self ? ` · 本圈你${round.self.play ? `出了 ${describePattern(round.self.play.pattern)}` : '过了'}` : ''}
                    {myTurn && <b className="ml-1 text-yellow-300">· 轮到你了</b>}
                  </p>
                )}
              </div>
              <GroupedHandView
                cards={hand}
                level={level as GameLevel}
                sortMode={sortMode}
                onSortChange={handleSortChange}
                customGroups={activeGroups}
                selectedIds={selected}
                onToggleCard={toggleCard}
                onToggleColumn={toggleColumn}
                canGroup
                onGroupSelected={groupSelected}
                onUngroupSelected={ungroupSelected}
                onResetGroups={resetGroups}
                onClearSelection={clearSelection}
              />

              {myTurn && selected.length > 0 && choices.length > 1 && (
                <div className="space-y-1">
                  <p className="text-xs text-gray-300">这几张有多种出法，选一种：</p>
                  <div className="flex flex-wrap gap-2">
                    {choices.map((pattern) => (
                      <button key={choiceKey(pattern)} type="button" aria-pressed={pattern === active} onClick={() => setChosen(choiceKey(pattern))}
                        className={`min-h-11 rounded-lg px-3 text-sm ${pattern === active ? 'bg-yellow-500 font-bold text-black' : 'bg-white/10 text-gray-100'}`}>
                        {describePattern(pattern)}{wildNote(pattern, level)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={!canAct || selected.length === 0 || Boolean(illegalPlayReason)}
                  onClick={() => playAction && commit(playAction)}
                  className="min-h-12 w-full rounded-xl bg-yellow-500 text-base font-bold text-black disabled:opacity-30"
                >
                  {selected.length > 0 ? `出这 ${selected.length} 张` : '出牌'}
                </button>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={!canAct || !last}
                    onClick={handlePass}
                    className={`min-h-11 rounded-xl text-sm font-semibold disabled:opacity-30 ${passConfirmPending ? 'bg-amber-500 text-black' : 'bg-white/15 text-white'}`}
                  >
                    {passConfirmPending ? '确认过' : '过'}
                  </button>
                  <button type="button" disabled={!canAct} onClick={hint} className="flex min-h-11 items-center justify-center gap-1 rounded-xl bg-white/10 text-sm text-white disabled:opacity-30">
                    <Lightbulb className="h-4 w-4 text-yellow-400" />提示
                  </button>
                  <button type="button" disabled={!canAct} aria-expanded={showOptions} onClick={() => setShowOptions((value) => !value)} className="min-h-11 rounded-xl bg-white/10 text-sm text-white disabled:opacity-30">能出什么</button>
                </div>
              </div>

              {message && (
                <p
                  role="status"
                  className={`animate-in fade-in zoom-in-95 rounded-lg p-2.5 text-sm duration-200 motion-reduce:animate-none ${message.tone === 'error' ? 'border border-red-500/30 bg-red-900/20 text-red-100' : 'border border-yellow-500/30 bg-yellow-900/20 text-yellow-100'}`}
                >
                  {message.text}
                  {tipsOn && message.saying ? ` ${message.saying}` : ''}
                </p>
              )}

              {sayingScenes.length > 0 && <SayingTips key={state.history.length} state={state} scenes={sayingScenes} />}

              {myTurn && showOptions && (
                <div className="space-y-2 rounded-xl bg-[#1a3d26] p-3">
                  {options.length === 0
                    ? <p className="text-sm text-gray-200">没有能压过 {last?.pattern ? describePattern(last.pattern) : '上一手'} 的牌，只能过。</p>
                    : options.map((group) => (
                      <div key={group.type}>
                        <p className="mb-1 text-xs font-bold text-gray-300">{typeLabel(group.type)}（{group.plays.length} 种）</p>
                        <div className="flex flex-wrap gap-1.5">
                          {group.plays.map((play) => (
                            <button key={choiceKey(play.pattern)} type="button" onClick={() => pick(play)}
                              className="min-h-11 rounded-lg bg-white/10 px-2.5 text-xs text-gray-100">
                              {describePattern(play.pattern).replace(`${typeLabel(group.type)} `, '')}{wildNote(play.pattern, level)}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  <p className="text-[11px] text-gray-400">点一种就帮你选好牌并收起列表，再按“出牌”。同样大小的出法只列一种。</p>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

interface CoachTableProps {
  seed: number;
  saveKey: string;
  onPause: () => void;
  onFinish: (won: boolean, ms: number) => void;
  finishLabel: string;
  embedded?: boolean;
}

/** 单副教练牌：按种子开局，每一步按入口存档。 */
export function CoachTable({ seed, saveKey, onPause, onFinish, finishLabel, embedded }: CoachTableProps) {
  const [game, setGame] = useState<TableGame>(() => restore(seed, loadTraining().tables[saveKey]));
  const onState = useCallback((next: GameState) => {
    saveTable(saveKey, seed, next);
    setGame((previous) => ({ ...previous, state: next }));
  }, [saveKey, seed]);
  return (
    <CoachTableView game={game} onState={onState} onPause={onPause} finishLabel={finishLabel} embedded={embedded} groupSaveKey={saveKey}
      onFinish={(won, ms) => {
        saveTable(saveKey, seed, null);
        saveHandGroups(saveKey, seed, null);
        onFinish(won, ms);
      }} />
  );
}

function randomSeed(): number {
  return Math.floor(Math.random() * 2 ** 32);
}

/** 训练页里单独打：退出后再进来接着打同一副；打完记战绩，再发一副。 */
export function CoachTablePractice({ onBack }: { onBack: () => void }) {
  const [seed, setSeed] = useState(() => loadTraining().tables.free?.seed ?? randomSeed());
  return (
    <CoachTable key={seed} seed={seed} saveKey="free" onPause={onBack} finishLabel="再来一副"
      onFinish={(won) => {
        recordTableResult(won);
        setSeed(randomSeed());
        window.scrollTo({ top: 0 });
      }} />
  );
}