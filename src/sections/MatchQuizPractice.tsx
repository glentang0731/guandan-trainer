import { useMemo, useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp } from 'lucide-react';
import { AppButton, Chip, SubHeader } from '@/components/app';
import { generateQuiz, QUIZ_KIND_NAMES } from '@/domain/quiz';
import type { Quiz, QuizKind } from '@/domain/quiz';
import { TEAMPLAY_CATEGORIES, TEAMPLAY_CATEGORY_NAMES, TEAMPLAY_INTRO } from '@/domain/teamplay';
import type { TeamplayCategory } from '@/domain/teamplay';
import { generateTeamplayQuiz } from '@/domain/teamplayQuiz';
import {
  isGraduated,
  KIND_PREREQUISITES,
  lessonUpdates,
  markLessonDone,
  pickTeamplaySeedForCategory,
  recordQuizPracticeResult,
  tierFor,
} from '@/lib/dailyTraining';
import { loadTraining } from '@/lib/storage';
import { cn } from '@/lib/utils';
import { getLesson } from '@/data/lessons';
import type { LessonId } from '@/data/lessons';
import { ChoiceQuizView, FindQuizView } from './QuizViews';
import { LessonView } from './LessonView';

export type MatchQuizKind = QuizKind;

type CategoryChoice = TeamplayCategory | 'all';

const TITLES: Partial<Record<QuizKind, string>> = {
  tribute: `整局流程题 · ${QUIZ_KIND_NAMES.tribute}`,
  upgrade: `整局流程题 · ${QUIZ_KIND_NAMES.upgrade}`,
  saying: '口诀题',
  teamplay: '配合判断',
};

function nextQuestion(kind: QuizKind, category: CategoryChoice = 'all') {
  const tier = tierFor(loadTraining().abilities[kind]);
  const rawSeed = Math.floor(Math.random() * 2 ** 32);
  const seed = kind === 'teamplay' && category !== 'all'
    ? pickTeamplaySeedForCategory(tier, category, rawSeed)
    : rawSeed;
  return { seed, tier };
}

interface PendingLesson {
  lessonId: LessonId;
  /** 补课：只上这一版之后新加的页。 */
  fromRevision?: number;
}

/** 没学过的短课按顺序整节上；学过但后来加了页的，只补新页。 */
function pendingLessons(kind: QuizKind): PendingLesson[] {
  const data = loadTraining();
  const required = KIND_PREREQUISITES[kind];
  return [
    ...required.filter((id) => !data.lessonsDone.includes(id)).map((lessonId) => ({ lessonId })),
    ...lessonUpdates(data, required),
  ];
}

function CategoryPicker({ value, onChange }: { value: CategoryChoice; onChange: (value: CategoryChoice) => void }) {
  const choices: CategoryChoice[] = ['all', ...TEAMPLAY_CATEGORIES];
  return (
    <div role="group" aria-label="题目类别" className="flex flex-wrap gap-2">
      {choices.map((choice) => (
        <button
          key={choice}
          type="button"
          aria-pressed={value === choice}
          onClick={() => onChange(choice)}
          className={cn(
            'min-h-11 rounded-full border px-3 text-sm font-semibold',
            value === choice ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card text-foreground',
          )}
        >
          {choice === 'all' ? '全部' : TEAMPLAY_CATEGORY_NAMES[choice]}
        </button>
      ))}
    </div>
  );
}

/** 单独练全部 9 类题型：没学过的短课按顺序先上，答错的未毕业题自动并入复习队列，难度跟着近期正确率走。 */
export function MatchQuizPractice({ kind, onBack, backLabel = '返回训练' }: { kind: QuizKind; onBack: () => void; backLabel?: string }) {
  const [lessons, setLessons] = useState<PendingLesson[]>(() => pendingLessons(kind));
  const [category, setCategory] = useState<CategoryChoice>('all');
  const [question, setQuestion] = useState(() => nextQuestion(kind, 'all'));
  const [score, setScore] = useState({ answered: 0, correct: 0 });
  const [lessonsOpen, setLessonsOpen] = useState(false);

  const lessonId = lessons[0]?.lessonId;
  const graduated = isGraduated(kind, loadTraining().abilities[kind]);
  const prerequisites = KIND_PREREQUISITES[kind];

  const quiz: Quiz | null = useMemo(() => {
    if (lessonId) return null;
    if (kind === 'teamplay') return generateTeamplayQuiz(question.seed, question.tier, category === 'all' ? undefined : category);
    return generateQuiz(kind, question.seed, question.tier);
  }, [kind, question, category, lessonId]);

  const finishLesson = () => {
    markLessonDone(lessonId);
    setLessons((current) => current.slice(1));
    setQuestion(nextQuestion(kind, category));
    window.scrollTo({ top: 0 });
  };

  const pickCategory = (value: CategoryChoice) => {
    setCategory(value);
    setQuestion(nextQuestion(kind, value));
  };

  const handleAnswer = (answer: { correct: boolean; ms: number }) => {
    recordQuizPracticeResult({ kind, seed: question.seed, tier: question.tier }, answer.correct, answer.ms);
    setScore((current) => ({ answered: current.answered + 1, correct: current.correct + (answer.correct ? 1 : 0) }));
    setQuestion(nextQuestion(kind, category));
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="space-y-4">
      <SubHeader
        title={TITLES[kind] ?? `专项练习 · ${QUIZ_KIND_NAMES[kind]}`}
        meta={score.answered > 0 ? `这次答了 ${score.answered} 题，对 ${score.correct} 题` : '一题接一题，答错的题会自动加入复习队列'}
        onClose={onBack}
        closeLabel={backLabel}
      />
      {lessonId || !quiz ? (
        <LessonView key={`${lessonId}-${lessons[0]?.fromRevision ?? 'all'}`} lessonId={lessonId} fromRevision={lessons[0]?.fromRevision} onDone={finishLesson} />
      ) : (
        <>
          {graduated && (
            <div className="flex items-center gap-2 rounded-xl border border-primary/20 bg-accent/60 px-3 py-2 text-xs text-accent-foreground">
              <Chip tone="primary">已毕业</Chip>
              <span>每日训练不再出这类题，这里随时可以重练。</span>
            </div>
          )}
          {kind === 'teamplay' && (
            <>
              <p className="text-sm leading-relaxed text-muted-foreground">{TEAMPLAY_INTRO}</p>
              <CategoryPicker value={category} onChange={pickCategory} />
            </>
          )}
          {quiz.mode === 'find' ? (
            <FindQuizView key={`${question.seed}-${question.tier}`} quiz={quiz} onDone={handleAnswer} />
          ) : (
            <ChoiceQuizView key={`${question.seed}-${question.tier}-${category}`} quiz={quiz} onDone={handleAnswer} />
          )}
          {prerequisites.length <= 2 ? (
            <div className="space-y-1">
              {prerequisites.map((id) => (
                <AppButton key={id} variant="ghost" block onClick={() => setLessons([{ lessonId: id }])}>
                  <BookOpen className="h-4 w-4" />再看一遍短课「{getLesson(id).title}」
                </AppButton>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-border/80 bg-card">
              <button
                type="button"
                aria-expanded={lessonsOpen}
                onClick={() => setLessonsOpen((value) => !value)}
                className="flex min-h-11 w-full items-center justify-between px-4 py-2.5 text-sm font-semibold text-muted-foreground"
              >
                <span className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4" />再看一遍相关短课（{prerequisites.length} 节）
                </span>
                {lessonsOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>
              {lessonsOpen && (
                <div className="space-y-1 border-t border-border/70 p-2">
                  {prerequisites.map((id) => (
                    <AppButton key={id} variant="ghost" block className="justify-start text-sm" onClick={() => setLessons([{ lessonId: id }])}>
                      <BookOpen className="h-4 w-4 shrink-0" />{getLesson(id).title}
                    </AppButton>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
