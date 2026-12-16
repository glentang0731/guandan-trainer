import { useState } from 'react';
import { Home, Dices, Trophy, BookOpen } from 'lucide-react';
import { HomePage } from '@/sections/HomePage';
import { TrainingPage } from '@/sections/TrainingPage';
import { ProgressPage } from '@/sections/ProgressPage';
import { CheatsheetPage } from '@/sections/CheatsheetPage';
import { AboutPage } from '@/sections/AboutPage';
import { Onboarding } from '@/sections/Onboarding';
import { ArrangeMode } from '@/sections/ArrangeMode';
import { MemoryMode } from '@/sections/MemoryMode';
import { DailyTraining } from '@/sections/DailyTraining';
import { RandomArrangePractice } from '@/sections/RandomArrange';
import { CoachTablePractice } from '@/sections/CoachTable';
import { CoachMatch } from '@/sections/CoachMatch';
import { MatchQuizPractice } from '@/sections/MatchQuizPractice';
import type { MatchQuizKind } from '@/sections/MatchQuizPractice';
import { MemoryReplayPractice } from '@/sections/MemoryReplay';
import type { QuizTier } from '@/domain/quiz';
import { loadUiPrefs } from '@/lib/uiPrefs';
import { cn } from '@/lib/utils';

type Tab = 'home' | 'training' | 'progress' | 'cheatsheet';
type SubPage =
  | { type: 'daily' }
  | { type: 'arrange'; levelKey: string }
  | { type: 'randomArrange'; tier: QuizTier }
  | { type: 'memory'; levelKey: string }
  | { type: 'simulation' }
  | { type: 'match' }
  | { type: 'matchQuiz'; kind: MatchQuizKind }
  | { type: 'memoryReplay' }
  | { type: 'about' }
  | null;

const TAB_LABELS: Record<Tab, string> = {
  home: '首页',
  training: '训练',
  progress: '进度',
  cheatsheet: '速查',
};

export default function App() {
  const [tab, setTab] = useState<Tab>('home');
  const [subPage, setSubPage] = useState<SubPage>(null);
  const [showOnboarding, setShowOnboarding] = useState(() => !loadUiPrefs().onboardingDone);

  const renderContent = () => {
    if (subPage) {
      switch (subPage.type) {
        case 'daily':
          return <DailyTraining onExit={() => { setSubPage(null); setTab('home'); }} />;
        case 'arrange':
          return <ArrangeMode levelKey={subPage.levelKey} onBack={() => setSubPage(null)} />;
        case 'randomArrange':
          return <RandomArrangePractice tier={subPage.tier} onBack={() => setSubPage(null)} />;
        case 'memory':
          return <MemoryMode levelKey={subPage.levelKey} onBack={() => setSubPage(null)} />;
        case 'simulation':
          return <CoachTablePractice onBack={() => setSubPage(null)} />;
        case 'match':
          return <CoachMatch onBack={() => setSubPage(null)} />;
        case 'matchQuiz':
          return <MatchQuizPractice key={subPage.kind} kind={subPage.kind} onBack={() => setSubPage(null)} />;
        case 'memoryReplay':
          return <MemoryReplayPractice onBack={() => setSubPage(null)} />;
        case 'about':
          return <AboutPage onBack={() => setSubPage(null)} />;
      }
    }
    switch (tab) {
      case 'home':
        return <HomePage onOpenTraining={() => setSubPage({ type: 'daily' })} />;
      case 'training':
        return (
          <TrainingPage
            onArrange={(key) => setSubPage({ type: 'arrange', levelKey: key })}
            onRandomArrange={(tier) => setSubPage({ type: 'randomArrange', tier })}
            onMemory={(key) => setSubPage({ type: 'memory', levelKey: key })}
            onSimulation={() => setSubPage({ type: 'simulation' })}
            onMatch={() => setSubPage({ type: 'match' })}
            onMatchQuiz={(kind) => setSubPage({ type: 'matchQuiz', kind })}
            onMemoryReplay={() => setSubPage({ type: 'memoryReplay' })}
          />
        );
      case 'progress':
        return <ProgressPage onOpenAbout={() => setSubPage({ type: 'about' })} />;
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
        {renderContent()}
      </main>

      {!subPage && (
        <nav
          aria-label="主要导航"
          className="fixed bottom-0 left-0 right-0 mx-auto max-w-md border-t border-border/80 bg-card/95 backdrop-blur"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          <div className="flex h-16 items-center justify-around">
            <NavButton icon={<Home className="h-5 w-5" />} label="首页" active={tab === 'home'} onClick={() => setTab('home')} />
            <NavButton icon={<Dices className="h-5 w-5" />} label="训练" active={tab === 'training'} onClick={() => setTab('training')} />
            <NavButton icon={<Trophy className="h-5 w-5" />} label="进度" active={tab === 'progress'} onClick={() => setTab('progress')} />
            <NavButton icon={<BookOpen className="h-5 w-5" />} label="速查" active={tab === 'cheatsheet'} onClick={() => setTab('cheatsheet')} />
          </div>
        </nav>
      )}

      {showOnboarding && <Onboarding onDone={() => setShowOnboarding(false)} />}
    </div>
  );
}

function NavButton({ icon, label, active, onClick }: { icon: React.ReactNode; label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-current={active ? 'page' : undefined}
      onClick={onClick}
      className={cn(
        'flex min-h-11 min-w-11 flex-col items-center gap-0.5 rounded-lg px-3 py-1 transition-colors',
        active ? 'text-primary' : 'text-muted-foreground',
      )}
    >
      {icon}
      <span className="text-[11px] font-semibold">{label}</span>
    </button>
  );
}
