import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Home, Dices, Trophy, BookOpen } from 'lucide-react';
import { HomePage } from '@/sections/HomePage';
import { tierFor } from '@/lib/dailyTraining';
import {
  hasPushedSubPage,
  INITIAL_NAV,
  parseNavState,
  pushNavHistory,
  replaceNavHistory,
} from '@/lib/navigation';
import type { NavState, SubPage, Tab } from '@/lib/navigation';
import { loadTraining } from '@/lib/storage';
import { loadUiPrefs } from '@/lib/uiPrefs';
import type { AbilityKey } from '@/types/training';
import { cn } from '@/lib/utils';

const TrainingPage = lazy(() => import('@/sections/TrainingPage').then((m) => ({ default: m.TrainingPage })));
const ProgressPage = lazy(() => import('@/sections/ProgressPage').then((m) => ({ default: m.ProgressPage })));
const CheatsheetPage = lazy(() => import('@/sections/CheatsheetPage').then((m) => ({ default: m.CheatsheetPage })));
const AboutPage = lazy(() => import('@/sections/AboutPage').then((m) => ({ default: m.AboutPage })));
const Onboarding = lazy(() => import('@/sections/Onboarding').then((m) => ({ default: m.Onboarding })));
const ArrangeMode = lazy(() => import('@/sections/ArrangeMode').then((m) => ({ default: m.ArrangeMode })));
const MemoryMode = lazy(() => import('@/sections/MemoryMode').then((m) => ({ default: m.MemoryMode })));
const DailyTraining = lazy(() => import('@/sections/DailyTraining').then((m) => ({ default: m.DailyTraining })));
const RandomArrangePractice = lazy(() => import('@/sections/RandomArrange').then((m) => ({ default: m.RandomArrangePractice })));
const CoachTablePractice = lazy(() => import('@/sections/CoachTable').then((m) => ({ default: m.CoachTablePractice })));
const CoachMatch = lazy(() => import('@/sections/CoachMatch').then((m) => ({ default: m.CoachMatch })));
const MatchQuizPractice = lazy(() => import('@/sections/MatchQuizPractice').then((m) => ({ default: m.MatchQuizPractice })));
const MemoryReplayPractice = lazy(() => import('@/sections/MemoryReplay').then((m) => ({ default: m.MemoryReplayPractice })));
const LessonsCatalog = lazy(() => import('@/sections/LessonsCatalog').then((m) => ({ default: m.LessonsCatalog })));
const LessonReaderPage = lazy(() => import('@/sections/LessonsCatalog').then((m) => ({ default: m.LessonReaderPage })));

const TAB_LABELS: Record<Tab, string> = {
  home: '首页',
  training: '训练',
  progress: '进度',
  cheatsheet: '速查',
};

export default function App() {
  const [nav, setNav] = useState<NavState>(() => parseNavState(window.history.state) ?? INITIAL_NAV);
  const [showOnboarding, setShowOnboarding] = useState(() => !loadUiPrefs().onboardingDone);
  const mainRef = useRef<HTMLElement>(null);
  const navRef = useRef<NavState>(nav);

  const tab = nav.tab;
  const subPage = nav.stack.length > 0 ? nav.stack[nav.stack.length - 1] : null;

  useEffect(() => {
    navRef.current = nav;
  }, [nav]);

  useEffect(() => {
    if (!parseNavState(window.history.state)) {
      replaceNavHistory(navRef.current);
    }
    const onPopState = (event: PopStateEvent) => {
      const next = parseNavState(event.state) ?? INITIAL_NAV;
      navRef.current = next;
      setNav(next);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0 });
    mainRef.current?.scrollTo({ top: 0 });
  }, [tab, nav.stack]);

  const switchTab = useCallback((nextTab: Tab) => {
    const next: NavState = { tab: nextTab, stack: [] };
    navRef.current = next;
    replaceNavHistory(next);
    setNav(next);
  }, []);

  const openSubPage = useCallback((page: SubPage) => {
    const current = navRef.current;
    const next: NavState = { tab: current.tab, stack: [...current.stack, page] };
    navRef.current = next;
    pushNavHistory(next);
    setNav(next);
  }, []);

  const closeSubPage = useCallback(() => {
    if (hasPushedSubPage()) {
      window.history.back();
      return;
    }
    const current = navRef.current;
    if (current.stack.length === 0) return;
    const next: NavState = { tab: current.tab, stack: current.stack.slice(0, -1) };
    navRef.current = next;
    replaceNavHistory(next);
    setNav(next);
  }, []);

  const openAbilityPractice = useCallback((ability: AbilityKey, backLabel: string) => {
    if (ability === 'arrange') {
      const tier = tierFor(loadTraining().abilities.arrange);
      openSubPage({ type: 'randomArrange', tier, backLabel });
      return;
    }
    if (ability === 'memory') {
      openSubPage({ type: 'memoryReplay', backLabel });
      return;
    }
    openSubPage({ type: 'quizPractice', kind: ability, backLabel });
  }, [openSubPage]);

  const renderContent = () => {
    if (subPage) {
      switch (subPage.type) {
        case 'daily':
          return <DailyTraining onExit={closeSubPage} />;
        case 'lessons':
          return (
            <LessonsCatalog
              onOpenLesson={(lessonId) => openSubPage({ type: 'lesson', lessonId })}
              onBack={closeSubPage}
            />
          );
        case 'lesson':
          return <LessonReaderPage key={subPage.lessonId} lessonId={subPage.lessonId} onBack={closeSubPage} />;
        case 'arrange':
          return <ArrangeMode levelKey={subPage.levelKey} onBack={closeSubPage} />;
        case 'randomArrange':
          return <RandomArrangePractice tier={subPage.tier} onBack={closeSubPage} />;
        case 'memory':
          return <MemoryMode levelKey={subPage.levelKey} onBack={closeSubPage} />;
        case 'simulation':
          return <CoachTablePractice onBack={closeSubPage} />;
        case 'match':
          return <CoachMatch onBack={closeSubPage} />;
        case 'quizPractice':
          return (
            <MatchQuizPractice
              key={subPage.kind}
              kind={subPage.kind}
              backLabel={subPage.backLabel}
              onBack={closeSubPage}
            />
          );
        case 'memoryReplay':
          return <MemoryReplayPractice backLabel={subPage.backLabel} onBack={closeSubPage} />;
        case 'about':
          return <AboutPage onBack={closeSubPage} />;
      }
    }
    switch (tab) {
      case 'home':
        return (
          <HomePage
            onOpenTraining={() => openSubPage({ type: 'daily' })}
            onPracticeAbility={(ability) => openAbilityPractice(ability, '返回首页')}
            onOpenBackup={() => switchTab('progress')}
            onGoTab={(nextTab) => switchTab(nextTab)}
          />
        );
      case 'training':
        return (
          <TrainingPage
            onLessons={() => openSubPage({ type: 'lessons' })}
            onArrange={(key) => openSubPage({ type: 'arrange', levelKey: key })}
            onRandomArrange={(tier) => openSubPage({ type: 'randomArrange', tier })}
            onMemory={(key) => openSubPage({ type: 'memory', levelKey: key })}
            onSimulation={() => openSubPage({ type: 'simulation' })}
            onMatch={() => openSubPage({ type: 'match' })}
            onQuizPractice={(kind) => openSubPage({ type: 'quizPractice', kind })}
            onMemoryReplay={() => openSubPage({ type: 'memoryReplay' })}
          />
        );
      case 'progress':
        return (
          <ProgressPage
            onOpenAbout={() => openSubPage({ type: 'about' })}
            onPracticeAbility={(ability) => openAbilityPractice(ability, '返回进度')}
          />
        );
      case 'cheatsheet':
        return <CheatsheetPage />;
    }
  };

  const isFeltSubPage = subPage !== null && ['arrange', 'randomArrange', 'memory', 'simulation', 'match'].includes(subPage.type);

  return (
    <div className={cn(
      'mx-auto flex min-h-screen max-w-md flex-col shadow-soft',
      isFeltSubPage ? 'bg-[#0f2818] text-white' : 'bg-background text-foreground',
    )}>
      <div
        aria-hidden="true"
        className={cn('pointer-events-none fixed left-0 right-0 top-0 z-30 mx-auto max-w-md', isFeltSubPage ? 'bg-[#0f2818]' : 'bg-background')}
        style={{ height: 'env(safe-area-inset-top)' }}
      />
      {!subPage && tab !== 'home' && (
        <header
          className="sticky top-0 z-20 border-b border-border/70 bg-background/95 px-4 pb-3 backdrop-blur"
          style={{ paddingTop: 'calc(env(safe-area-inset-top) + 1rem)' }}
        >
          <h1 className="text-display text-foreground">{TAB_LABELS[tab]}</h1>
        </header>
      )}

      <main
        ref={mainRef}
        className="flex-1 overflow-y-auto px-4"
        style={{
          paddingBottom: subPage
            ? 'calc(1.5rem + env(safe-area-inset-bottom))'
            : 'calc(6rem + env(safe-area-inset-bottom))',
          paddingTop: subPage || tab === 'home'
            ? 'calc(env(safe-area-inset-top) + 1.25rem)'
            : '1rem',
        }}
      >
        <LazyErrorBoundary key={`${tab}:${subPage?.type ?? 'root'}`} felt={isFeltSubPage}>
          <Suspense fallback={<PageLoading felt={isFeltSubPage} />}>
            {renderContent()}
          </Suspense>
        </LazyErrorBoundary>
      </main>

      {!subPage && (
        <nav
          aria-label="主要导航"
          className="fixed bottom-0 left-0 right-0 mx-auto max-w-md border-t border-border/80 bg-card/95 backdrop-blur"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          <div className="flex h-16 items-stretch justify-around px-1">
            <NavButton icon={Home} label="首页" active={tab === 'home'} onClick={() => switchTab('home')} />
            <NavButton icon={Dices} label="训练" active={tab === 'training'} onClick={() => switchTab('training')} />
            <NavButton icon={Trophy} label="进度" active={tab === 'progress'} onClick={() => switchTab('progress')} />
            <NavButton icon={BookOpen} label="速查" active={tab === 'cheatsheet'} onClick={() => switchTab('cheatsheet')} />
          </div>
        </nav>
      )}

      {showOnboarding && (
        <Suspense fallback={null}>
          <Onboarding onDone={() => setShowOnboarding(false)} />
        </Suspense>
      )}
    </div>
  );
}

function PageLoading({ felt }: { felt: boolean }) {
  return (
    <div className={cn('flex min-h-[40vh] items-center justify-center text-sm', felt ? 'text-white/75' : 'text-muted-foreground')}>
      正在打开…
    </div>
  );
}

class LazyErrorBoundary extends Component<{ felt: boolean; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  private handleReload = () => {
    const hardRefresh = (window as unknown as { __GD_HARD_REFRESH__?: () => void }).__GD_HARD_REFRESH__;
    if (hardRefresh) {
      hardRefresh();
    } else {
      window.location.replace(`${window.location.pathname}?_r=${Date.now()}`);
    }
  };

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className={cn('flex min-h-[45vh] flex-col items-center justify-center gap-3 px-4 text-center', this.props.felt ? 'text-white' : 'text-foreground')}>
        <p className="text-base font-bold">页面加载失败</p>
        <p className={cn('text-sm leading-relaxed', this.props.felt ? 'text-white/75' : 'text-muted-foreground')}>
          可能是刚发布新版本导致缓存过期，或网络暂时波动。刷新不会丢失你的训练进度。
        </p>
        <button
          type="button"
          onClick={this.handleReload}
          className="mt-1 min-h-11 rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground"
        >
          点此刷新
        </button>
      </div>
    );
  }
}

function NavButton({
  icon: Icon,
  label,
  active,
  onClick,
}: {
  icon: typeof Home;
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-current={active ? 'page' : undefined}
      onClick={onClick}
      className={cn(
        'relative flex min-h-11 min-w-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1 transition-colors',
        active ? 'text-primary' : 'text-muted-foreground',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'absolute top-0 h-0.5 w-8 rounded-full transition-opacity',
          active ? 'bg-primary opacity-100' : 'opacity-0',
        )}
      />
      <span
        className={cn(
          'flex h-7 w-12 items-center justify-center rounded-full transition-colors',
          active ? 'bg-primary/15 text-primary' : 'bg-transparent text-muted-foreground',
        )}
      >
        <Icon className="h-5 w-5" strokeWidth={active ? 2.4 : 1.75} />
      </span>
      <span className={cn('text-[11px] leading-tight', active ? 'font-bold text-primary' : 'font-medium text-muted-foreground')}>
        {label}
      </span>
    </button>
  );
}
