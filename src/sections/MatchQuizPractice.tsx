import { useMemo, useState } from 'react';
import { BookOpen } from 'lucide-react';
import { AppButton, SubHeader } from '@/components/app';
import { generateQuiz, QUIZ_KIND_NAMES } from '@/domain/quiz';
import type { ChoiceQuiz } from '@/domain/quiz';
import { TEAMPLAY_CATEGORIES, TEAMPLAY_CATEGORY_NAMES, TEAMPLAY_INTRO } from '@/domain/teamplay';
import type { TeamplayCategory } from '@/domain/teamplay';
import { generateTeamplayQuiz } from '@/domain/teamplayQuiz';
import { KIND_PREREQUISITES, lessonUpdates, markLessonDone, recordPracticeResult, tierFor } from '@/lib/dailyTraining';
import { loadTraining } from '@/lib/storage';
import { cn } from '@/lib/utils';
import { getLesson } from '@/data/lessons';
import type { LessonId } from '@/data/lessons';
import { ChoiceQuizView } from './QuizViews';
import { LessonView } from './LessonView';

export type MatchQuizKind = 'tribute' | 'upgrade' | 'saying' | 'teamplay';

type CategoryChoice = TeamplayCategory | 'all';

const TITLES: Partial<Record<MatchQuizKind, string>> = { saying: '口诀题', teamplay: '配合判断' };

function nextQuestion(kind: MatchQuizKind) {
  return { seed: Math.floor(Math.random() * 2 ** 32), tier: tierFor(loadTraining().abilities[kind]) };
}

interface PendingLesson {
  lessonId: LessonId;
  /** 补课：只上这一版之后新加的页。 */
  fromRevision?: number;
}

/** 没学过的短课按顺序整节上；学过但后来加了页的，只补新页。 */
function pendingLessons(kind: MatchQuizKind): PendingLesson[] {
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

/** 单独练整局流程题、口诀题或配合判断题：没学过的短课按顺序先上，之后一题接一题，难度跟着这类题的正确率走。 */
export function MatchQuizPractice({ kind, onBack }: { kind: MatchQuizKind; onBack: () => void }) {
  const [lessons, setLessons] = useState<PendingLesson[]>(() => pendingLessons(kind));
  const [question, setQuestion] = useState(() => nextQuestion(kind));
  const [category, setCategory] = useState<CategoryChoice>('all');
  const [score, setScore] = useState({ answered: 0, correct: 0 });
  const lessonId = lessons[0]?.lessonId;
  const quiz = useMemo(() => {
    if (lessonId) return null;
    if (kind === 'teamplay') return generateTeamplayQuiz(question.seed, question.tier, category === 'all' ? undefined : category);
    return generateQuiz(kind, question.seed, question.tier) as ChoiceQuiz;
  }, [kind, question, category, lessonId]);

  const finishLesson = () => {
    markLessonDone(lessonId);
    setLessons((current) => current.slice(1));
    setQuestion(nextQuestion(kind));
    window.scrollTo({ top: 0 });
  };

  const pickCategory = (value: CategoryChoice) => {
    setCategory(value);
    setQuestion(nextQuestion(kind));
  };

  return (
    <div className="space-y-4">
      <SubHeader
        title={TITLES[kind] ?? `整局流程题 · ${QUIZ_KIND_NAMES[kind]}`}
        meta={score.answered > 0 ? `这次答了 ${score.answered} 题，对 ${score.correct} 题` : '一题接一题，想停就点左上角返回'}
        onClose={onBack}
        closeLabel="返回训练"
      />
      {lessonId || !quiz ? (
        <LessonView key={`${lessonId}-${lessons[0]?.fromRevision ?? 'all'}`} lessonId={lessonId} fromRevision={lessons[0]?.fromRevision} onDone={finishLesson} />
      ) : (
        <>
          {kind === 'teamplay' && (
            <>
              <p className="text-sm leading-relaxed text-muted-foreground">{TEAMPLAY_INTRO}</p>
              <CategoryPicker value={category} onChange={pickCategory} />
            </>
          )}
          <ChoiceQuizView key={`${question.seed}-${question.tier}-${category}`} quiz={quiz} onDone={(answer) => {
            recordPracticeResult(kind, answer.correct, answer.ms);
            setScore((current) => ({ answered: current.answered + 1, correct: current.correct + (answer.correct ? 1 : 0) }));
            setQuestion(nextQuestion(kind));
            window.scrollTo({ top: 0 });
          }} />
          {KIND_PREREQUISITES[kind].map((id) => (
            <AppButton key={id} variant="ghost" block onClick={() => setLessons([{ lessonId: id }])}>
              <BookOpen className="h-4 w-4" />再看一遍短课「{getLesson(id).title}」
            </AppButton>
          ))}
        </>
      )}
    </div>
  );
}
