import { useState, useEffect } from 'react';
import { Trophy, TrendingUp, Calendar, Target, RotateCcw } from 'lucide-react';
import { loadStats, getAccuracy, getWeeklyHistory } from '@/lib/storage';
import type { UserStats } from '@/types/guandan';

export function ProgressPage() {
  const [stats, setStats] = useState<UserStats | null>(null);

  useEffect(() => {
    setStats(loadStats());
  }, []);

  if (!stats || stats.totalAttempts === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-gray-400">
        <Trophy className="w-12 h-12 mb-4 opacity-30" />
        <p className="text-sm">还没有训练记录</p>
        <p className="text-xs mt-2">去训练中心做几道题吧</p>
      </div>
    );
  }

  const weekly = getWeeklyHistory(stats);
  const maxDay = Math.max(...weekly.map(d => d.total), 1);

  return (
    <div className="space-y-5">
      <h2 className="text-xl font-bold text-white">训练进度</h2>

      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-3">
        <StatCard icon={<Target className="w-5 h-5 text-yellow-400" />} label="总题数" value={stats.totalAttempts} />
        <StatCard icon={<TrendingUp className="w-5 h-5 text-green-400" />} label="正确率" value={`${getAccuracy(stats)}%`} />
        <StatCard icon={<Calendar className="w-5 h-5 text-blue-400" />} label="连续天数" value={stats.streakDays} />
        <StatCard icon={<Trophy className="w-5 h-5 text-purple-400" />} label="正确题数" value={stats.correctAttempts} />
      </div>

      {/* Weekly chart */}
      <div className="bg-[#1a3d26] rounded-2xl p-4 border border-[#2a6b40]/50">
        <h3 className="text-sm font-bold text-gray-300 mb-4">近7天训练量</h3>
        <div className="flex items-end justify-between h-32 gap-2">
          {weekly.map((day, i) => (
            <div key={i} className="flex-1 flex flex-col items-center gap-1">
              <div className="text-[10px] text-gray-500">{day.correct}/{day.total}</div>
              <div className="w-full bg-[#0f2818] rounded-t-md relative" style={{ height: `${Math.max((day.total / maxDay) * 100, 4)}%` }}>
                {day.total > 0 && (
                  <div
                    className="absolute bottom-0 left-0 right-0 bg-yellow-500/70 rounded-t-md"
                    style={{ height: `${day.total > 0 ? (day.correct / day.total) * 100 : 0}%` }}
                  />
                )}
              </div>
              <div className="text-[10px] text-gray-500">{day.date}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Module breakdown */}
      <div className="bg-[#1a3d26] rounded-2xl p-4 border border-[#2a6b40]/50">
        <h3 className="text-sm font-bold text-gray-300 mb-3">各模块详情</h3>
        <div className="space-y-4">
          <ModuleRow
            label="理牌工坊"
            total={stats.arrangeStats.total}
            correct={stats.arrangeStats.correct}
            color="bg-yellow-500"
          />
          <ModuleRow
            label="记牌特训"
            total={stats.memoryStats.total}
            correct={stats.memoryStats.correct}
            color="bg-blue-500"
          />
          <ModuleRow
            label="残局决策"
            total={stats.decisionStats.total}
            correct={stats.decisionStats.correct}
            color="bg-red-500"
          />
        </div>
      </div>

      {/* Recent history */}
      <div className="bg-[#1a3d26] rounded-2xl p-4 border border-[#2a6b40]/50">
        <h3 className="text-sm font-bold text-gray-300 mb-3">最近记录</h3>
        <div className="space-y-2 max-h-48 overflow-y-auto">
          {stats.history.slice(0, 20).map((h, i) => (
            <div key={i} className="flex items-center justify-between text-xs py-2 border-b border-white/5 last:border-0">
              <div className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${h.correct ? 'bg-green-400' : 'bg-red-400'}`} />
                <span className="text-gray-300">
                  {h.type === 'arrange' ? '理牌' : h.type === 'memory' ? '记牌' : '决策'}
                </span>
              </div>
              <span className="text-gray-500">
                {new Date(h.timestamp).toLocaleDateString()} {new Date(h.timestamp).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}
              </span>
            </div>
          ))}
        </div>
      </div>

      <button
        onClick={() => { if (confirm('确定清空所有训练数据？')) { localStorage.removeItem('guandan_stats_v1'); setStats(null); } }}
        className="w-full py-3 rounded-xl bg-white/5 text-gray-400 text-sm flex items-center justify-center gap-2 hover:bg-white/10"
      >
        <RotateCcw className="w-4 h-4" />
        重置数据
      </button>
    </div>
  );
}

function StatCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: string | number }) {
  return (
    <div className="bg-[#1a3d26] rounded-xl p-4 border border-[#2a6b40]/30 flex items-center gap-3">
      <div className="bg-white/10 p-2 rounded-lg">{icon}</div>
      <div>
        <div className="text-lg font-bold text-white">{value}</div>
        <div className="text-xs text-gray-400">{label}</div>
      </div>
    </div>
  );
}

function ModuleRow({ label, total, correct, color }: { label: string; total: number; correct: number; color: string }) {
  const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
  return (
    <div>
      <div className="flex justify-between text-sm mb-1.5">
        <span className="text-gray-300">{label}</span>
        <span className="text-gray-400">{correct}/{total} ({pct}%)</span>
      </div>
      <div className="h-2.5 bg-[#0f2818] rounded-full overflow-hidden">
        <div className={`h-full ${color} rounded-full`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
