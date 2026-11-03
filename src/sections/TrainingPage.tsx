import { useState } from 'react';
import { Layers, Brain, Swords, ArrowRight, Lock, CheckCircle2, Star, Gamepad2 } from 'lucide-react';
import { getAllLevelConfigs, loadProgress } from '@/lib/storage';
import type { ProblemType } from '@/types/guandan';
import { QUESTION_BANK_STATUS } from '@/data/questionBankStatus';

interface TrainingPageProps {
  onArrange: (levelKey: string) => void;
  onMemory: (levelKey: string) => void;
  onDecision: (levelKey: string) => void;
  onSimulation: () => void;
}

export function TrainingPage({ onArrange, onMemory, onDecision, onSimulation }: TrainingPageProps) {
  const [activeTab, setActiveTab] = useState<ProblemType>('arrange');
  const progress = loadProgress();

  const levels = getAllLevelConfigs().filter(l => l.type === activeTab);

  const icons = {
    arrange: <Layers className="w-5 h-5" />,
    memory: <Brain className="w-5 h-5" />,
    decision: <Swords className="w-5 h-5" />,
  };

  const colors = {
    arrange: { bg: 'bg-yellow-500/20', text: 'text-yellow-400', bar: 'bg-yellow-500', btn: 'bg-yellow-500 text-black' },
    memory: { bg: 'bg-blue-500/20', text: 'text-blue-400', bar: 'bg-blue-500', btn: 'bg-blue-500 text-white' },
    decision: { bg: 'bg-red-500/20', text: 'text-red-400', bar: 'bg-red-500', btn: 'bg-red-500 text-white' },
  };

  return (
      <div className="space-y-4">
      <h2 className="text-xl font-bold text-white mb-1">训练中心</h2>
      <p className="text-sm text-gray-400 mb-4">理牌：完成不多于参考上限的合法分组后通过；记牌：每题通过一次解锁下一关，连续答对三次标记为掌握。</p>
      <p className="text-xs leading-relaxed text-gray-500">理牌和记牌均使用 V2 重做题，题面、参考分组/答案与解释经过规则或数据校验。旧题成绩保留在历史统计中，不抵扣新版题目的通过要求；理牌只按已复核参考手数上限评分，尚未由自动求解器证明为全局最少手数。</p>

      {/* Simulation Mode Card */}
      <button
        onClick={onSimulation}
        type="button"
        className="mb-4 flex w-full items-center gap-4 rounded-2xl border border-purple-500/30 bg-gradient-to-r from-purple-500/20 to-transparent p-5 text-left transition-transform active:scale-[0.98] hover:brightness-110"
      >
        <div className="bg-white/10 p-3 rounded-xl shrink-0">
          <Gamepad2 className="w-7 h-7 text-purple-400" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <h3 className="text-lg font-bold text-white">模拟对局</h3>
            <span className="rounded-full border border-purple-500/20 bg-purple-500/20 px-2 py-0.5 text-[10px] text-purple-300">暂不开放</span>
          </div>
          <p className="text-sm text-gray-400">核心动作校验已开发，逢人配选择和 AI 训练策略尚未完成</p>
        </div>
        <ArrowRight className="w-5 h-5 text-gray-500 shrink-0" />
      </button>

      {/* Mode tabs */}
      <div className="flex gap-2">
        {(['arrange', 'memory', 'decision'] as ProblemType[]).map(type => (
          <div key={type} className="min-w-0 flex-1">
            <button
              type="button"
              disabled={!QUESTION_BANK_STATUS[type].enabled}
              aria-disabled={!QUESTION_BANK_STATUS[type].enabled}
              title={QUESTION_BANK_STATUS[type].reason || undefined}
              onClick={() => QUESTION_BANK_STATUS[type].enabled && setActiveTab(type)}
              className={`flex min-h-11 w-full items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-bold transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
                activeTab === type ? colors[type].bg + ' ' + colors[type].text + ' ring-1 ring-white/20' : 'bg-white/5 text-gray-400'
              }`}
            >
              {icons[type]}
              {type === 'arrange' ? '理牌' : type === 'memory' ? '记牌' : '决策'}
            </button>
            {!QUESTION_BANK_STATUS[type].enabled && <p className="mt-1 text-center text-[10px] text-gray-500">{QUESTION_BANK_STATUS[type].label}</p>}
          </div>
        ))}
      </div>

      {/* Levels */}
      <div className="space-y-3">
        {levels.map(level => {
          const key = level.id;
          const status = progress.levels[key]?.status || 'locked';
          const passed = progress.levels[key]?.passedCount || 0;
          const mastered = progress.levels[key]?.masteredCount || 0;
          const total = level.problemIds.length;
          const isLocked = status === 'locked';
          const isMastered = status === 'mastered';

          return (
            <div
              key={key}
              className={`rounded-2xl p-4 border transition-all ${
                isLocked
                  ? 'bg-white/5 border-white/5 opacity-60'
                  : isMastered
                  ? 'bg-green-900/20 border-green-500/30'
                  : 'bg-[#1a3d26] border-[#2a6b40]/50'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-3">
                  <div className={`p-2 rounded-lg ${isLocked ? 'bg-gray-700' : colors[level.type].bg}`}>
                    {isLocked ? <Lock className="w-5 h-5 text-gray-400" /> : isMastered ? <CheckCircle2 className="w-5 h-5 text-green-400" /> : icons[level.type]}
                  </div>
                  <div>
                    <h3 className={`font-bold ${isLocked ? 'text-gray-500' : 'text-white'}`}>
                      第{level.stage}关 · {level.title}
                    </h3>
                    <p className="text-xs text-gray-400">{level.description}</p>
                  </div>
                </div>
                {isMastered && <Star className="w-5 h-5 text-yellow-400 fill-yellow-400" />}
              </div>

              <div className="flex items-center gap-3 mt-3">
                <div className="flex-1">
                  <div className="flex justify-between text-xs text-gray-400 mb-1">
                    <span>{passed}/{total} 通过 · {mastered}/{total} 掌握</span>
                    <span>{isMastered ? '已毕业' : isLocked ? '未解锁' : '进行中'}</span>
                  </div>
                  <div className="h-2 bg-[#0f2818] rounded-full overflow-hidden">
                    <div className={`h-full ${isMastered ? 'bg-green-500' : colors[level.type].bar} rounded-full transition-all`} style={{ width: `${(passed / Math.max(total, 1)) * 100}%` }} />
                  </div>
                </div>
                {!isLocked && (
                  <button
                    onClick={() => {
                      if (level.type === 'arrange') onArrange(key);
                      else if (level.type === 'memory') onMemory(key);
                      else onDecision(key);
                    }}
                    className={`shrink-0 px-4 py-2 rounded-xl text-sm font-bold ${colors[level.type].btn} flex items-center gap-1`}
                  >
                    开始
                    <ArrowRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
