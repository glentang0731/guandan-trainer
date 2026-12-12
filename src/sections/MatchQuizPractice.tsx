import { useMemo, useState } from 'react';
import { BookOpen } from 'lucide-react';
import { AppButton, SubHeader } from '@/components/app';
import { generateQuiz, QUIZ_KIND_NAMES } from '@/domain/quiz';
import type { ChoiceQuiz } from '@/domain/quiz';
import { KIND_PREREQUISITES, markLessonDone, recordPracticeResult, tierFor } from '@/lib/dailyTraining';
import { loadTraining } from '@/lib/storage';
import { getLesson } from '@/data/lessons';
import type { LessonId } from '@/data/lessons';
import { ChoiceQuizView } from './QuizViews';
import { LessonView } from './LessonView';

export type MatchQuizKind = 'tribute' | 'upgrade' | 'saying';

function nextQuestion(kind: MatchQuizKind) {
  return { seed: Math.floor(Math.random() * 2 ** 32), tier: tierFor(loadTraining().abilities[kind]) };
}

function pendingLessons(kind: MatchQuizKind): LessonId[] {
  const done = loadTraining().lessonsDone;
  return KIND_PREREQUISITES[kind].filter((id) => !done.includes(id));
}

/** 单独练整局流程题或口诀题：没学过的短课按顺序先上，之后一题接一题，难度跟着这类题的正确率走。 */
export function MatchQuizPractice({ kind, onBack }: { kind: MatchQuizKind; onBack: () => void }) {
  const [lessons, setLessons] = useState<LessonId[]>(() => pendingLessons(kind));
  const [question, setQuestion] = useState(() => nextQuestion(kind));
  const [score, setScore] = useState({ answered: 0, correct: 0 });
  const quiz = useMemo(() => generateQuiz(kind, question.seed, question.tier) as ChoiceQuiz, [kind, question]);
  const lessonId = lessons[0];

  const finishLesson = () => {
    markLessonDone(lessonId);
    setLessons((current) => current.slice(1));
    setQuestion(nextQuestion(kind));
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="space-y-4">
      <SubHeader
        title={kind === 'saying' ? '口诀题' : `整局流程题 · ${QUIZ_KIND_NAMES[kind]}`}
        meta={score.answered > 0 ? `这次答了 ${score.answered} 题，对 ${score.correct} 题` : '一题接一题，想停就点左上角返回'}
        onClose={onBack}
        closeLabel="返回训练"
      />
      {lessonId ? (
        <LessonView key={lessonId} lessonId={lessonId} onDone={finishLesson} />
      ) : (
        <>
          <ChoiceQuizView key={`${question.seed}-${question.tier}`} quiz={quiz} onDone={(answer) => {
            recordPracticeResult(kind, answer.correct, answer.ms);
            setScore((current) => ({ answered: current.answered + 1, correct: current.correct + (answer.correct ? 1 : 0) }));
            setQuestion(nextQuestion(kind));
            window.scrollTo({ top: 0 });
          }} />
          {KIND_PREREQUISITES[kind].map((id) => (
            <AppButton key={id} variant="ghost" block onClick={() => setLessons([id])}>
              <BookOpen className="h-4 w-4" />再看一遍短课「{getLesson(id).title}」
            </AppButton>
          ))}
        </>
      )}
    </div>
  );
}
