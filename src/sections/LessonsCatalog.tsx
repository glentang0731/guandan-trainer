import { ArrowRight, BookOpen, CheckCircle2, Sparkles } from 'lucide-react';
import { AppCard, Chip, SubHeader } from '@/components/app';
import { getLesson, LESSON_ORDER, lessonRevision } from '@/data/lessons';
import type { LessonId } from '@/data/lessons';
import { markLessonDone } from '@/lib/dailyTraining';
import { loadTraining } from '@/lib/storage';
import { LessonView } from './LessonView';

interface LessonGroup {
  title: string;
  subtitle: string;
  ids: LessonId[];
}

const LESSON_GROUPS: readonly LessonGroup[] = [
  {
    title: '基础规则',
    subtitle: '牌力大小、常见牌型、炸弹、压牌与逢人配',
    ids: ['power', 'basic', 'sequence', 'bombs', 'follow', 'wild'],
  },
  {
    title: '整局流程',
    subtitle: '进贡、还贡、抗贡、升级与过 A',
    ids: ['tribute', 'upgrade'],
  },
  {
    title: '实战口诀',
    subtitle: '看剩牌、领出、配合与防守的常用经验',
    ids: ['sayCount', 'sayLead', 'sayTeam'],
  },
  {
    title: '配合与跟牌',
    subtitle: '让牌、送牌、接风、拆不拆、顶牌与还贡',
    ids: ['teamGive', 'teamBlock'],
  },
];

export function LessonsCatalog({ onOpenLesson, onBack }: { onOpenLesson: (id: LessonId) => void; onBack: () => void }) {
  const training = loadTraining();
  const grouped = new Set<LessonId>(LESSON_GROUPS.flatMap((group) => group.ids));
  const extra = LESSON_ORDER.filter((id) => !grouped.has(id));
  const groups: LessonGroup[] = extra.length > 0
    ? [...LESSON_GROUPS, { title: '其他短课', subtitle: '补充课程', ids: extra }]
    : [...LESSON_GROUPS];

  const doneCount = training.lessonsDone.length;

  return (
    <div className="space-y-5">
      <SubHeader
        title="全部短课目录"
        meta={`已学 ${doneCount}/${LESSON_ORDER.length} 节 · 随时回看，不影响每日训练进度`}
        onClose={onBack}
        closeLabel="返回训练"
      />

      {groups.map((group) => (
        <section key={group.title} className="space-y-2.5">
          <div>
            <h2 className="text-title text-foreground">{group.title}</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">{group.subtitle}</p>
          </div>
          <AppCard className="divide-y divide-border/70 p-0" padded={false}>
            {group.ids.map((id) => {
              const lesson = getLesson(id);
              const done = training.lessonsDone.includes(id);
              const rev = training.lessonRevisions?.[id] ?? 1;
              const hasUpdate = done && rev < lessonRevision(id);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onOpenLesson(id)}
                  className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition-colors active:bg-secondary/70"
                >
                  <span className="rounded-xl bg-accent p-2 text-accent-foreground">
                    {hasUpdate ? <Sparkles className="h-4 w-4" /> : done ? <CheckCircle2 className="h-4 w-4 text-ok" /> : <BookOpen className="h-4 w-4" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <b className="text-sm text-foreground">{lesson.title}</b>
                      {hasUpdate ? (
                        <Chip tone="warn">有新页</Chip>
                      ) : done ? (
                        <Chip tone="primary">已学</Chip>
                      ) : (
                        <Chip>未学</Chip>
                      )}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      共 {lesson.pages.length} 页 · {lesson.pages.map((page) => page.title).join(' / ')}
                    </span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </button>
              );
            })}
          </AppCard>
        </section>
      ))}
    </div>
  );
}

export function LessonReaderPage({ lessonId, onBack }: { lessonId: LessonId; onBack: () => void }) {
  const lesson = getLesson(lessonId);
  return (
    <div className="space-y-4">
      <SubHeader
        title={lesson.title}
        meta={`共 ${lesson.pages.length} 页 · 读完点底部按钮返回目录`}
        onClose={onBack}
        closeLabel="返回目录"
      />
      <LessonView
        key={lessonId}
        lessonId={lessonId}
        onDone={() => {
          markLessonDone(lessonId);
          onBack();
        }}
      />
    </div>
  );
}
