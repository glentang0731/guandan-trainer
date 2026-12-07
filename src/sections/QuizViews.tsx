import { useMemo, useState } from 'react';
import type { MouseEvent } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { CardView } from '@/components/CardView';
import { checkFind, describePattern, TIER_NAMES } from '@/domain/quiz';
import type { ChoiceQuiz, FindCheck, FindQuiz, QuizTier } from '@/domain/quiz';
import { orderForPattern, sortByPower } from '@/lib/cardSort';
import type { HandPattern } from '@/domain/guandanRules';
import type { Card, GameLevel } from '@/types/guandan';

export interface QuizAnswer {
  correct: boolean;
  ms: number;
}

interface QuizViewProps<T> {
  quiz: T;
  review?: boolean;
  onDone: (answer: QuizAnswer) => void;
}

function LevelChip({ level, tier, review }: { level: string; tier: QuizTier; review?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="rounded-full bg-yellow-500/20 px-2 py-1 font-semibold text-yellow-200">本题打 {level} · 红桃 {level} 是配</span>
      <span className="rounded-full bg-white/10 px-2 py-1 text-gray-200">难度：{TIER_NAMES[tier]}</span>
      {review && <span className="rounded-full bg-sky-500/20 px-2 py-1 text-sky-200">复习：上次答错的题</span>}
    </div>
  );
}

function CardRow({ cards, level, label, pattern }: { cards: Card[]; level: string; label?: string; pattern?: HandPattern }) {
  const sorted = useMemo(() => (pattern ? orderForPattern(cards, pattern, level) : sortByPower(cards, level)), [cards, level, pattern]);
  return (
    <div className="space-y-1">
      {label && <p className="text-xs font-semibold text-gray-300">{label}</p>}
      <div className="flex flex-wrap gap-1.5 rounded-xl bg-[#1a472a] p-2">
        {sorted.map((card, index) => <CardView key={`${card.id}-${index}`} card={card} level={level as GameLevel} size="sm" />)}
      </div>
    </div>
  );
}

function Feedback({ correct, text, onNext, nextLabel = '下一题' }: { correct: boolean; text: string; onNext: () => void; nextLabel?: string }) {
  return (
    <div className="space-y-3">
      <div role="status" className={`rounded-xl border p-3 ${correct ? 'border-green-500/30 bg-green-900/30' : 'border-red-500/30 bg-red-900/30'}`}>
        <p className={`mb-1 flex items-center gap-2 font-bold ${correct ? 'text-green-300' : 'text-red-300'}`}>
          {correct ? <CheckCircle2 className="h-5 w-5" /> : <XCircle className="h-5 w-5" />}
          {correct ? '答对了' : '答错了'}
        </p>
        <p className="text-sm leading-relaxed text-gray-200">{text}</p>
      </div>
      <button type="button" onClick={onNext} className="min-h-11 w-full rounded-xl bg-yellow-500 font-bold text-black">{nextLabel}</button>
    </div>
  );
}

/** 选择题界面需要的字段；记牌题等不在 quiz.ts 生成器里的题也用它。 */
export type ChoiceQuestion = Pick<ChoiceQuiz, 'level' | 'tier' | 'prompt' | 'groups' | 'options' | 'correctIndex' | 'explanation'>;

export function ChoiceQuizView({ quiz, review, onDone, nextLabel }: QuizViewProps<ChoiceQuestion> & { nextLabel?: string }) {
  const [startedAt] = useState(() => performance.now());
  const [answer, setAnswer] = useState<{ index: number; ms: number } | null>(null);
  const correct = answer?.index === quiz.correctIndex;
  const choose = (index: number, event: MouseEvent) => {
    if (answer) return;
    setAnswer({ index, ms: event.timeStamp - startedAt });
  };
  return (
    <div className="space-y-3">
      <LevelChip level={quiz.level} tier={quiz.tier} review={review} />
      <p className="text-base font-semibold leading-relaxed text-white">{quiz.prompt}</p>
      {quiz.groups.map((group, index) => <CardRow key={index} cards={group.cards} level={quiz.level} label={group.label} pattern={group.pattern} />)}
      <div className="grid grid-cols-2 gap-2">
        {quiz.options.map((option, index) => {
          const isCorrect = index === quiz.correctIndex;
          const picked = answer?.index === index;
          const style = !answer
            ? 'border-[#2a6b40]/60 bg-[#1a3d26] text-white active:bg-[#24533a]'
            : isCorrect
              ? 'border-green-500 bg-green-700/30 text-green-200'
              : picked
                ? 'border-red-500 bg-red-700/30 text-red-200'
                : 'border-transparent bg-white/5 text-gray-400';
          return (
            <button key={option} type="button" disabled={!!answer} onClick={(event) => choose(index, event)}
              className={`flex min-h-12 items-center justify-center gap-1 rounded-xl border px-2 text-sm font-semibold ${style}`}>
              {answer && isCorrect && <CheckCircle2 aria-label="正确答案" className="h-4 w-4 shrink-0" />}
              {answer && picked && !isCorrect && <XCircle aria-label="你的选择" className="h-4 w-4 shrink-0" />}
              {option}
            </button>
          );
        })}
      </div>
      {answer && <Feedback correct={correct} text={quiz.explanation} nextLabel={nextLabel} onNext={() => onDone({ correct, ms: answer.ms })} />}
    </div>
  );
}

export function FindQuizView({ quiz, review, onDone }: QuizViewProps<FindQuiz>) {
  const [startedAt] = useState(() => performance.now());
  const [selected, setSelected] = useState<string[]>([]);
  const [result, setResult] = useState<(FindCheck & { ms: number }) | null>(null);
  const hand = useMemo(() => sortByPower(quiz.hand, quiz.level), [quiz.hand, quiz.level]);
  const example = quiz.answers.find((play) => !['bomb', 'straightFlush', 'fourJokers'].includes(play.pattern.type)) ?? quiz.answers[0];

  const toggle = (id: string) => {
    if (result) return;
    setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  };
  const submit = (ids: string[], event: MouseEvent) => setResult({ ...checkFind(quiz, ids), ms: event.timeStamp - startedAt });

  return (
    <div className="space-y-3">
      <LevelChip level={quiz.level} tier={quiz.tier} review={review} />
      <p className="text-sm leading-relaxed text-white">{quiz.prompt}</p>
      <CardRow cards={quiz.table.cards} level={quiz.level} label={`桌上：${describePattern(quiz.table.pattern)}`} pattern={quiz.table.pattern} />
      <div className="space-y-1">
        <p className="text-xs font-semibold text-gray-300">我的手牌（点选要出的牌）</p>
        <div className="flex flex-wrap gap-1.5 rounded-xl bg-[#1a472a] p-2">
          {hand.map((card) => (
            <CardView key={card.id} card={card} level={quiz.level as GameLevel} size="sm"
              selected={selected.includes(card.id!)} disabled={!!result} onClick={() => toggle(card.id!)} />
          ))}
        </div>
      </div>
      {!result ? (
        <div className="flex gap-2">
          <button type="button" onClick={(event) => submit([], event)} className="min-h-11 flex-1 rounded-xl bg-white/10 font-semibold text-white">要不起</button>
          <button type="button" disabled={selected.length === 0} onClick={(event) => submit(selected, event)}
            className="min-h-11 flex-1 rounded-xl bg-yellow-500 font-bold text-black disabled:opacity-40">
            出这 {selected.length} 张
          </button>
        </div>
      ) : (
        <>
          {!result.correct && example && <CardRow cards={example.cards} level={quiz.level} label={`可以这样压：${describePattern(example.pattern)}`} pattern={example.pattern} />}
          <Feedback correct={result.correct} text={result.message} onNext={() => onDone({ correct: result.correct, ms: result.ms })} />
        </>
      )}
    </div>
  );
}
