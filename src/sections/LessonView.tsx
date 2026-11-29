import { useState } from 'react';
import { BookOpen } from 'lucide-react';
import { CardView } from '@/components/CardView';
import { classifyHand, getPreferredPattern } from '@/domain/guandanRules';
import { describePattern } from '@/domain/quiz';
import { exampleCards, getLesson } from '@/data/lessons';
import type { LessonExample, LessonId } from '@/data/lessons';

function verdict(example: LessonExample, prefix: string): string {
  if (example.expect === null) return '';
  const result = classifyHand(exampleCards(example, prefix), example.level);
  const pattern = getPreferredPattern(result.patterns);
  return pattern ? describePattern(pattern) : '不成牌型';
}

export function LessonView({ lessonId, onDone }: { lessonId: LessonId; onDone: () => void }) {
  const lesson = getLesson(lessonId);
  const [pageIndex, setPageIndex] = useState(0);
  const page = lesson.pages[pageIndex];
  const last = pageIndex === lesson.pages.length - 1;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-yellow-300">
        <BookOpen className="h-5 w-5" />
        <h2 className="text-lg font-bold">短课 · {lesson.title}</h2>
      </div>
      <section className="space-y-3 rounded-2xl border border-[#2a6b40]/50 bg-[#1a3d26] p-4">
        <h3 className="font-bold text-white">{page.title}</h3>
        <ul className="space-y-2 text-sm leading-relaxed text-gray-200">
          {page.points.map((point) => <li key={point} className="flex gap-2"><span aria-hidden="true" className="text-yellow-400">•</span><span>{point}</span></li>)}
        </ul>
      </section>
      {page.examples.length > 0 && (
        <div className="space-y-3">
          {page.examples.map((example, index) => {
            const prefix = `${lesson.id}-${pageIndex}-${index}`;
            const text = verdict(example, prefix);
            return (
              <div key={prefix} className="space-y-1">
                <p className="text-xs text-gray-300">{example.caption}{text && <span className="ml-2 text-yellow-200">→ {text}</span>}</p>
                <div className="flex flex-wrap gap-1.5 rounded-xl bg-[#1a472a] p-2">
                  {exampleCards(example, prefix).map((card) => <CardView key={card.id} card={card} level={example.level} size="sm" />)}
                </div>
              </div>
            );
          })}
        </div>
      )}
      <div className="flex gap-2">
        {pageIndex > 0 && (
          <button type="button" onClick={() => setPageIndex(pageIndex - 1)} className="min-h-11 flex-1 rounded-xl bg-white/10 text-white">上一页</button>
        )}
        <button type="button" onClick={() => (last ? onDone() : setPageIndex(pageIndex + 1))} className="min-h-11 flex-1 rounded-xl bg-yellow-500 font-bold text-black">
          {last ? '学完了，继续' : '下一页'}
        </button>
      </div>
    </div>
  );
}
