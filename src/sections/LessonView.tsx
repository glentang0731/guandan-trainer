import { useEffect, useRef, useState } from 'react';
import { BookOpen, Info } from 'lucide-react';
import { AppButton, AppCard, Chip, Felt } from '@/components/app';
import { CardView } from '@/components/CardView';
import { SayingCard } from '@/components/SayingCard';
import { classifyHand, getPreferredPattern } from '@/domain/guandanRules';
import { describePattern } from '@/domain/quiz';
import { getSaying } from '@/domain/sayings';
import { exampleCards, getLesson, lessonPages } from '@/data/lessons';
import type { LessonExample, LessonId } from '@/data/lessons';

function verdict(example: LessonExample, prefix: string): string {
  if (example.expect === null) return '';
  const result = classifyHand(exampleCards(example, prefix), example.level);
  const pattern = getPreferredPattern(result.patterns, example.level);
  return pattern ? describePattern(pattern) : '不成牌型';
}

/** fromRevision：补课，只上这一版之后新加的页。 */
export function LessonView({ lessonId, fromRevision, onDone }: { lessonId: LessonId; fromRevision?: number; onDone: () => void }) {
  const lesson = getLesson(lessonId);
  const added = lessonPages(lessonId, fromRevision);
  const update = fromRevision !== undefined && added.length > 0;
  const pages = fromRevision === undefined ? lesson.pages : added;
  const [pageIndex, setPageIndex] = useState(0);
  const top = useRef<HTMLDivElement>(null);
  const pageTitle = useRef<HTMLHeadingElement>(null);
  const turned = useRef(false);
  useEffect(() => {
    if (!turned.current) return;
    top.current?.scrollIntoView({ block: 'start' });
    pageTitle.current?.focus({ preventScroll: true });
  }, [pageIndex]);
  const turnTo = (index: number) => {
    turned.current = true;
    setPageIndex(index);
  };
  if (fromRevision !== undefined && !update) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <Chip tone="primary"><BookOpen className="mr-1 inline h-3.5 w-3.5" />短课</Chip>
          <h2 className="text-title text-foreground">{lesson.title}</h2>
        </div>
        <AppCard><p className="text-sm text-foreground/90">这节课新加的内容你已经补过了。</p></AppCard>
        <AppButton className="w-full" onClick={onDone}>继续</AppButton>
      </div>
    );
  }
  const page = pages[pageIndex];
  const last = pageIndex === pages.length - 1;
  return (
    <div className="space-y-4">
      <div ref={top} className="flex scroll-mt-4 items-center gap-2">
        <Chip tone="primary"><BookOpen className="mr-1 inline h-3.5 w-3.5" />短课</Chip>
        <h2 className="text-title text-foreground">{lesson.title}</h2>
      </div>
      {update && (
        <p className="text-sm text-muted-foreground">这节课你学过，后来新加了 {pages.length} 页，补上就行。</p>
      )}
      <AppCard>
        <h3 ref={pageTitle} tabIndex={-1} className="font-bold text-foreground outline-none">{page.title}</h3>
        {page.note && (
          <p className="mt-3 flex gap-2 rounded-xl bg-secondary px-3 py-2 text-xs leading-relaxed text-muted-foreground">
            <Info aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{page.note}</span>
          </p>
        )}
        <ul className="mt-3 space-y-2 text-sm leading-relaxed text-foreground/90">
          {page.points.map((point) => (
            <li key={point} className="flex gap-2">
              <span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
              <span>{point}</span>
            </li>
          ))}
        </ul>
      </AppCard>
      {page.sayings && page.sayings.length > 0 && (
        <div className="space-y-2">
          {page.sayings.map((id) => <SayingCard key={id} saying={getSaying(id)} />)}
        </div>
      )}
      {page.examples.length > 0 && (
        <div className="space-y-3">
          {page.examples.map((example, index) => {
            const prefix = `${lesson.id}-${pageIndex}-${index}`;
            const text = verdict(example, prefix);
            return (
              <div key={prefix} className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">
                  {example.caption}
                  {text && <span className="ml-2 text-primary">→ {text}</span>}
                </p>
                <Felt>
                  <div className="flex flex-wrap gap-1.5">
                    {exampleCards(example, prefix).map((card) => (
                      <CardView key={card.id} card={card} level={example.level} size="sm" />
                    ))}
                  </div>
                </Felt>
              </div>
            );
          })}
        </div>
      )}
      <div className="flex gap-2">
        {pageIndex > 0 && (
          <AppButton variant="secondary" className="flex-1" onClick={() => turnTo(pageIndex - 1)}>上一页</AppButton>
        )}
        <AppButton className="flex-1" onClick={() => (last ? onDone() : turnTo(pageIndex + 1))}>
          {last ? '学完了，继续' : '下一页'}
        </AppButton>
      </div>
    </div>
  );
}
