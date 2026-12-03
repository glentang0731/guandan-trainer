import type { Card } from './guandan';
import type { HandPattern } from '@/domain/guandanRules';

export type PlayerPosition = 'self' | 'teammate' | 'enemy1' | 'enemy2';

export interface SimPlayer {
  position: PlayerPosition;
  name: string;
  cards: Card[];
  cardCount: number;
  isOut: boolean; // 是否已出完
  finishOrder: number; // 0=未出完, 1=头游, 2=二游...
}

export type TablePhase = 'dealing' | 'playing' | 'roundEnd' | 'gameOver';

export interface TableState {
  phase: TablePhase;
  rulesetId: string;
  currentPlayer: PlayerPosition;
  lastHand: { cards: Card[]; player: PlayerPosition; type: string; pattern?: HandPattern } | null;
  lastValidPlayer: PlayerPosition | null; // 最后有效出牌者
  roundStarter: PlayerPosition; // 本轮领出者
  passCount: number; // 本轮连续pass次数
  level: string; // 当前打几
}

export interface GameState {
  players: Record<PlayerPosition, SimPlayer>;
  table: TableState;
  history: { player: PlayerPosition; action: 'play' | 'pass'; cards?: Card[]; pattern?: HandPattern }[];
  selfIndex: number; // 0-3, self is always at index 0 for display
}

/** 出牌顺序是 你 → 下家 → 队友 → 上家；下家和上家是对手。 */
export const POSITION_NAMES: Record<PlayerPosition, string> = {
  self: '你',
  teammate: '队友',
  enemy1: '下家',
  enemy2: '上家',
};

export const POSITION_ORDER: PlayerPosition[] = ['self', 'enemy1', 'teammate', 'enemy2'];
