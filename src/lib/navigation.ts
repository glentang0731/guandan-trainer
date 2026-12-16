import type { LessonId } from '@/data/lessons';
import type { QuizKind, QuizTier } from '@/domain/quiz';

export type Tab = 'home' | 'training' | 'progress' | 'cheatsheet';

export type SubPage =
  | { type: 'daily' }
  | { type: 'lessons' }
  | { type: 'lesson'; lessonId: LessonId }
  | { type: 'arrange'; levelKey: string }
  | { type: 'randomArrange'; tier: QuizTier; backLabel?: string }
  | { type: 'memory'; levelKey: string }
  | { type: 'simulation' }
  | { type: 'match' }
  | { type: 'quizPractice'; kind: QuizKind; backLabel?: string }
  | { type: 'memoryReplay'; backLabel?: string }
  | { type: 'about' };

export interface NavState {
  tab: Tab;
  stack: SubPage[];
}

interface HistoryPayload {
  guandanNav: NavState;
}

const VALID_TABS: readonly Tab[] = ['home', 'training', 'progress', 'cheatsheet'];
const VALID_SUBPAGE_TYPES = new Set<SubPage['type']>([
  'daily',
  'lessons',
  'lesson',
  'arrange',
  'randomArrange',
  'memory',
  'simulation',
  'match',
  'quizPractice',
  'memoryReplay',
  'about',
]);

export const INITIAL_NAV: NavState = { tab: 'home', stack: [] };

export function parseNavState(raw: unknown): NavState | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = (raw as Partial<HistoryPayload>).guandanNav;
  if (!candidate || typeof candidate !== 'object') return null;
  if (!VALID_TABS.includes(candidate.tab as Tab)) return null;
  if (!Array.isArray(candidate.stack)) return null;
  const validStack = candidate.stack.every(
    (entry) => entry && typeof entry === 'object' && VALID_SUBPAGE_TYPES.has((entry as SubPage).type),
  );
  if (!validStack) return null;
  return { tab: candidate.tab as Tab, stack: candidate.stack as SubPage[] };
}

export function replaceNavHistory(state: NavState): void {
  try {
    window.history.replaceState({ guandanNav: state } satisfies HistoryPayload, '');
  } catch {
    // 某些受限嵌入环境可能不允许操作 history，忽略即可
  }
}

export function pushNavHistory(state: NavState): void {
  try {
    window.history.pushState({ guandanNav: state } satisfies HistoryPayload, '');
  } catch {
    // 同上
  }
}

/** 当前历史条目是否属于我们的子页压栈（安全决定是调 history.back() 还是本地弹栈）。 */
export function hasPushedSubPage(): boolean {
  const parsed = parseNavState(window.history.state);
  return (parsed?.stack.length ?? 0) > 0;
}
