import { useState } from 'react';
import { Home, Dices, Trophy, BookOpen } from 'lucide-react';
import { HomePage } from '@/sections/HomePage';
import { TrainingPage } from '@/sections/TrainingPage';
import { ProgressPage } from '@/sections/ProgressPage';
import { CheatsheetPage } from '@/sections/CheatsheetPage';
import { ArrangeMode } from '@/sections/ArrangeMode';
import { MemoryMode } from '@/sections/MemoryMode';
import { DecisionMode } from '@/sections/DecisionMode';

type Tab = 'home' | 'training' | 'progress' | 'cheatsheet';
type SubPage =
  | { type: 'arrange'; levelKey: string }
  | { type: 'memory'; levelKey: string }
  | { type: 'decision'; levelKey: string }
  | { type: 'simulation' }
  | null;

export default function App() {
  const [tab, setTab] = useState<Tab>('home');
  const [subPage, setSubPage] = useState<SubPage>(null);

  const renderContent = () => {
    if (subPage) {
      switch (subPage.type) {
        case 'arrange':
          return <ArrangeMode levelKey={subPage.levelKey} onBack={() => setSubPage(null)} />;
        case 'memory':
          return <MemoryMode levelKey={subPage.levelKey} onBack={() => setSubPage(null)} />;
        case 'decision':
          return <DecisionMode levelKey={subPage.levelKey} onBack={() => setSubPage(null)} />;
        case 'simulation':
          return (
            <section className="space-y-4 rounded-xl bg-[#1a3d26] p-4">
              <h2 className="text-lg font-bold">牌桌训练准备中</h2>
              <p className="text-sm leading-relaxed text-gray-300">桌面规则和核心状态机已完成首轮测试，但逢人配声明、牌型选择和 AI 合法行动尚未完整接入；牌桌暂不开放，避免把未完成的局面当作实战训练。</p>
              <button type="button" className="min-h-11 rounded-lg bg-white/10 px-4" onClick={() => setSubPage(null)}>返回训练中心</button>
            </section>
          );
      }
    }
    switch (tab) {
      case 'home':
        return <HomePage onStartTraining={() => setTab('training')} />;
      case 'training':
        return (
          <TrainingPage
            onArrange={(key) => setSubPage({ type: 'arrange', levelKey: key })}
            onMemory={(key) => setSubPage({ type: 'memory', levelKey: key })}
            onDecision={(key) => setSubPage({ type: 'decision', levelKey: key })}
            onSimulation={() => setSubPage({ type: 'simulation' })}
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
        <span className="rounded bg-yellow-400/10 px-2 py-1 text-xs text-yellow-300">开发版</span>
      </header>

      <main className="flex-1 overflow-y-auto p-4 pb-24" style={{ paddingBottom: 'calc(6rem + env(safe-area-inset-bottom))' }}>
        <p role="note" className="mb-4 rounded-lg border border-yellow-500/30 bg-yellow-900/20 p-3 text-xs leading-relaxed text-yellow-200">
          当前是开发版，理牌与记牌已开放规则/数据核验通过的新题；理牌参考手数尚未被自动求解器证明为全局最少。决策题和模拟牌桌仍在开发。训练进度仅保存在当前浏览器，旧题成绩不抵扣新版题目进度。
        </p>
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
