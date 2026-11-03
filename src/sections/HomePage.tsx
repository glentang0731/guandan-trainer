import { useState } from 'react';
import { Flame, Target, Zap, ArrowRight } from 'lucide-react';
import { loadStats, getAccuracy } from '@/lib/storage';

interface HomePageProps {
  onStartTraining: () => void;
}

export function HomePage({ onStartTraining }: HomePageProps) {
  const [stats] = useState(loadStats);

  const accuracy = stats ? getAccuracy(stats) : 0;
  const today = new Date().toISOString().slice(0, 10);
  const todayCount = stats?.history.filter(h => new Date(h.timestamp).toISOString().slice(0, 10) === today).length ?? 0;

  return (
    <div className="space-y-5">
      {/* Hero */}
      <div className="bg-gradient-to-br from-[#1a5c33] to-[#0f2818] rounded-2xl p-5 border border-[#2a6b40]">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="text-xl font-bold text-white">今日训练</h2>
            <p className="text-sm text-gray-300 mt-1">每天练一点，先把基础打扎实</p>
          </div>
          <div className="bg-yellow-500/20 p-3 rounded-full">
            <Flame className="w-8 h-8 text-yellow-400" />
          </div>
        </div>
        <div className="flex gap-4 mt-4">
          <div className="bg-[#0f2818]/60 rounded-xl px-4 py-2 flex-1 text-center">
            <div className="text-2xl font-bold text-yellow-400">{stats?.streakDays ?? 0}</div>
            <div className="text-xs text-gray-400">连续天数</div>
          </div>
          <div className="bg-[#0f2818]/60 rounded-xl px-4 py-2 flex-1 text-center">
            <div className="text-2xl font-bold text-white">{todayCount}</div>
            <div className="text-xs text-gray-400">今日做题</div>
          </div>
          <div className="bg-[#0f2818]/60 rounded-xl px-4 py-2 flex-1 text-center">
            <div className="text-2xl font-bold text-green-400">{accuracy}%</div>
            <div className="text-xs text-gray-400">总正确率</div>
          </div>
        </div>
        <button
          onClick={onStartTraining}
          className="w-full mt-4 bg-yellow-500 hover:bg-yellow-400 text-black font-bold py-3 rounded-xl flex items-center justify-center gap-2 transition-colors"
        >
          <Zap className="w-5 h-5" />
          开始训练
          <ArrowRight className="w-5 h-5" />
        </button>
      </div>

      {/* Quick Tips */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-gray-400 uppercase tracking-wider">今日口诀</h3>
        <div className="bg-[#1a3d26] rounded-xl p-4 border border-[#2a6b40]/50">
          <div className="flex items-start gap-3">
            <Target className="w-5 h-5 text-yellow-400 mt-0.5 shrink-0" />
            <div>
              <p className="text-white font-medium">先看出牌权，再看各家剩牌</p>
              <p className="text-sm text-gray-400 mt-1">剩牌张数只是线索，不能直接证明队友手里一定是对子。</p>
            </div>
          </div>
        </div>
        <div className="bg-[#1a3d26] rounded-xl p-4 border border-[#2a6b40]/50">
          <div className="flex items-start gap-3">
            <Target className="w-5 h-5 text-yellow-400 mt-0.5 shrink-0" />
            <div>
              <p className="text-white font-medium">配牌怎么用，要看整手牌</p>
              <p className="text-sm text-gray-400 mt-1">比较拆分后的单张、对子和可衔接组合，不机械地追求炸弹。</p>
            </div>
          </div>
        </div>
      </div>

      {/* Progress preview */}
      {stats && stats.totalAttempts > 0 && (
        <div className="bg-[#1a3d26] rounded-xl p-4 border border-[#2a6b40]/50">
          <h3 className="text-sm font-bold text-gray-400 mb-3">各模块表现</h3>
          <div className="space-y-3">
            <SkillBar label="理牌工坊" total={stats.arrangeStats.total} correct={stats.arrangeStats.correct} color="bg-yellow-500" />
            <SkillBar label="记牌特训" total={stats.memoryStats.total} correct={stats.memoryStats.correct} color="bg-blue-500" />
            <SkillBar label="残局决策" total={stats.decisionStats.total} correct={stats.decisionStats.correct} color="bg-red-500" />
          </div>
        </div>
      )}
    </div>
  );
}

function SkillBar({ label, total, correct, color }: { label: string; total: number; correct: number; color: string }) {
  const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
  return (
    <div>
      <div className="flex justify-between text-sm mb-1">
        <span className="text-gray-300">{label}</span>
        <span className="text-gray-400">{correct}/{total} ({pct}%)</span>
      </div>
      <div className="h-2 bg-[#0f2818] rounded-full overflow-hidden">
        <div className={`h-full ${color} rounded-full transition-all`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
