import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Pause, Play } from 'lucide-react';
import { CardView } from '@/components/CardView';
import { generateReplay, REPLAY_PLAYS } from '@/domain/memoryReplay';
import type { MemoryReplay } from '@/domain/memoryReplay';
import { TIER_NAMES } from '@/domain/quiz';
import type { QuizTier } from '@/domain/quiz';
import { orderForPattern, sortByPower } from '@/lib/cardSort';
import { recordPracticeResult, tierFor } from '@/lib/dailyTraining';
import { loadTraining } from '@/lib/storage';
import { POSITION_NAMES } from '@/types/simulation';
import type { GameLevel } from '@/types/guandan';
import { ChoiceQuizView } from './QuizViews';
import type { QuizAnswer } from './QuizViews';

/** 每一步停留多久（毫秒）：难度越高越快；“不要”一闪而过。 */
const PLAY_MS: Record<QuizTier, number> = { 1: 2200, 2: 1800, 3: 1500 };
const PASS_MS = 700;

/** 看一段电脑代打的回放，回放结束后答一道记牌题。 */
export function ReplayQuiz({ replay, onDone, nextLabel }: { replay: MemoryReplay; onDone: (answer: QuizAnswer) => void; nextLabel?: string }) {
  const [index, setIndex] = useState(-1);
  const [paused, setPaused] = useState(false);
  const level = replay.level as GameLevel;
  const finished = index >= replay.steps.length;

  useEffect(() => {
    if (index < 0 || finished || paused) return;
    const step = replay.steps[index];
    const timer = setTimeout(() => setIndex((current) => current + 1), step.cards ? PLAY_MS[replay.tier] : PASS_MS);
    return () => clearTimeout(timer);
  }, [index, finished, paused, replay]);

  const hand = useMemo(() => {
    const played = new Set(replay.steps.slice(0, Math.max(0, index + 1))
      .filter((step) => step.player === 'self')
      .flatMap((step) => (step.cards ?? []).map((card) => card.id)));
    return sortByPower(replay.openingHand.filter((card) => !played.has(card.id)), replay.level);
  }, [replay, index]);

  if (finished) {
    return (
      <ChoiceQuizView nextLabel={nextLabel} onDone={onDone} quiz={{
        level: replay.level as GameLevel,
        tier: replay.tier,
        groups: replay.hand.length > 0 ? [{ label: '你现在的手牌', cards: replay.hand }] : [],
        prompt: replay.hand.length > 0 ? replay.question.prompt : `（你的牌已经出完了。）${replay.question.prompt}`,
        options: replay.question.options,
        correctIndex: replay.question.correctIndex,
        explanation: replay.question.explanation,
      }} />
    );
  }

  const plays = replay.steps.slice(0, index + 1).filter((step) => step.cards).length;
  const step = index >= 0 ? replay.steps[index] : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="rounded-full bg-yellow-500/20 px-2 py-1 font-semibold text-yellow-200">这一副打 {replay.level} · 红桃 {replay.level} 是配</span>
        <span className="rounded-full bg-white/10 px-2 py-1 text-gray-200">难度：{TIER_NAMES[replay.tier]}</span>
      </div>
      {index < 0 ? (
        <div className="space-y-3 rounded-2xl bg-[#1a3d26] p-4">
          <p className="text-sm leading-relaxed text-gray-100">
            接下来电脑替四家（包括你）打 {REPLAY_PLAYS[replay.tier]} 手牌，一手一手地放。注意看谁出了什么，尤其是大王、小王、级牌{replay.tier > 1 ? '和炸弹；每家开局 27 张，也留意各家出了几张' : ''}。
          </p>
          <p className="text-sm text-gray-300">放完以后问你一个问题，不能倒回去看；中途可以暂停。</p>
          <button type="button" onClick={() => setIndex(0)} className="min-h-11 w-full rounded-xl bg-yellow-500 font-bold text-black">开始回放</button>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between text-sm text-gray-300">
            <span>第 {plays}/{REPLAY_PLAYS[replay.tier]} 手</span>
            <button type="button" onClick={() => setPaused((value) => !value)} className="flex min-h-11 items-center gap-1 rounded-lg bg-white/10 px-3 text-gray-100">
              {paused ? <><Play className="h-4 w-4" />继续</> : <><Pause className="h-4 w-4" />暂停</>}
            </button>
          </div>
          <div role="status" aria-live="polite" className="flex min-h-36 flex-col items-center justify-center gap-2 rounded-2xl bg-[#1a472a] p-3">
            <p className="text-base font-bold text-white">
              {step && POSITION_NAMES[step.player]}{step?.cards ? `出${step.label ?? ''}` : '：不要'}
            </p>
            {step?.cards && (
              <div className="flex flex-wrap justify-center gap-1.5">
                {(step.pattern ? orderForPattern(step.cards, step.pattern, replay.level) : sortByPower(step.cards, replay.level)).map((card) => <CardView key={card.id} card={card} level={level} size="sm" />)}
              </div>
            )}
          </div>
        </>
      )}
      <div className="space-y-1">
        <p className="text-xs font-semibold text-gray-300">你的手牌（{hand.length} 张）</p>
        <div className="flex flex-wrap gap-1 rounded-xl bg-[#1a472a] p-2">
          {hand.map((card) => <CardView key={card.id} card={card} level={level} size="xs" />)}
        </div>
      </div>
    </div>
  );
}

function nextReplay(): MemoryReplay {
  return generateReplay(Math.floor(Math.random() * 2 ** 32), tierFor(loadTraining().abilities.memory));
}

/** 训练页“记牌”里的看回放答题：一题接一题，难度跟着记牌正确率走。 */
export function MemoryReplayPractice({ onBack }: { onBack: () => void }) {
  const [replay, setReplay] = useState(nextReplay);
  const [score, setScore] = useState({ answered: 0, correct: 0 });
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <button type="button" onClick={onBack} aria-label="返回训练中心" className="min-h-11 min-w-11 rounded-lg bg-white/10 p-2">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold text-white">记牌 · 看回放答题</h2>
          <p className="text-xs text-gray-300">{score.answered > 0 ? `这次答了 ${score.answered} 题，对 ${score.correct} 题` : '每题是随机的一副牌，想停就点左上角返回'}</p>
        </div>
      </div>
      <ReplayQuiz key={`${replay.seed}-${replay.tier}`} replay={replay} onDone={(answer) => {
        recordPracticeResult('memory', answer.correct, answer.ms);
        setScore((current) => ({ answered: current.answered + 1, correct: current.correct + (answer.correct ? 1 : 0) }));
        setReplay(nextReplay());
        window.scrollTo({ top: 0 });
      }} />
    </div>
  );
}
