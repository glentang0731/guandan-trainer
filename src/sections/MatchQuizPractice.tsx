import { useMemo, useState } from 'react';
import { ArrowLeft, BookOpen } from 'lucide-react';
import { generateQuiz, QUIZ_KIND_NAMES } from '@/domain/quiz';
import type { ChoiceQuiz } from '@/domain/quiz';
import { markLessonDone, recordPracticeResult, tierFor } from '@/lib/dailyTraining';
import { loadTraining } from '@/lib/storage';
import { getLesson } from '@/data/lessons';
import { ChoiceQuizView } from './QuizViews';
import { LessonView } from './LessonView';

export type MatchQuizKind = 'tribute' | 'upgrade';

function nextQuestion(kind: MatchQuizKind) {
  return { seed: Math.floor(Math.random() * 2 ** 32), tier: tierFor(loadTraining().abilities[kind]) };
}

/** 单独练整局流程题：没学过对应短课先上课，之后一题接一题，难度跟着这类题的正确率走。 */
export function MatchQuizPractice({ kind, onBack }: { kind: MatchQuizKind; onBack: () => void }) {
  const [showLesson, setShowLesson] = useState(() => !loadTraining().lessonsDone.includes(kind));
  const [question, setQuestion] = useState(() => nextQuestion(kind));
  const [score, setScore] = useState({ answered: 0, correct: 0 });
  const quiz = useMemo(() => generateQuiz(kind, question.seed, question.tier) as ChoiceQuiz, [kind, question]);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <button type="button" onClick={onBack} aria-label="返回训练中心" className="min-h-11 min-w-11 rounded-lg bg-white/10 p-2">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold text-white">整局流程题 · {QUIZ_KIND_NAMES[kind]}</h2>
          <p className="text-xs text-gray-300">{score.answered > 0 ? `这次答了 ${score.answered} 题，对 ${score.correct} 题` : '一题接一题，想停就点左上角返回'}</p>
        </div>
      </div>
      {showLesson ? (
        <LessonView lessonId={kind} onDone={() => { markLessonDone(kind); setQuestion(nextQuestion(kind)); setShowLesson(false); }} />
      ) : (
        <>
          <ChoiceQuizView key={`${question.seed}-${question.tier}`} quiz={quiz} onDone={(answer) => {
            recordPracticeResult(kind, answer.correct, answer.ms);
            setScore((current) => ({ answered: current.answered + 1, correct: current.correct + (answer.correct ? 1 : 0) }));
            setQuestion(nextQuestion(kind));
            window.scrollTo({ top: 0 });
          }} />
          <button type="button" onClick={() => setShowLesson(true)} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-white/5 text-sm text-gray-200">
            <BookOpen className="h-4 w-4" />再看一遍短课「{getLesson(kind).title}」
          </button>
        </>
      )}
    </div>
  );
}
