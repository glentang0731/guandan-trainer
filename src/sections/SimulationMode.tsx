import { useState, useEffect } from 'react';
import { ArrowLeft, Play, SkipForward, RotateCcw, Trophy, Users } from 'lucide-react';
import { CardView } from '@/components/CardView';
import { CardTable } from '@/components/CardTable';
import { createGame, aiPlay, tryApplyAction, getGameResult } from '@/lib/simulationEngine';
import type { GameState, SimPlayer } from '@/types/simulation';
import { POSITION_NAMES } from '@/types/simulation';

interface SimulationModeProps {
  onBack: () => void;
}

export function SimulationMode({ onBack }: SimulationModeProps) {
  const [game, setGame] = useState<GameState>(() => createGame('5'));
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [message, setMessage] = useState<string>('游戏开始！你是头家，先出牌。');
  const [isThinking, setIsThinking] = useState(false);

  const reset = () => {
    setGame(createGame('5'));
    setSelectedIndices([]);
    setMessage('游戏开始！你是头家，先出牌。');
    setIsThinking(false);
  };

  // AI actions are delayed so the user can see whose turn it is; invalid moves fail closed.
  useEffect(() => {
    if (game.table.phase === 'gameOver' || game.table.currentPlayer === 'self') return;
    const pos = game.table.currentPlayer;
    let aiTimer: number | undefined;
    const queued = window.setTimeout(() => {
      setIsThinking(true);
      aiTimer = window.setTimeout(() => {
        const action = aiPlay(game, pos);
        const result = action.action === 'play'
          ? tryApplyAction(game, pos, 'play', action.cards)
          : tryApplyAction(game, pos, 'pass');

        if (result.valid) {
          setGame(result.state);
          setMessage(action.action === 'play'
            ? `${POSITION_NAMES[pos]} 出了 ${action.cards.length} 张牌`
            : `${POSITION_NAMES[pos]} 选择过牌`);
        } else {
          setMessage(`训练局已暂停：${POSITION_NAMES[pos]} 的无效动作已拦截（${result.reason}）。请重开训练局。`);
        }
        setIsThinking(false);
      }, 800);
    }, 0);
    return () => {
      window.clearTimeout(queued);
      if (aiTimer !== undefined) window.clearTimeout(aiTimer);
    };
  }, [game]);

  const selfCards = game.players.self.cards;
  const isMyTurn = game.table.currentPlayer === 'self' && game.table.phase === 'playing';
  const isLeading = !game.table.lastHand;

  const toggleCard = (idx: number) => {
    if (!isMyTurn || isThinking) return;
    setSelectedIndices(prev =>
      prev.includes(idx) ? prev.filter(i => i !== idx) : [...prev, idx]
    );
  };

  const handlePlay = () => {
    if (!isMyTurn || selectedIndices.length === 0) return;
    const cards = selectedIndices.map(i => selfCards[i]);
    const result = tryApplyAction(game, 'self', 'play', cards);
    if (!result.valid) {
      setMessage(result.reason);
      return;
    }
    setGame(result.state);
    setSelectedIndices([]);
    setMessage(`你出了 ${cards.length}张牌`);
  };

  const handlePass = () => {
    if (!isMyTurn) return;
    // Can only pass if not leading
    if (isLeading) {
      setMessage('你是领出者，必须出牌！');
      return;
    }
    const result = tryApplyAction(game, 'self', 'pass');
    if (!result.valid) {
      setMessage(result.reason);
      return;
    }
    setGame(result.state);
    setSelectedIndices([]);
    setMessage('你选择 pass');
  };

  const result = game.table.phase === 'gameOver' ? getGameResult(game) : null;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <button onClick={onBack} className="p-2 rounded-lg bg-white/10 hover:bg-white/20 transition-colors shrink-0">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h2 className="text-lg font-bold text-white">模拟对局</h2>
          <p className="text-xs text-gray-400">打 {game.table.level} · 红桃{game.table.level}为逢人配</p>
        </div>
        <button type="button" onClick={reset} className="ml-auto min-h-11 rounded-lg bg-white/10 px-3 text-xs">重开</button>
      </div>

      {/* Game Table */}
      <div className="bg-[#1a3d26] rounded-2xl p-4 border border-[#2a6b40]/50 space-y-3">
        {/* Top: Teammate */}
        <PlayerSlot player={game.players.teammate} isActive={game.table.currentPlayer === 'teammate'} />

        {/* Middle: Enemies + Table */}
        <div className="flex items-center justify-between">
          <PlayerSlot player={game.players.enemy1} isActive={game.table.currentPlayer === 'enemy1'} />

          {/* Center: Last Hand */}
          <div className="flex-1 mx-3 flex flex-col items-center">
            <div className="text-xs text-gray-500 mb-1">场上</div>
            <div className="bg-[#0f2818] rounded-xl p-3 min-h-[80px] flex items-center justify-center">
              {game.table.lastHand ? (
                <div className="flex flex-col items-center gap-1">
                  <span className="text-[10px] text-gray-400">{POSITION_NAMES[game.table.lastHand.player]} · {game.table.lastHand.type}</span>
                  <div className="flex gap-1">
                    {game.table.lastHand.cards.map((c, i) => (
                      <CardView key={i} card={c} size="sm" />
                    ))}
                  </div>
                </div>
              ) : (
                <span className="text-xs text-gray-500">等待领出</span>
              )}
            </div>
          </div>

          <PlayerSlot player={game.players.enemy2} isActive={game.table.currentPlayer === 'enemy2'} />
        </div>

        {/* Bottom: Self */}
        <PlayerSlot player={game.players.self} isActive={game.table.currentPlayer === 'self'} isSelf />
      </div>

      {/* Message */}
      <div className={`text-center text-sm py-2 rounded-lg ${isMyTurn ? 'bg-yellow-500/20 text-yellow-300' : 'bg-white/5 text-gray-400'}`}>
        {isThinking ? '对手思考中...' : message}
        {isMyTurn && !isThinking && (
          <span className="ml-2 text-xs">
            {isLeading ? '（请领出）' : '（请跟牌或pass）'}
          </span>
        )}
      </div>

      {/* Self Cards */}
      {game.table.phase !== 'gameOver' && (
        <>
          <CardTable
            cards={selfCards}
            title={`你的手牌 · 剩${selfCards.length}张`}
            onCardClick={toggleCard}
            selectedIndices={selectedIndices}
            size="sm"
          />

          {/* Actions */}
          <div className="flex gap-3">
            <button
              onClick={handlePass}
              disabled={!isMyTurn || isThinking || isLeading}
              className="flex-1 py-3 rounded-xl bg-white/10 text-white font-medium disabled:opacity-30"
            >
              <SkipForward className="w-4 h-4 inline mr-1" />
              Pass
            </button>
            <button
              onClick={handlePlay}
              disabled={!isMyTurn || isThinking || selectedIndices.length === 0}
              className="flex-1 py-3 rounded-xl bg-yellow-500 text-black font-bold disabled:opacity-40"
            >
              <Play className="w-4 h-4 inline mr-1" />
              出牌
            </button>
          </div>
        </>
      )}

      {/* Game Over */}
      {result && (
        <div className="bg-gradient-to-br from-yellow-900/30 to-green-900/30 rounded-2xl p-5 border border-yellow-500/30 text-center space-y-3">
          <Trophy className="w-10 h-10 text-yellow-400 mx-auto" />
          <h3 className="text-xl font-bold text-yellow-400">{result.winner}</h3>
          <p className="text-lg text-white font-medium">{result.teamScore}</p>
          <p className="text-xs text-gray-400">{result.details}</p>
          <button onClick={reset} className="w-full py-3 rounded-xl bg-white/10 text-white font-medium flex items-center justify-center gap-2">
            <RotateCcw className="w-4 h-4" />
            再来一局
          </button>
        </div>
      )}

      {/* Rules hint */}
      <div className="bg-[#1a3d26] rounded-xl p-4 border border-[#2a6b40]/30">
        <div className="flex items-center gap-2 mb-2">
          <Users className="w-4 h-4 text-blue-400" />
          <span className="text-sm font-bold text-blue-400">模拟局说明</span>
        </div>
        <ul className="text-xs text-gray-400 space-y-1 list-disc list-inside">
          <li>开发调试页面尚未向训练用户开放。</li>
          <li>AI 暂仅处理单张；其他牌型的合法行动生成尚待完成。</li>
          <li>AI 自动轮转，用户无倒计时；非法动作不改变局面。</li>
          <li>故障局面会暂停；可点击“重开”重新发牌。</li>
        </ul>
      </div>
    </div>
  );
}

interface PlayerSlotProps {
  player: SimPlayer;
  isActive: boolean;
  isSelf?: boolean;
}

function PlayerSlot({ player, isActive, isSelf }: PlayerSlotProps) {
  return (
    <div className={`flex items-center gap-2 p-2 rounded-xl ${isActive ? 'bg-yellow-500/20 ring-1 ring-yellow-500/50' : 'bg-white/5'} ${isSelf ? 'justify-center' : ''}`}>
      <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${isActive ? 'bg-yellow-500 text-black' : 'bg-white/10 text-gray-400'}`}>
        {player.isOut ? (
          <span className="text-[10px]">{player.finishOrder}</span>
        ) : (
          <span>{player.cardCount}</span>
        )}
      </div>
      <div>
        <div className={`text-sm font-bold ${isSelf ? 'text-yellow-400' : 'text-white'}`}>{player.name}</div>
        {player.isOut && <div className="text-[10px] text-green-400">已出完</div>}
      </div>
    </div>
  );
}
