import type { Card, GameLevel } from '@/types/guandan';
import type { GameState, PlayerPosition, SimPlayer, TableState } from '@/types/simulation';
import { POSITION_ORDER } from '@/types/simulation';

// Create a full deck of 108 cards
function createDeck(): Card[] {
  const ranks = ['3','4','5','6','7','8','9','10','J','Q','K','A','2'];
  const suits: Array<'hearts'|'spades'|'diamonds'|'clubs'> = ['hearts','spades','diamonds','clubs'];
  const deck: Card[] = [];

  // Two copies of each rank-suit combination
  for (let d = 0; d < 2; d++) {
    for (const r of ranks) {
      for (const s of suits) {
        deck.push({ rank: r, suit: s });
      }
    }
  }

  // Four jokers
  deck.push({ rank: 'JK', suit: null });
  deck.push({ rank: 'JK', suit: null });
  deck.push({ rank: 'jk', suit: null });
  deck.push({ rank: 'jk', suit: null });

  return deck;
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function dealCards(level: GameLevel): Record<PlayerPosition, Card[]> {
  const deck = shuffle(createDeck());

  // Mark wild card
  const wildSuit: 'hearts' = 'hearts';
  deck.forEach(c => {
    if (c.rank === level && c.suit === wildSuit) {
      c.isWild = true;
    }
  });

  return {
    self: deck.slice(0, 27),
    enemy1: deck.slice(27, 54),
    teammate: deck.slice(54, 81),
    enemy2: deck.slice(81, 108),
  };
}

export function createGame(level: GameLevel): GameState {
  const hands = dealCards(level);

  const players: Record<PlayerPosition, SimPlayer> = {
    self: { position: 'self', name: '你', cards: hands.self, cardCount: 27, isOut: false, finishOrder: 0 },
    teammate: { position: 'teammate', name: '队友', cards: hands.teammate, cardCount: 27, isOut: false, finishOrder: 0 },
    enemy1: { position: 'enemy1', name: '敌方A', cards: hands.enemy1, cardCount: 27, isOut: false, finishOrder: 0 },
    enemy2: { position: 'enemy2', name: '敌方B', cards: hands.enemy2, cardCount: 27, isOut: false, finishOrder: 0 },
  };

  const table: TableState = {
    phase: 'playing',
    currentPlayer: 'self',
    lastHand: null,
    lastValidPlayer: null,
    roundStarter: 'self',
    passCount: 0,
    level,
  };

  return {
    players,
    table,
    history: [],
    selfIndex: 0,
  };
}

export function getNextPlayer(current: PlayerPosition): PlayerPosition {
  const idx = POSITION_ORDER.indexOf(current);
  return POSITION_ORDER[(idx + 1) % 4];
}

// Simple AI: try to play the smallest valid hand, or pass
export function aiPlay(state: GameState, playerPos: PlayerPosition): { action: 'play'; cards: Card[] } | { action: 'pass' } {
  const player = state.players[playerPos];
  const { lastHand } = state.table;

  if (player.isOut) return { action: 'pass' };

  const isLeading = !lastHand || lastHand.player === playerPos || state.table.passCount >= 3;

  if (isLeading) {
    // Lead with smallest single card
    const sorted = [...player.cards].sort((a, b) => compareCards(a, b, state.table.level));
    return { action: 'play', cards: [sorted[0]] };
  }

  // Must follow: find smallest card that beats lastHand
  const lastCards = lastHand.cards;
  const candidate = findSmallestBeatingCard(player.cards, lastCards, state.table.level);

  if (candidate) {
    return { action: 'play', cards: [candidate] };
  }

  return { action: 'pass' };
}

function compareCards(a: Card, b: Card, _level: string): number {
  const rankOrder = ['3','4','5','6','7','8','9','10','J','Q','K','A','2'];
  const aVal = a.rank === 'JK' ? 100 : a.rank === 'jk' ? 99 : rankOrder.indexOf(a.rank);
  const bVal = b.rank === 'JK' ? 100 : b.rank === 'jk' ? 99 : rankOrder.indexOf(b.rank);
  return aVal - bVal;
}

function findSmallestBeatingCard(hand: Card[], lastCards: Card[], level: string): Card | null {
  if (lastCards.length !== 1) return null; // AI only handles singles for now

  const lastCard = lastCards[0];
  const sorted = [...hand].sort((a, b) => compareCards(a, b, level));

  for (const card of sorted) {
    if (canBeat(card, lastCard, level)) {
      return card;
    }
  }
  return null;
}

function canBeat(a: Card, b: Card, level: string): boolean {
  const aVal = getCardValue(a, level);
  const bVal = getCardValue(b, level);
  return aVal > bVal;
}

function getCardValue(card: Card, level: string): number {
  if (card.rank === 'JK') return 1000; // Big joker
  if (card.rank === 'jk') return 999; // Small joker
  if (card.rank === level) return 500 + (card.isWild ? 1 : 0); // Level card
  const rankOrder = ['3','4','5','6','7','8','9','10','J','Q','K','A','2'];
  return rankOrder.indexOf(card.rank);
}

export function applyAction(state: GameState, playerPos: PlayerPosition, action: 'play' | 'pass', cards?: Card[]): GameState {
  const newState = structuredClone(state) as GameState;
  const player = newState.players[playerPos];

  if (action === 'play' && cards) {
    // Remove cards from player
    player.cards = player.cards.filter(c => {
      const used = cards.find(uc => uc.rank === c.rank && uc.suit === c.suit && uc.isWild === c.isWild);
      return !used;
    });
    player.cardCount = player.cards.length;

    // Check if out
    if (player.cards.length === 0) {
      player.isOut = true;
      const finishedCount = Object.values(newState.players).filter(p => p.isOut).length;
      player.finishOrder = finishedCount;
    }

    newState.table.lastHand = { cards, player: playerPos, type: getHandType(cards) };
    newState.table.lastValidPlayer = playerPos;
    newState.table.passCount = 0;
    newState.history.push({ player: playerPos, action: 'play', cards });
  } else {
    newState.table.passCount += 1;
    newState.history.push({ player: playerPos, action: 'pass' });
  }

  // Move to next player
  let next = getNextPlayer(playerPos);

  // Skip players who are out
  let safety = 0;
  while (newState.players[next].isOut && safety < 4) {
    next = getNextPlayer(next);
    safety++;
  }

  // If everyone else passed, next player leads
  if (newState.table.passCount >= 3 - Object.values(newState.players).filter(p => p.isOut).length) {
    newState.table.roundStarter = next;
    newState.table.lastHand = null;
    newState.table.passCount = 0;
  }

  newState.table.currentPlayer = next;

  // Check game over (3 players out)
  const outCount = Object.values(newState.players).filter(p => p.isOut).length;
  if (outCount >= 3) {
    newState.table.phase = 'gameOver';
    // Mark last player as 4th
    for (const p of Object.values(newState.players)) {
      if (!p.isOut) {
        p.isOut = true;
        p.finishOrder = 4;
      }
    }
  }

  return newState;
}

function getHandType(cards: Card[]): string {
  if (cards.length === 1) return '单张';
  if (cards.length === 2) return '对子';
  if (cards.length === 3) return '三张';
  if (cards.length === 4) return '炸弹';
  if (cards.length === 5) return '三带二/顺子';
  return `${cards.length}张`;
}

export function getGameResult(state: GameState): { winner: string; teamScore: string; details: string } {
  const self = state.players.self;
  const teammate = state.players.teammate;

  const selfTeam = [self.finishOrder, teammate.finishOrder].sort((a, b) => a - b);

  let result = '';
  let score = '';

  if (selfTeam[0] === 1) {
    if (selfTeam[1] === 2) {
      result = '你们队双下！';
      score = '升3级';
    } else if (selfTeam[1] === 3) {
      result = '你们队赢了！';
      score = '升2级';
    } else {
      result = '你们队险胜！';
      score = '升1级';
    }
  } else {
    result = '敌方赢了';
    score = '敌方升级';
  }

  const getFinisherName = (order: number) => {
    for (const p of Object.values(state.players)) {
      if (p.finishOrder === order) return p.name;
    }
    return '?';
  };

  const details = `头游：${getFinisherName(1)} · 二游：${getFinisherName(2)} · 三游：${getFinisherName(3)} · 末游：${getFinisherName(4)}`;

  return { winner: result, teamScore: score, details };
}
