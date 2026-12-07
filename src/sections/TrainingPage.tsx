import { useState } from 'react';
import { Layers, Brain, Swords, ArrowRight, Lock, CheckCircle2, Star, Gamepad2, ListChecks } from 'lucide-react';
import { getAllLevelConfigs, loadProgress, loadTraining } from '@/lib/storage';
import { tierFor } from '@/lib/dailyTraining';
import { ARRANGE_WILDS } from '@/domain/arrangeDeal';
import { peekActiveMatch } from '@/domain/matchTable';
import { QUIZ_KIND_NAMES, QUIZ_TIERS, TIER_NAMES } from '@/domain/quiz';
import type { QuizTier } from '@/domain/quiz';
import type { ProblemType } from '@/types/guandan';
import { QUESTION_BANK_STATUS } from '@/data/questionBankStatus';

interface TrainingPageProps {
  onArrange: (levelKey: string) => void;
  onRandomArrange: (tier: QuizTier) => void;
  onMemory: (levelKey: string) => void;
  onDecision: (levelKey: string) => void;
  onSimulation: () => void;
  onMatch: () => void;
  onMatchQuiz: (kind: 'tribute' | 'upgrade') => void;
  onMemoryReplay: () => void;
}

export function TrainingPage({ onArrange, onRandomArrange, onMemory, onDecision, onSimulation, onMatch, onMatchQuiz, onMemoryReplay }: TrainingPageProps) {
  const [activeTab, setActiveTab] = useState<ProblemType>('arrange');
  const progress = loadProgress();
  const training = loadTraining();
  const recommended = tierFor(training.abilities.arrange);
  const hasSavedTable = !!training.tables.free;
  const tableStats = training.tableStats;
  const match = peekActiveMatch(training.match);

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
      <p className="text-sm text-gray-400 mb-4">每关的题都通过一次就解锁下一关；同一题连续答对三次算掌握。</p>

      {/* Coach table */}
      <div className="mb-4 space-y-3 rounded-2xl border border-purple-500/30 bg-gradient-to-r from-purple-500/20 to-transparent p-4">
        <div className="flex items-center gap-3">
          <div className="shrink-0 rounded-xl bg-white/10 p-3">
            <Gamepad2 className="h-7 w-7 text-purple-400" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-lg font-bold text-white">教练牌桌</h3>
            <p className="text-sm text-gray-400">和三个基础水平的电脑玩家打：不限时，可看能出什么、要提示，打完复盘{tableStats.games > 0 ? ` · 已打 ${tableStats.games} 副，头游 ${tableStats.wins} 副` : ''}</p>
          </div>
        </div>
        <button type="button" onClick={onMatch}
          className="flex min-h-14 w-full items-center gap-2 rounded-xl bg-purple-500 px-3 py-2 text-left text-white transition-transform active:scale-[0.98]">
          <span className="min-w-0 flex-1">
            <b className="block">{match ? '接着打整局' : '打整局'}</b>
            <span className="block text-xs text-purple-100">
              {match ? `第 ${match.dealNumber} 副 · 你们队 ${match.levels.us} 级，对手 ${match.levels.them} 级` : '从 2 打到过 A：进贡、还贡、升级都按规则来'}
            </span>
          </span>
          <ArrowRight className="h-5 w-5 shrink-0" />
        </button>
        <button type="button" onClick={onSimulation}
          className="flex min-h-11 w-full items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-left text-white transition-transform active:scale-[0.98]">
          <span className="min-w-0 flex-1">
            <b className="block text-sm">{hasSavedTable ? '接着打那一副' : '只打一副'}</b>
            <span className="block text-xs text-gray-300">随机级牌，不进贡，适合时间少的时候</span>
          </span>
          <ArrowRight className="h-5 w-5 shrink-0 text-gray-400" />
        </button>
      </div>

      <div className="space-y-2 rounded-2xl border border-emerald-500/30 bg-emerald-900/10 p-4">
        <div className="flex items-center gap-2">
          <ListChecks className="h-5 w-5 text-emerald-300" />
          <h3 className="font-bold text-white">整局流程题</h3>
        </div>
        <p className="text-xs text-gray-400">谁向谁进贡、还什么牌、抗不抗贡、升几级、算不算过 A。没学过的先上一节短课。</p>
        <div className="grid grid-cols-2 gap-2">
          {(['tribute', 'upgrade'] as const).map((kind) => (
            <button key={kind} type="button" onClick={() => onMatchQuiz(kind)}
              className="min-h-14 rounded-xl bg-white/10 px-2 py-2 text-sm font-bold text-white">
              {QUIZ_KIND_NAMES[kind]}
              <span className="block text-[11px] font-normal text-gray-300">
                {training.lessonsDone.includes(kind) ? `难度：${TIER_NAMES[tierFor(training.abilities[kind])]}` : '先上短课'}
              </span>
            </button>
          ))}
        </div>
      </div>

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

      {activeTab === 'arrange' && (
        <div className="space-y-3 rounded-2xl border border-yellow-500/30 bg-yellow-900/10 p-4">
          <div>
            <h3 className="font-bold text-white">随机理牌</h3>
            <p className="text-xs text-gray-400">每次发一手新的 27 张，交卷后和最少手数比较。下面固定关卡是入门题。</p>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {QUIZ_TIERS.map((tier) => (
              <button key={tier} type="button" onClick={() => onRandomArrange(tier)}
                className={`min-h-14 rounded-xl px-2 py-2 text-sm font-bold ${tier === recommended ? 'bg-yellow-500 text-black' : 'bg-white/10 text-white'}`}>
                {TIER_NAMES[tier]}
                <span className="block text-[11px] font-normal">{ARRANGE_WILDS[tier] === 0 ? '没有配' : `${ARRANGE_WILDS[tier]} 张配`}{tier === recommended ? ' · 推荐' : ''}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'memory' && (
        <button type="button" onClick={onMemoryReplay}
          className="flex min-h-14 w-full items-center gap-2 rounded-2xl border border-blue-500/30 bg-blue-900/10 p-4 text-left">
          <span className="min-w-0 flex-1">
            <b className="block text-white">看回放答题</b>
            <span className="block text-xs text-gray-400">电脑打一段，看完问你大王、级牌还剩多少，出过几个炸弹。每次都是新的一副，难度：{TIER_NAMES[tierFor(training.abilities.memory)]}。下面固定关卡是入门题。</span>
          </span>
          <ArrowRight className="h-5 w-5 shrink-0 text-blue-300" />
        </button>
      )}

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
