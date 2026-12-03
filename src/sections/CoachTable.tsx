import { useEffect, useMemo, useState } from 'react';
import type { MouseEvent } from 'react';
import { ArrowLeft, CheckCircle2, Lightbulb, ListChecks, XCircle } from 'lucide-react';
import { CardTable } from '@/components/CardTable';
import { CardView } from '@/components/CardView';
import { applyGameAction, createTableGame, FINISH_NAMES, getDealResult } from '@/domain/guandanGame';
import type { GameAction, TableGame } from '@/domain/guandanGame';
import { getPreferredPattern, RULESET_ID } from '@/domain/guandanRules';
import type { HandPattern } from '@/domain/guandanRules';
import { playSignature } from '@/domain/moveGenerator';
import type { Play } from '@/domain/moveGenerator';
import { describePattern, typeLabel } from '@/domain/quiz';
import { decideAction } from '@/domain/tableAI';
import { explainIllegal, legalOptions, playChoices, replayDeal, reviewDeal } from '@/domain/tableCoach';
import { orderForPattern, sortByPower } from '@/lib/cardSort';
import { recordTableResult } from '@/lib/dailyTraining';
import { loadTraining, saveTraining } from '@/lib/storage';
import { SUIT_SYMBOLS } from '@/types/guandan';
import type { GameLevel } from '@/types/guandan';
import type { SavedTable } from '@/types/training';
import type { GameState, PlayerPosition } from '@/types/simulation';
import { POSITION_NAMES } from '@/types/simulation';

/** 电脑玩家每步之间停一下，方便看清谁出了什么。 */
const AI_DELAY_MS = 900;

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

function MiniPlay({ play, level }: { play: Play; level: string }) {
  const cards = useMemo(() => orderForPattern(play.cards, play.pattern, level), [play, level]);
  return (
    <div className="flex flex-wrap gap-1">
      {cards.map((card) => <CardView key={card.id} card={card} level={level as GameLevel} size="sm" />)}
    </div>
  );
}

interface RoundAction {
  play?: Play;
}

/** 这一圈里每个人最近一次是出了什么还是过了。 */
function currentRound(game: TableGame): Partial<Record<PlayerPosition, RoundAction>> {
  if (!game.state.table.lastHand) return {};
  const steps = replayDeal(game);
  const start = steps.map((step) => step.leads).lastIndexOf(true);
  const round: Partial<Record<PlayerPosition, RoundAction>> = {};
  for (const step of steps.slice(Math.max(start, 0))) round[step.player] = { play: step.play };
  return round;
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

interface CoachTableProps {
  seed: number;
  saveKey: string;
  onPause: () => void;
  /** 打完后点结束按钮：won = 你们队拿到头游。 */
  onFinish: (won: boolean, ms: number) => void;
  finishLabel: string;
}

export function CoachTable({ seed, saveKey, onPause, onFinish, finishLabel }: CoachTableProps) {
  const [game, setGame] = useState<TableGame>(() => restore(seed, loadTraining().tables[saveKey]));
  const [selected, setSelected] = useState<string[]>([]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'hint' | 'error'; text: string } | null>(null);
  const [showOptions, setShowOptions] = useState(false);
  const [showSteps, setShowSteps] = useState(false);
  const [startedAt] = useState(() => performance.now());
  const { state, level } = game;
  const myTurn = state.table.phase === 'playing' && state.table.currentPlayer === 'self';

  useEffect(() => {
    if (state.table.phase !== 'playing' || state.table.currentPlayer === 'self') return undefined;
    const timer = setTimeout(() => {
      const position = state.table.currentPlayer;
      const result = applyGameAction(state, position, decideAction(state, position).action);
      const next = result.valid ? result.state : applyGameAction(state, position, { type: 'pass' }).state;
      saveTable(saveKey, seed, next);
      setGame((previous) => ({ ...previous, state: next }));
    }, AI_DELAY_MS);
    return () => clearTimeout(timer);
  }, [state, saveKey, seed]);

  const hand = useMemo(() => sortByPower(state.players.self.cards, level), [state.players.self.cards, level]);
  const round = useMemo(() => currentRound(game), [game]);
  const choices = useMemo(() => (myTurn ? playChoices(state, selected) : []), [myTurn, state, selected]);
  const active = choices.find((pattern) => choiceKey(pattern) === chosen) ?? getPreferredPattern(choices);
  const options = useMemo(() => (myTurn && showOptions ? legalOptions(state) : []), [myTurn, showOptions, state]);
  const result = getDealResult(state);
  const review = useMemo(() => (result ? reviewDeal(game) : null), [result, game]);
  const last = state.table.lastHand;

  const commit = (action: GameAction) => {
    const explanation = explainIllegal(state, action);
    if (explanation) {
      setMessage({ tone: 'error', text: explanation });
      return;
    }
    const next = applyGameAction(state, 'self', action).state;
    saveTable(saveKey, seed, next);
    setGame((previous) => ({ ...previous, state: next }));
    setSelected([]);
    setChosen(null);
    setMessage(null);
    setShowOptions(false);
  };

  const toggle = (index: number) => {
    const id = hand[index].id ?? '';
    setChosen(null);
    setMessage(null);
    setSelected((previous) => (previous.includes(id) ? previous.filter((item) => item !== id) : [...previous, id]));
  };

  const pick = (play: Play) => {
    setSelected(play.cards.map((card) => card.id ?? ''));
    setChosen(choiceKey(play.pattern));
    setMessage(null);
  };

  const hint = () => {
    const decision = decideAction(state, 'self');
    if (decision.play) {
      pick(decision.play);
      setMessage({ tone: 'hint', text: `建议出 ${describePattern(decision.play.pattern)}${wildNote(decision.play.pattern, level)}（已帮你选好）。${decision.reason}` });
    } else {
      setSelected([]);
      setMessage({ tone: 'hint', text: `建议：过。${decision.reason}` });
    }
  };

  const finish = (event: MouseEvent) => {
    saveTable(saveKey, seed, null);
    onFinish(result?.winners === 'us', event.timeStamp - startedAt);
  };

  const selectedIndices = hand.flatMap((card, index) => (selected.includes(card.id ?? '') ? [index] : []));
  const lastPlay = last?.pattern ? { cards: last.cards, pattern: last.pattern } : null;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <button type="button" onClick={onPause} aria-label="暂停，回到上一页" className="min-h-11 min-w-11 rounded-lg bg-white/10 p-2">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold text-white">教练牌桌 · 基础水平电脑</h2>
          <p className="text-xs text-yellow-200">打 {level} · 红桃 {level} 是配 · 不限时，退出后可接着打</p>
        </div>
      </div>

      <div className="flex gap-1.5">
        {(['enemy2', 'teammate', 'enemy1'] as PlayerPosition[]).map((position) => (
          <Seat key={position} position={position} state={state} action={round[position]} />
        ))}
      </div>

      <div className="min-h-[5.5rem] rounded-xl border border-white/10 bg-[#143521] p-2.5">
        {lastPlay && last ? (
          <>
            <p className="mb-1.5 text-xs text-gray-300">{POSITION_NAMES[last.player]}出了 <b className="text-white">{describePattern(lastPlay.pattern)}</b>{wildNote(lastPlay.pattern, level)}</p>
            <MiniPlay play={lastPlay} level={level} />
          </>
        ) : (
          <p className="py-6 text-center text-sm text-gray-400">
            {result ? '这一副打完了' : myTurn ? '轮到你领出：出任何一手合法的牌' : `等${POSITION_NAMES[state.table.currentPlayer]}领出…`}
          </p>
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
          </div>
          <div className="space-y-2 rounded-xl bg-[#1a3d26] p-3">
            <h3 className="text-sm font-bold text-gray-200">复盘：值得注意的地方（基础建议，仅供参考）</h3>
            {review.notes.length === 0
              ? <p className="text-sm text-gray-300">这一副没发现明显的问题。</p>
              : (
                <ul className="list-disc space-y-1 pl-5 text-sm text-gray-200">
                  {review.notes.map((item) => <li key={`${item.index}-${item.text}`}>第 {item.index + 1} 步：{item.text}</li>)}
                </ul>
              )}
          </div>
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
          <p className="text-xs text-gray-300">
            你的手牌（{hand.length} 张）{round.self ? ` · 这一圈你${round.self.play ? `出了 ${describePattern(round.self.play.pattern)}` : '过了'}` : ''}
            {myTurn && <b className="ml-1 text-yellow-300">轮到你了</b>}
          </p>
          <CardTable cards={hand} level={level as GameLevel} onCardClick={toggle} selectedIndices={selectedIndices} size="sm" />

          {message && (
            <p role="status" className={`rounded-lg p-2.5 text-sm ${message.tone === 'error' ? 'border border-red-500/30 bg-red-900/20 text-red-100' : 'border border-yellow-500/30 bg-yellow-900/20 text-yellow-100'}`}>
              {message.text}
            </p>
          )}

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

          <div className="grid grid-cols-4 gap-2">
            <button type="button" disabled={!myTurn} onClick={() => commit({ type: 'pass' })} className="min-h-11 rounded-xl bg-white/10 text-sm text-white disabled:opacity-30">过</button>
            <button type="button" disabled={!myTurn} onClick={hint} className="flex min-h-11 items-center justify-center gap-1 rounded-xl bg-white/10 text-sm text-white disabled:opacity-30">
              <Lightbulb className="h-4 w-4 text-yellow-400" />提示
            </button>
            <button type="button" disabled={!myTurn} aria-expanded={showOptions} onClick={() => setShowOptions((value) => !value)} className="min-h-11 rounded-xl bg-white/10 text-sm text-white disabled:opacity-30">能出什么</button>
            <button type="button" disabled={!myTurn || selected.length === 0}
              onClick={() => commit({ type: 'play', cardIds: selected, patternType: active?.type, wildAssignments: active?.wildAssignments })}
              className="min-h-11 rounded-xl bg-yellow-500 text-sm font-bold text-black disabled:opacity-30">
              {selected.length > 0 ? `出 ${selected.length} 张` : '出牌'}
            </button>
          </div>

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
              <p className="text-[11px] text-gray-400">点一种就帮你选好牌，再按“出牌”。同样大小的出法只列一种。</p>
            </div>
          )}
        </>
      )}
    </div>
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