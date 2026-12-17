import { useMemo, useState } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { CheckCircle2, RotateCcw, XCircle } from 'lucide-react';
import { AppButton, Chip, Felt } from '@/components/app';
import { CardView } from '@/components/CardView';
import { classifyHand, getPreferredPattern } from '@/domain/guandanRules';
import type { HandPattern } from '@/domain/guandanRules';
import { checkFind, describePattern, TIER_NAMES } from '@/domain/quiz';
import type { ChoiceQuiz, FindCheck, FindQuiz, QuizTier } from '@/domain/quiz';
import { orderForPattern, sortByPower } from '@/lib/cardSort';
import type { Card, GameLevel } from '@/types/guandan';
import { cn } from '@/lib/utils';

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
    <div className="flex flex-wrap items-center gap-2">
      <Chip tone="primary">本题打 {level} · 红桃 {level} 是配</Chip>
      <Chip>难度：{TIER_NAMES[tier]}</Chip>
      {review && <Chip tone="info">复习：上次答错的题</Chip>}
    </div>
  );
}

function CardRow({ cards, level, label, pattern }: { cards: Card[]; level: string; label?: string; pattern?: HandPattern }) {
  const sorted = useMemo(() => (pattern ? orderForPattern(cards, pattern, level) : sortByPower(cards, level)), [cards, level, pattern]);
  return (
    <Felt label={label}>
      <div className="flex flex-wrap gap-1.5">
        {sorted.map((card, index) => <CardView key={`${card.id}-${index}`} card={card} level={level as GameLevel} size="sm" />)}
      </div>
    </Felt>
  );
}

function Feedback({
  correct,
  text,
  takeaway,
  extra,
  onNext,
  nextLabel = '下一题',
}: {
  correct: boolean;
  text: string;
  takeaway?: string;
  extra?: ReactNode;
  onNext: () => void;
  nextLabel?: string;
}) {
  return (
    <div className="space-y-3">
      <div
        role="status"
        className={cn(
          'animate-in fade-in zoom-in-95 rounded-2xl border p-4 duration-200 motion-reduce:animate-none',
          correct ? 'border-ok/30 bg-ok/10' : 'border-destructive/25 bg-destructive/10',
        )}
      >
        <p className={cn('mb-1 flex items-center gap-2 font-bold', correct ? 'text-ok-foreground' : 'text-destructive')}>
          {correct ? <CheckCircle2 className="h-5 w-5" /> : <XCircle className="h-5 w-5" />}
          {correct ? '答对了' : '答错了'}
        </p>
        <p className="whitespace-pre-line text-sm leading-relaxed text-foreground">{text}</p>
        {takeaway && <p className="mt-2 text-sm font-bold leading-relaxed text-foreground">要点：{takeaway}</p>}
      </div>
      {extra}
      <AppButton block onClick={onNext}>{nextLabel}</AppButton>
    </div>
  );
}

/** 选择题界面需要的字段；记牌题等不在 quiz.ts 生成器里的题也用它。 */
export type ChoiceQuestion = Pick<ChoiceQuiz, 'level' | 'tier' | 'prompt' | 'groups' | 'options' | 'correctIndex' | 'explanation' | 'takeaway'>;

export function ChoiceQuizView({
  quiz,
  review,
  onDone,
  nextLabel,
  renderAfterFeedback,
}: QuizViewProps<ChoiceQuestion> & {
  nextLabel?: string;
  renderAfterFeedback?: (correct: boolean) => ReactNode;
}) {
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
      <p className="text-lg font-bold leading-snug text-foreground">{quiz.prompt}</p>
      {quiz.groups.map((group, index) => <CardRow key={index} cards={group.cards} level={quiz.level} label={group.label} pattern={group.pattern} />)}
      <div className="grid grid-cols-2 gap-2.5">
        {quiz.options.map((option, index) => {
          const isCorrect = index === quiz.correctIndex;
          const picked = answer?.index === index;
          const style = !answer
            ? 'border-border bg-card text-foreground shadow-soft active:bg-secondary'
            : isCorrect
              ? 'border-ok bg-ok/10 text-ok-foreground'
              : picked
                ? 'border-destructive bg-destructive/10 text-destructive'
                : 'border-transparent bg-secondary/60 text-muted-foreground opacity-60';
          return (
            <button
              key={option}
              type="button"
              disabled={!!answer}
              onClick={(event) => choose(index, event)}
              className={cn('flex min-h-14 items-center justify-center gap-1 rounded-xl border px-2 text-[15px] font-semibold', style)}
            >
              {answer && isCorrect && <CheckCircle2 aria-label="正确答案" className="h-4 w-4 shrink-0" />}
              {answer && picked && !isCorrect && <XCircle aria-label="你的选择" className="h-4 w-4 shrink-0" />}
              {option}
            </button>
          );
        })}
      </div>
      {answer && (
        <Feedback
          correct={correct}
          text={quiz.explanation}
          takeaway={quiz.takeaway}
          extra={renderAfterFeedback?.(correct)}
          nextLabel={nextLabel}
          onNext={() => onDone({ correct, ms: answer.ms })}
        />
      )}
    </div>
  );
}

export function FindQuizView({ quiz, review, onDone }: QuizViewProps<FindQuiz>) {
  const [startedAt] = useState(() => performance.now());
  const [selected, setSelected] = useState<string[]>([]);
  const [result, setResult] = useState<(FindCheck & { ms: number }) | null>(null);
  const hand = useMemo(() => sortByPower(quiz.hand, quiz.level), [quiz.hand, quiz.level]);
  const example = quiz.answers.find((play) => !['bomb', 'straightFlush', 'fourJokers'].includes(play.pattern.type)) ?? quiz.answers[0];

  const selectedCards = useMemo(() => {
    const idSet = new Set(selected);
    return hand.filter((card) => card.id && idSet.has(card.id));
  }, [hand, selected]);

  // 仅通过规则引擎识别当前选牌的牌型，不提前剧透能否压过桌上
  const selectedPattern = useMemo(() => {
    if (selectedCards.length === 0) return null;
    const classified = classifyHand(selectedCards, quiz.level);
    return getPreferredPattern(classified.patterns, quiz.level);
  }, [selectedCards, quiz.level]);

  const toggle = (id: string) => {
    if (result) return;
    setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  };
  const submit = (ids: string[], event: MouseEvent) => setResult({ ...checkFind(quiz, ids), ms: event.timeStamp - startedAt });

  return (
    <div className="space-y-3">
      <LevelChip level={quiz.level} tier={quiz.tier} review={review} />
      <p className="text-lg font-bold leading-snug text-foreground">{quiz.prompt}</p>
      <CardRow cards={quiz.table.cards} level={quiz.level} label={`桌上：${describePattern(quiz.table.pattern)}`} pattern={quiz.table.pattern} />
      <Felt label="我的手牌（点选要出的牌）">
        <div className="flex flex-wrap gap-1.5">
          {hand.map((card) => (
            <CardView
              key={card.id}
              card={card}
              level={quiz.level as GameLevel}
              size="sm"
              selected={selected.includes(card.id!)}
              disabled={!!result}
              onClick={() => toggle(card.id!)}
            />
          ))}
        </div>
      </Felt>
      {!result ? (
        <>
          <div className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-1.5 text-xs">
            <span className={cn('min-w-0 flex-1 truncate', selected.length === 0 ? 'text-muted-foreground' : selectedPattern ? 'font-semibold text-foreground' : 'font-semibold text-destructive')}>
              {selected.length === 0
                ? '点选要出的牌，这里会显示当前牌型'
                : selectedPattern
                  ? `已选 ${selected.length} 张 · ${describePattern(selectedPattern)}`
                  : `已选 ${selected.length} 张 · 不成合法牌型`}
            </span>
            {selected.length > 0 && (
              <button
                type="button"
                onClick={() => setSelected([])}
                className="flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-muted-foreground active:bg-secondary"
              >
                <RotateCcw className="h-3.5 w-3.5" />清空
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <AppButton variant="secondary" className="flex-1" onClick={(event) => submit([], event)}>要不起</AppButton>
            <AppButton className="flex-1" disabled={selected.length === 0} onClick={(event) => submit(selected, event)}>
              出这 {selected.length} 张
            </AppButton>
          </div>
        </>
      ) : (
        <>
          {!result.correct && example && (
            <CardRow cards={example.cards} level={quiz.level} label={`可以这样压：${describePattern(example.pattern)}`} pattern={example.pattern} />
          )}
          <Feedback correct={result.correct} text={result.message} onNext={() => onDone({ correct: result.correct, ms: result.ms })} />
        </>
      )}
    </div>
  );
}
