import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ChevronDown, ChevronUp, Lightbulb, RotateCcw, Trophy } from 'lucide-react';
import { ConfirmDialog } from '@/components/app';
import { CardView } from '@/components/CardView';
import { GroupedHandView } from '@/components/GroupedHandView';
import { cardText, returnCandidates, TEAM_NAMES } from '@/domain/guandanMatch';
import type { CardTransfer, TributePlan } from '@/domain/guandanMatch';
import {
  chooseReturn,
  chooseTribute,
  newMatchSave,
  nextDeal,
  previewSettlement,
  resolveMatch,
  restoreMatch,
  startPlay,
} from '@/domain/matchTable';
import type { MatchSave, MatchView } from '@/domain/matchTable';
import { chooseReturnCard, chooseTributeCard } from '@/domain/tableAI';
import { sortByPower } from '@/lib/cardSort';
import type { HandSortMode } from '@/lib/handLayout';
import { recordTableResult } from '@/lib/dailyTraining';
import { loadTraining, saveHandGroups, saveTraining } from '@/lib/storage';
import { loadUiPrefs, setHandSortMode } from '@/lib/uiPrefs';
import type { GameLevel } from '@/types/guandan';
import type { GameState } from '@/types/simulation';
import { POSITION_NAMES } from '@/types/simulation';
import { CoachTableView } from './CoachTable';

function randomSeed(): number {
  return Math.floor(Math.random() * 2 ** 32);
}

function persist(save: MatchSave | null): void {
  saveTraining({ ...loadTraining(), match: save });
}

function MatchHeader({ save }: { save: MatchSave }) {
  const { match } = save;
  const level = match.playedFor ? match.levels[match.playedFor] : '2';
  const whose = match.playedFor ? `${TEAM_NAMES[match.playedFor]}的级` : '第一副，两队都从 2 打起';
  return (
    <>
      <p>第 {match.dealNumber} 副 · 打 {level}（{whose}）· 红桃 {level} 是配</p>
      <p className="text-gray-300">级数：你们队 <b className="text-white">{match.levels.us}</b> · 对手 <b className="text-white">{match.levels.them}</b> · 打到有一队过 A</p>
    </>
  );
}

function TransferRow({ item, kind, level }: { item: CardTransfer; kind: '进贡' | '还贡'; level: string }) {
  return (
    <li className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-2 py-1 text-sm text-gray-200">
      <span className="min-w-0"><b className="text-white">{kind}</b>：{POSITION_NAMES[item.from]} → {POSITION_NAMES[item.to]}</span>
      <CardView card={item.card} level={level as GameLevel} size="xs" />
    </li>
  );
}

function TributeRecallBanner({ plan, returns, level }: { plan: TributePlan; returns: CardTransfer[]; level: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl border border-white/10 bg-[#1a3d26]">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 w-full items-center justify-between gap-2 px-3 text-xs font-medium text-yellow-200"
      >
        <span>{open ? '收起这一副的进贡 / 还贡' : '查看这一副的进贡 / 还贡'}</span>
        {open ? <ChevronUp className="h-4 w-4 shrink-0" /> : <ChevronDown className="h-4 w-4 shrink-0" />}
      </button>
      {open && (
        <div className="space-y-2 border-t border-white/10 px-3 py-2.5">
          <p className="text-xs text-gray-200">{plan.text}</p>
          {plan.tributes.length > 0 && (
            <ul className="space-y-1">
              {plan.tributes.map((item) => <TransferRow key={`t-${item.from}`} item={item} kind="进贡" level={level} />)}
              {returns.map((item) => <TransferRow key={`r-${item.from}`} item={item} kind="还贡" level={level} />)}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/** 开打前：讲清这一副的进贡，轮到你时由你挑贡牌或还牌。 */
function BeforeDeal({ view, onSave }: { view: MatchView; onSave: (save: MatchSave) => void }) {
  const { save } = view;
  const prepared = view.prepared!;
  const { level, plan, pending, returns } = prepared;
  const [picked, setPicked] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'hint' | 'error'; text: string } | null>(null);
  const [sortMode, setSortMode] = useState<HandSortMode>(() => loadUiPrefs().handSortMode);
  const handleSortChange = (mode: HandSortMode) => {
    setSortMode(mode);
    setHandSortMode(mode);
  };
  const last = save.log[save.log.length - 1];
  const hand = useMemo(() => (pending?.kind === 'return' ? sortByPower(pending.hand, level) : []), [pending, level]);
  const returnDisabledIds = useMemo(() => {
    if (pending?.kind !== 'return') return [];
    const allowed = new Set(returnCandidates(pending.hand, level).map((card) => card.id ?? ''));
    return hand.map((card) => card.id ?? '').filter((id) => Boolean(id) && !allowed.has(id));
  }, [pending, hand, level]);
  const dealtHand = useMemo(() => (pending?.kind === 'tribute' ? sortByPower(prepared.dealt.self, level) : []), [pending, prepared.dealt, level]);
  const openingHand = useMemo(() => (prepared.start ? sortByPower(prepared.start.hands.self, level) : []), [prepared.start, level]);

  const confirmTribute = () => {
    if (!picked) return;
    onSave(chooseTribute(save, picked));
  };
  const confirmReturn = () => {
    if (!picked) return;
    const outcome = chooseReturn(save, picked);
    if ('error' in outcome) setMessage({ tone: 'error', text: outcome.error });
    else onSave(outcome.save);
  };
  const hintTribute = () => {
    if (pending?.kind !== 'tribute') return;
    const card = chooseTributeCard(prepared.dealt.self, pending.candidates, level);
    setPicked(card.id ?? null);
    setMessage({ tone: 'hint', text: `建议交 ${cardText(card)}（已帮你选好）：一样大的牌里，挑不在你组好的同花顺、炸弹里的那张。` });
  };
  const hintReturn = () => {
    if (pending?.kind !== 'return') return;
    const choice = chooseReturnCard(pending.hand, level);
    setPicked(choice.card.id ?? null);
    setMessage({ tone: 'hint', text: `建议（已帮你选好）：${choice.reason}` });
  };

  return (
    <div className="space-y-3">
      {last && (
        <div className="rounded-xl bg-[#1a3d26] p-3 text-sm text-gray-200">
          <p className="text-xs font-bold text-gray-300">上一副（第 {last.dealNumber} 副）</p>
          <p>{last.result}</p>
          <p className="text-yellow-100">{last.settlement}</p>
        </div>
      )}

      <div className="space-y-2 rounded-xl border border-yellow-500/30 bg-yellow-900/10 p-3">
        <h3 className="text-sm font-bold text-yellow-200">开打前：进贡</h3>
        {!plan && !pending && <p className="text-sm text-gray-200">第一副不进贡。{POSITION_NAMES[prepared.start!.leader]}先出。</p>}
        {plan && <p className="text-sm text-gray-200">{plan.text}</p>}

        {pending?.kind === 'tribute' && (
          <>
            <p className="text-sm text-gray-200">
              {pending.double ? '上一副你们队是双下（三游、末游），两人都要进贡；你' : '你上一副是末游，'}
              要把手里最大的牌（红桃 {level} 除外）交给{POSITION_NAMES[pending.to]}。你有 {pending.candidates.length} 张一样大的，挑一张交出：
            </p>
            <div className="flex flex-wrap gap-2">
              {pending.candidates.map((card) => (
                <CardView key={card.id} card={card} level={level as GameLevel} size="md" selected={picked === card.id}
                  onClick={() => { setPicked(card.id ?? null); setMessage(null); }} />
              ))}
            </div>
            <p className="text-xs text-gray-300">你这一副发到的牌（{dealtHand.length} 张），看看哪张在同花顺里：</p>
            <GroupedHandView
              cards={dealtHand}
              level={level as GameLevel}
              sortMode={sortMode}
              onSortChange={handleSortChange}
              selectedIds={picked ? [picked] : []}
            />
          </>
        )}

        {pending?.kind === 'return' && (
          <>
            <div className="flex items-center gap-2 text-sm text-gray-200">
              <span>{POSITION_NAMES[pending.to]}进贡给你：</span>
              <CardView card={pending.received} level={level as GameLevel} size="sm" />
            </div>
            <p className="text-sm text-gray-200">
              现在你要还一张牌给{POSITION_NAMES[pending.to]}：挑一张牌面 2–10 的牌（2–10 里的级牌、红桃级牌也能还）；手里一张都没有才还最小的一张。不能还的牌已变灰。
            </p>
            <GroupedHandView
              cards={hand}
              level={level as GameLevel}
              sortMode={sortMode}
              onSortChange={handleSortChange}
              selectedIds={picked ? [picked] : []}
              disabledIds={returnDisabledIds}
              onToggleCard={(id) => { setPicked((prev) => (prev === id ? null : id)); setMessage(null); }}
            />
          </>
        )}

        {message && (
          <p role="status" className={`rounded-lg p-2.5 text-sm ${message.tone === 'error' ? 'border border-red-500/30 bg-red-900/20 text-red-100' : 'border border-yellow-500/30 bg-yellow-900/20 text-yellow-100'}`}>
            {message.text}
          </p>
        )}

        {pending && (
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={pending.kind === 'tribute' ? hintTribute : hintReturn}
              className="flex min-h-11 items-center justify-center gap-1 rounded-xl bg-white/10 text-sm text-white">
              <Lightbulb className="h-4 w-4 text-yellow-400" />提示
            </button>
            <button type="button" disabled={!picked} onClick={pending.kind === 'tribute' ? confirmTribute : confirmReturn}
              className="min-h-11 rounded-xl bg-yellow-500 text-sm font-bold text-black disabled:opacity-30">
              {pending.kind === 'tribute' ? '交这张' : '还这张'}
            </button>
          </div>
        )}

        {plan && plan.tributes.length > 0 && pending?.kind !== 'tribute' && (
          <ul className="space-y-1">
            {plan.tributes.map((item) => <TransferRow key={`t-${item.from}`} item={item} kind="进贡" level={level} />)}
            {returns.map((item) => <TransferRow key={`r-${item.from}`} item={item} kind="还贡" level={level} />)}
          </ul>
        )}
      </div>

      {openingHand.length > 0 && (
        <div className="space-y-2 rounded-xl bg-[#1a3d26] p-3">
          <h3 className="text-sm font-bold text-gray-200">你开打时的手牌（{plan && plan.tributes.length > 0 ? '进贡、还贡之后，' : ''}{openingHand.length} 张）</h3>
          <GroupedHandView cards={openingHand} level={level as GameLevel} sortMode={sortMode} onSortChange={handleSortChange} />
        </div>
      )}

      {!pending && (
        <button type="button" onClick={() => onSave(startPlay(save))} className="min-h-11 w-full rounded-xl bg-yellow-500 font-bold text-black">
          开打（{POSITION_NAMES[prepared.start!.leader]}先出）
        </button>
      )}
    </div>
  );
}

function MatchOver({ save, onRestart, onBack }: { save: MatchSave; onRestart: () => void; onBack: () => void }) {
  const winner = save.match.winner!;
  return (
    <div className="space-y-3 pb-2 text-white">
      <div className={`rounded-xl border p-4 ${winner === 'us' ? 'border-green-500/30 bg-green-900/30' : 'border-yellow-500/30 bg-yellow-900/20'}`}>
        <p className={`flex items-center gap-2 text-lg font-bold ${winner === 'us' ? 'text-green-300' : 'text-yellow-200'}`}>
          <Trophy className="h-5 w-5" />{TEAM_NAMES[winner]}过 A，这一局{winner === 'us' ? '你们赢了' : '对手赢了'}！
        </p>
        <p className="mt-1 text-sm text-gray-200">一共打了 {save.log.length} 副。最后级数：你们队 {save.match.levels.us} · 对手 {save.match.levels.them}。</p>
      </div>
      <div className="space-y-2 rounded-xl bg-[#1a3d26] p-3">
        <h3 className="text-sm font-bold text-gray-200">每一副的级数变化</h3>
        <ol className="space-y-1.5 text-sm text-gray-200">
          {save.log.map((entry) => (
            <li key={entry.dealNumber} className="rounded-lg bg-white/5 px-2 py-1.5">
              <b className="text-white">第 {entry.dealNumber} 副 · 打 {entry.level}</b>
              <span className="block text-xs text-gray-300">{entry.result}</span>
              <span className="block text-xs text-yellow-100">{entry.settlement}</span>
            </li>
          ))}
        </ol>
      </div>
      <button type="button" onClick={onRestart} className="min-h-11 w-full rounded-xl bg-yellow-500 font-bold text-black">再开一局</button>
      <button type="button" onClick={onBack} className="min-h-11 w-full rounded-xl bg-white/10 text-sm text-white">回训练页</button>
    </div>
  );
}

/** 整局教练牌：从 2 打到有一队过 A，每副先进贡、还贡再开打，每一步自动存档。上一局已结束时直接开新局。 */
export function CoachMatch({ onBack }: { onBack: () => void }) {
  const [view, setView] = useState<MatchView>(() => {
    const restored = restoreMatch(loadTraining().match, randomSeed());
    return restored.save.match.winner ? resolveMatch(newMatchSave(randomSeed())) : restored;
  });
  const [confirmRestart, setConfirmRestart] = useState(false);
  const { save, game, prepared } = view;

  useEffect(() => persist(save), [save]);

  const update = useCallback((next: MatchSave) => {
    setView(resolveMatch(next));
    window.scrollTo({ top: 0 });
  }, []);

  const restartMatch = useCallback(() => {
    setConfirmRestart(false);
    saveHandGroups('match', save.seed, null);
    update(newMatchSave(randomSeed()));
  }, [save.seed, update]);

  const onState = useCallback((state: GameState) => {
    setView((previous) => ({ ...previous, save: { ...previous.save, state }, game: previous.game && { ...previous.game, state } }));
  }, []);

  const settlement = useMemo(() => previewSettlement(save), [save]);

  if (save.match.winner) {
    return <MatchOver save={save} onBack={onBack} onRestart={() => update(newMatchSave(randomSeed()))} />;
  }

  const restartDialog = (
    <ConfirmDialog
      open={confirmRestart}
      title="重开一整局？"
      confirmLabel="重开一局"
      danger
      onConfirm={restartMatch}
      onCancel={() => setConfirmRestart(false)}
    >
      <p>当前第 {save.match.dealNumber} 副的进度会被清掉，从头从 2 打起。中途重开不会记入战绩。</p>
    </ConfirmDialog>
  );

  if (game) {
    return (
      <>
        <CoachTableView key={`${save.match.dealNumber}-${save.seed}`} game={game} onState={onState} onPause={onBack} groupSaveKey="match"
          title="整局 · 基础水平电脑" subtitle={<MatchHeader save={save} />}
          headerExtra={prepared?.plan ? (
            <TributeRecallBanner plan={prepared.plan} returns={prepared.returns} level={prepared.level} />
          ) : null}
          settingsExtra={(
            <div className="border-t border-white/10 pt-2">
              <button
                type="button"
                onClick={() => setConfirmRestart(true)}
                className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-red-400/30 bg-red-900/25 px-3 text-sm font-medium text-red-100"
              >
                <RotateCcw className="h-4 w-4" />重开一局（不记战绩）
              </button>
            </div>
          )}
          resultExtra={settlement && (
            <p className={`mt-2 rounded-lg p-2 text-sm font-bold ${settlement.passedA ? 'bg-green-900/40 text-green-200' : 'bg-black/20 text-yellow-100'}`}>
              {settlement.text}
            </p>
          )}
          finishLabel={settlement?.passedA ? '看整局结果' : `下一副（第 ${save.match.dealNumber + 1} 副）`}
          onFinish={(won) => {
            recordTableResult(won);
            update(nextDeal(save, randomSeed()));
          }} />
        {restartDialog}
      </>
    );
  }

  return (
    <div className="space-y-3 pb-2 text-white">
      <div className="flex items-center gap-2">
        <button type="button" onClick={onBack} aria-label="暂停，回到上一页" className="min-h-11 min-w-11 rounded-lg bg-white/10 p-2">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold text-white">整局 · 基础水平电脑</h2>
          <div className="text-xs text-yellow-200"><MatchHeader save={save} /></div>
        </div>
        <button
          type="button"
          onClick={() => setConfirmRestart(true)}
          aria-label="重开一局"
          className="min-h-11 shrink-0 rounded-lg bg-white/10 px-2.5 text-xs text-gray-200"
        >
          重开
        </button>
      </div>
      <BeforeDeal key={`${save.match.dealNumber}-${save.seed}-${JSON.stringify(save.choices)}`} view={view} onSave={update} />
      {restartDialog}
    </div>
  );
}
