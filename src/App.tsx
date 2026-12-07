import { useState } from 'react';
import { Home, Dices, Trophy, BookOpen } from 'lucide-react';
import { HomePage } from '@/sections/HomePage';
import { TrainingPage } from '@/sections/TrainingPage';
import { ProgressPage } from '@/sections/ProgressPage';
import { CheatsheetPage } from '@/sections/CheatsheetPage';
import { ArrangeMode } from '@/sections/ArrangeMode';
import { MemoryMode } from '@/sections/MemoryMode';
import { DecisionMode } from '@/sections/DecisionMode';
import { DailyTraining } from '@/sections/DailyTraining';
import { RandomArrangePractice } from '@/sections/RandomArrange';
import { CoachTablePractice } from '@/sections/CoachTable';
import { CoachMatch } from '@/sections/CoachMatch';
import { MatchQuizPractice } from '@/sections/MatchQuizPractice';
import type { MatchQuizKind } from '@/sections/MatchQuizPractice';
import { MemoryReplayPractice } from '@/sections/MemoryReplay';
import type { QuizTier } from '@/domain/quiz';

type Tab = 'home' | 'training' | 'progress' | 'cheatsheet';
type SubPage =
  | { type: 'daily' }
  | { type: 'arrange'; levelKey: string }
  | { type: 'randomArrange'; tier: QuizTier }
  | { type: 'memory'; levelKey: string }
  | { type: 'decision'; levelKey: string }
  | { type: 'simulation' }
  | { type: 'match' }
  | { type: 'matchQuiz'; kind: MatchQuizKind }
  | { type: 'memoryReplay' }
  | null;

export default function App() {
  const [tab, setTab] = useState<Tab>('home');
  const [subPage, setSubPage] = useState<SubPage>(null);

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
        case 'decision':
          return <DecisionMode levelKey={subPage.levelKey} onBack={() => setSubPage(null)} />;
        case 'simulation':
          return <CoachTablePractice onBack={() => setSubPage(null)} />;
        case 'match':
          return <CoachMatch onBack={() => setSubPage(null)} />;
        case 'matchQuiz':
          return <MatchQuizPractice key={subPage.kind} kind={subPage.kind} onBack={() => setSubPage(null)} />;
        case 'memoryReplay':
          return <MemoryReplayPractice onBack={() => setSubPage(null)} />;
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
            onDecision={(key) => setSubPage({ type: 'decision', levelKey: key })}
            onSimulation={() => setSubPage({ type: 'simulation' })}
            onMatch={() => setSubPage({ type: 'match' })}
            onMatchQuiz={(kind) => setSubPage({ type: 'matchQuiz', kind })}
            onMemoryReplay={() => setSubPage({ type: 'memoryReplay' })}
          />
        );
      case 'progress':
        return <ProgressPage />;
      case 'cheatsheet':
        return <CheatsheetPage />;
    }
  };

  return (
    <div className="min-h-screen bg-[#0f2818] text-white flex flex-col max-w-md mx-auto shadow-2xl">
      <header className="bg-[#164d2b] border-b border-[#1f5e36] px-4 py-3 flex items-center justify-between sticky top-0 z-20" style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}>
        <h1 className="text-lg font-bold tracking-wide">掼蛋训练器</h1>
      </header>

      <main className="flex-1 overflow-y-auto p-4 pb-24" style={{ paddingBottom: 'calc(6rem + env(safe-area-inset-bottom))' }}>
        {renderContent()}
      </main>

      {!subPage && (
        <nav aria-label="主要导航" className="fixed bottom-0 left-0 right-0 bg-[#164d2b] border-t border-[#1f5e36] max-w-md mx-auto" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
          <div className="flex justify-around items-center h-16">
            <NavButton icon={<Home className="w-5 h-5" />} label="首页" active={tab === 'home'} onClick={() => setTab('home')} />
            <NavButton icon={<Dices className="w-5 h-5" />} label="训练" active={tab === 'training'} onClick={() => setTab('training')} />
            <NavButton icon={<Trophy className="w-5 h-5" />} label="进度" active={tab === 'progress'} onClick={() => setTab('progress')} />
            <NavButton icon={<BookOpen className="w-5 h-5" />} label="速查" active={tab === 'cheatsheet'} onClick={() => setTab('cheatsheet')} />
          </div>
        </nav>
      )}
    </div>
  );
}

function NavButton({ icon, label, active, onClick }: { icon: React.ReactNode; label: string; active: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-current={active ? 'page' : undefined} onClick={onClick} className={`flex min-h-11 min-w-11 flex-col items-center gap-0.5 px-3 py-1 rounded-lg transition-colors ${active ? 'text-yellow-400' : 'text-gray-400'}`}>
      {icon}
      <span className="text-[11px]">{label}</span>
    </button>
  );
}
