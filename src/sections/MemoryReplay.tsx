import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Pause, Play, SkipForward } from 'lucide-react';
import { Chip, Felt, SubHeader } from '@/components/app';
import { CardView } from '@/components/CardView';
import { generateReplay, REPLAY_PLAYS } from '@/domain/memoryReplay';
import type { MemoryReplay } from '@/domain/memoryReplay';
import { TIER_NAMES } from '@/domain/quiz';
import type { QuizTier } from '@/domain/quiz';
import { orderForPattern, sortByPower } from '@/lib/cardSort';
import { recordPracticeResult, tierFor } from '@/lib/dailyTraining';
import { loadTraining } from '@/lib/storage';
import { loadUiPrefs, REPLAY_SPEEDS, setReplaySpeed } from '@/lib/uiPrefs';
import type { ReplaySpeed } from '@/lib/uiPrefs';
import { POSITION_NAMES } from '@/types/simulation';
import type { GameLevel } from '@/types/guandan';
import { cn } from '@/lib/utils';
import { ChoiceQuizView } from './QuizViews';
import type { QuizAnswer } from './QuizViews';

/** 每一步停留多久（毫秒，1× 基准）：难度越高越快；“不要”一闪而过。 */
const PLAY_MS: Record<QuizTier, number> = { 1: 2200, 2: 1800, 3: 1500 };
const PASS_MS = 700;

function SpeedPicker({ speed, onChange }: { speed: ReplaySpeed; onChange: (speed: ReplaySpeed) => void }) {
  return (
    <div role="group" aria-label="回放倍速" className="inline-flex items-center gap-1 rounded-xl border border-border bg-card p-1 shadow-soft">
      {REPLAY_SPEEDS.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={speed === option}
          onClick={() => onChange(option)}
          className={cn(
            'min-h-11 min-w-11 rounded-lg px-2 text-xs font-bold transition-colors',
            speed === option ? 'bg-primary text-primary-foreground' : 'text-muted-foreground active:bg-secondary',
          )}
        >
          {option}×
        </button>
      ))}
    </div>
  );
}

/** 答题后可展开核对整段回放的出牌记录，定位漏看了哪一手。 */
function ReplayHistoryReview({ replay, defaultOpen }: { replay: MemoryReplay; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const level = replay.level as GameLevel;
  const playSteps = useMemo(() => replay.steps.filter((step) => step.cards && step.cards.length > 0), [replay.steps]);

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 w-full items-center justify-between px-4 py-2.5 text-sm font-semibold text-foreground"
      >
        <span>回看出牌记录（共 {playSteps.length} 手）</span>
        {open ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
      </button>
      {open && (
        <div className="max-h-72 space-y-2 overflow-y-auto border-t border-border/70 bg-[#0f2818] p-3 text-white">
          {playSteps.map((step, idx) => {
            const ordered = step.pattern
              ? orderForPattern(step.cards!, step.pattern, replay.level)
              : sortByPower(step.cards!, replay.level);
            return (
              <div key={idx} className="space-y-1.5 rounded-xl bg-white/10 p-2.5">
                <p className="text-xs font-semibold text-white/90">
                  第 {idx + 1} 手 · {POSITION_NAMES[step.player]}出{step.label ?? ''}
                </p>
                <div className="flex flex-wrap gap-1">
                  {ordered.map((card) => (
                    <CardView key={card.id} card={card} level={level} size="xs" />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** 看一段电脑代打的回放，回放结束后答一道记牌题。 */
export function ReplayQuiz({ replay, onDone, nextLabel }: { replay: MemoryReplay; onDone: (answer: QuizAnswer) => void; nextLabel?: string }) {
  const [index, setIndex] = useState(-1);
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState<ReplaySpeed>(() => loadUiPrefs().replaySpeed);
  const level = replay.level as GameLevel;
  const finished = index >= replay.steps.length;

  const changeSpeed = (nextSpeed: ReplaySpeed) => {
    setSpeed(nextSpeed);
    setReplaySpeed(nextSpeed);
  };

  useEffect(() => {
    if (index < 0 || finished || paused) return;
    const step = replay.steps[index];
    const baseMs = step.cards ? PLAY_MS[replay.tier] : PASS_MS;
    const timer = setTimeout(() => setIndex((current) => current + 1), Math.round(baseMs / speed));
    return () => clearTimeout(timer);
  }, [index, finished, paused, replay, speed]);

  const hand = useMemo(() => {
    const played = new Set(replay.steps.slice(0, Math.max(0, index + 1))
      .filter((step) => step.player === 'self')
      .flatMap((step) => (step.cards ?? []).map((card) => card.id)));
    return sortByPower(replay.openingHand.filter((card) => !played.has(card.id)), replay.level);
  }, [replay, index]);

  if (finished) {
    return (
      <ChoiceQuizView
        nextLabel={nextLabel}
        onDone={onDone}
        renderAfterFeedback={(correct) => <ReplayHistoryReview replay={replay} defaultOpen={!correct} />}
        quiz={{
          level: replay.level as GameLevel,
          tier: replay.tier,
          groups: replay.hand.length > 0 ? [{ label: '你现在的手牌', cards: replay.hand }] : [],
          prompt: replay.hand.length > 0 ? replay.question.prompt : `（你的牌已经出完了。）${replay.question.prompt}`,
          options: replay.question.options,
          correctIndex: replay.question.correctIndex,
          explanation: replay.question.explanation,
        }}
      />
    );
  }

  const plays = replay.steps.slice(0, index + 1).filter((step) => step.cards).length;
  const step = index >= 0 ? replay.steps[index] : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone="primary">这一副打 {replay.level} · 红桃 {replay.level} 是配</Chip>
        <Chip>难度：{TIER_NAMES[replay.tier]}</Chip>
      </div>
      {index < 0 ? (
        <div className="space-y-3 rounded-2xl border border-border bg-card p-4 shadow-soft">
          <p className="text-sm leading-relaxed text-foreground">
            接下来电脑替四家（包括你）打 {REPLAY_PLAYS[replay.tier]} 手牌，一手一手地放。注意看谁出了什么，尤其是大王、小王、级牌{replay.tier > 1 ? '和炸弹；每家开局 27 张，也留意各家出了几张' : ''}。
          </p>
          <p className="text-sm text-muted-foreground">放完后答题，答题前不能倒回看；中途可调倍速、暂停或单步看下一手，答完后可回看出牌记录。</p>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-muted-foreground">回放速度</span>
            <SpeedPicker speed={speed} onChange={changeSpeed} />
          </div>
          <button type="button" onClick={() => setIndex(0)} className="min-h-11 w-full rounded-xl bg-primary font-bold text-primary-foreground">开始回放</button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
            <span>第 {plays}/{REPLAY_PLAYS[replay.tier]} 手</span>
            <SpeedPicker speed={speed} onChange={changeSpeed} />
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setPaused((value) => !value)}
              className="flex min-h-11 items-center gap-1 rounded-xl border border-border bg-card px-3 text-sm font-semibold text-foreground shadow-soft"
            >
              {paused ? <><Play className="h-4 w-4" />继续</> : <><Pause className="h-4 w-4" />暂停</>}
            </button>
            {paused && (
              <button
                type="button"
                onClick={() => setIndex((current) => Math.min(current + 1, replay.steps.length))}
                className="flex min-h-11 items-center gap-1 rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground"
              >
                <SkipForward className="h-4 w-4" />下一手
              </button>
            )}
          </div>
          <Felt className="flex min-h-36 flex-col items-center justify-center gap-2 py-2">
            <div role="status" aria-live="polite" className="flex flex-col items-center justify-center gap-2">
              <p className="text-base font-bold text-white">
                {step && POSITION_NAMES[step.player]}{step?.cards ? `出${step.label ?? ''}` : '：不要'}
              </p>
              {step?.cards && (
                <div className="flex flex-wrap justify-center gap-1.5">
                  {(step.pattern ? orderForPattern(step.cards, step.pattern, replay.level) : sortByPower(step.cards, replay.level)).map((card) => <CardView key={card.id} card={card} level={level} size="sm" />)}
                </div>
              )}
            </div>
          </Felt>
        </>
      )}
      <Felt label={`你的手牌（${hand.length} 张）`}>
        <div className="flex flex-wrap gap-1">
          {hand.map((card) => <CardView key={card.id} card={card} level={level} size="xs" />)}
        </div>
      </Felt>
    </div>
  );
}

function nextReplay(): MemoryReplay {
  return generateReplay(Math.floor(Math.random() * 2 ** 32), tierFor(loadTraining().abilities.memory));
}

/** 训练页“记牌”里的看回放答题：一题接一题，难度跟着记牌正确率走。 */
export function MemoryReplayPractice({ onBack, backLabel = '返回训练' }: { onBack: () => void; backLabel?: string }) {
  const [replay, setReplay] = useState(nextReplay);
  const [score, setScore] = useState({ answered: 0, correct: 0 });
  return (
    <div className="space-y-4">
      <SubHeader
        title="记牌 · 看回放答题"
        meta={score.answered > 0 ? `这次答了 ${score.answered} 题，对 ${score.correct} 题` : '每题是随机的一副牌，想停就点左上角返回'}
        onClose={onBack}
        closeLabel={backLabel}
      />
      <ReplayQuiz key={`${replay.seed}-${replay.tier}`} replay={replay} onDone={(answer) => {
        recordPracticeResult('memory', answer.correct, answer.ms);
        setScore((current) => ({ answered: current.answered + 1, correct: current.correct + (answer.correct ? 1 : 0) }));
        setReplay(nextReplay());
        window.scrollTo({ top: 0 });
      }} />
    </div>
  );
}
