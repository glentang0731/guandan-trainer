import { canBeat, classifyHand, isWildCard, RULESET_CONFIG, STANDARD_RANKS, SUITS } from './guandanRules';
import type { HandPattern, PatternType, StandardRank } from './guandanRules';
import { PARTNER, TURN_ORDER } from './guandanGame';
import { generatePlays } from './moveGenerator';
import type { Play } from './moveGenerator';
import { describePattern, typeLabel } from './quiz';
import { DANGER_CARDS, isBombLike, planHand, threatOf } from './tableAI';
import type { Card, GameLevel, Suit } from '@/types/guandan';
import type { GameState, PlayerPosition } from '@/types/simulation';
import { POSITION_NAMES } from '@/types/simulation';

/**
 * 掼蛋口诀：老牌友总结的经验，不是规则。文案以 docs/阶段7-口诀训练-设计与计划.md 第 4 节为准，改措辞先问 Glen。
 * 名词：夯 = 三带二，枪 = 炸弹，鬼 = 大小王，对家 = 队友。
 * 本文件与 quiz.ts、tableAI.ts 有运行时循环引用：模块顶层只能定义函数和常量，不能调用对方的函数。
 */

export type SayingId =
  | 'bomb5not4' | 'lead5pair' | 'six' | 'lead78' | 'bomb7not8' | 'lead9single10pair'
  | 'unclearPair' | 'jokerSingle' | 'smallSingles' | 'firstStraight'
  | 'partner' | 'lastOneTwo';

export type SayingGroup = 'count' | 'lead' | 'team';

export interface Saying {
  id: SayingId;
  name: string;
  aliases: string[];
  group: SayingGroup;
  meaning: string;
  why: string;
  except: string;
}

export const SAYING_GROUP_NAMES: Record<SayingGroup, string> = {
  count: '看对手剩几张',
  lead: '轮到你领出',
  team: '配合与防守',
};

export const SAYINGS_INTRO = '口诀是老牌友总结的经验，大多数时候照做不吃亏；但它不是规则，也不是每次都对。';

/** 顺序就是短课和速查表的显示顺序。 */
export const SAYINGS: readonly Saying[] = [
  {
    id: 'bomb5not4',
    name: '炸五不炸四',
    aliases: ['枪不打四'],
    group: 'count',
    meaning: '对手出完这手只剩 5 张，你要拦住他，压不住就用炸弹；他只剩 4 张时，别用炸弹压。',
    why: '5 张常常一手就能出完（顺子、三带二、同花顺、五张炸弹）。4 张可能正好是一个炸弹：你炸完再出牌，他用炸弹压上来就出完了，你的炸弹白用。',
    except: '炸完你自己再出一手就能出完时，剩 4 张也照炸；记牌看得出他剩的是散牌时，不必急着炸。',
  },
  {
    id: 'lead5pair',
    name: '逢五出二',
    aliases: [],
    group: 'count',
    meaning: '对手只剩 5 张、轮到你领出时，出对子。',
    why: '5 张如果是一手顺子，他接不了对子，只能过；如果是三带二，他要接对子就得拆开，一手走不完。你出顺子、三带二，他有更大的同样牌型就一手出完。要是那 5 张本身是同花顺或五张炸弹，出什么他都可能一手炸完。',
    except: '手里的对子只能靠拆炸弹凑时不用硬出；队友只剩一两张时，先送队友。',
  },
  {
    id: 'six',
    name: '逢六出三',
    aliases: ['六必治'],
    group: 'count',
    meaning: '对手只剩 6 张：轮到你领出，出三张或三带二；他出牌而你压得住，就压住他。',
    why: '6 张常见是“炸弹加一对”“三带二加一张单”、钢板或连对。你出对子、单张，可能正好让他把零牌顺掉，只剩一手；三张他多半接不了。',
    except: '记牌看得出他是散牌，可以放一放；没有现成的三张，不用拆炸弹去凑。',
  },
  {
    id: 'lead78',
    name: '七张八张正常出夯',
    aliases: [],
    group: 'count',
    meaning: '对手剩 7、8 张时，你照常出三带二、顺子就行，不用像他剩 5、6 张时那样特意改牌型。',
    why: '7、8 张一般还要两手以上才出得完。你出一手五张的牌，他用同样的牌型接上，手里还剩两三张，一下走不完；只有那 7、8 张正好是一个大炸弹时才会一手出完，这种情况不多。',
    except: '你这手太小、他一接就只剩最后一手时，换大一点的出。',
  },
  {
    id: 'bomb7not8',
    name: '打七不打八',
    aliases: ['炸七不炸八'],
    group: 'count',
    meaning: '对手出完这手剩 7 张，可以用炸弹拦；剩 8 张，先不急着炸。',
    why: '7 张多半是两手牌，放他再出一手就只剩最后一手。8 张常要三手，也可能是两个炸弹：你炸了这一手，他要是有更大的炸弹压回来，手里还留着一个，炸了也不一定拦得住，炸弹留到下一轮更有用。',
    except: '炸完你自己很快能出完就炸；队友在你后面还能管时，可以先看队友。',
  },
  {
    id: 'lead9single10pair',
    name: '九张打一张，十张打两张',
    aliases: [],
    group: 'count',
    meaning: '对手剩 9 张、轮到你领出，出单张；剩 10 张，出对子。',
    why: '9 张常见是“一个炸弹加一手五张的牌”，10 张常见是两手五张的牌。这时出三带二、顺子，正好送他一手能接的牌；出单张、对子，他要么拆牌，要么动炸弹。',
    except: '你自己再出一两手就能出完时，按自己的牌走。',
  },
  {
    id: 'unclearPair',
    name: '情况不明，对子先行',
    aliases: [],
    group: 'lead',
    meaning: '刚开局、还看不出各家牌路时，领出先出对子。',
    why: '对子几乎家家都有：队友容易接上，你也能从谁接、谁不要里看出各家的牌路，相对稳妥。',
    except: '手里有明显该先走的牌（比如两张以上小单张）就先走那些。“有鬼打一张，没鬼打一夯”是另一种开局说法，两条说得不一样，都只是经验。',
  },
  {
    id: 'jokerSingle',
    name: '有鬼打一张，没鬼打一夯',
    aliases: ['有王打一张，无王打一夯'],
    group: 'lead',
    meaning: '开局领出时，手里有王就先出小单张；没有王就先出三带二。',
    why: '出单张，别人会用更大的单张压；手里有王，更有机会把出牌权接回来。没有王，就先走现成的三带二，一手带走五张小牌。',
    except: '有王也不一定接得回：别人可以用炸弹压王，只有小王时大王也能压它。没有现成的三带二，不用硬拆。',
  },
  {
    id: 'smallSingles',
    name: '两个小单张，不打不健康',
    aliases: [],
    group: 'lead',
    meaning: '手里有两张以上小单张时，拿到出牌权先把小单张出掉。',
    why: '小单张最难走，留到最后会卡在手里；出牌权在自己手上时是走掉它们的机会。',
    except: '对手只剩 1 张时，一般先别出单张（见“报单不出单”）。这里的小单张按一种最少手数的分法算，换一种分法可能不一样。',
  },
  {
    id: 'firstStraight',
    name: '枪打头一顺，轻易不主顺',
    aliases: [],
    group: 'lead',
    meaning: '对手出的第一手顺子，你这边没有更大的顺子压时，用炸弹压；自己没把握收回出牌权时，不先出顺子。',
    why: '顺子一手走 5 张。对手先出小顺子，往往后面还有顺子要接着走，早点打断比让他连走两手划算。自己先出顺子，对手有更大的顺子就顺势走牌。',
    except: '上家出的顺子，队友在你后面还有机会管，可以先看队友。也有“顺子、钢板这种长牌早点出”的说法，两种说法相反，看手里有没有牌收回来。',
  },
  {
    id: 'partner',
    name: '对家的牌不压、不炸',
    aliases: [],
    group: 'team',
    meaning: '队友出的牌（他还没出完）轮到你时，你过，让他接着出。',
    why: '出牌权已经在你们这边，你压上去只是从自己人手里抢，还多花一手大牌。',
    except: '你压上去正好能出完；或者下家快出完、需要你出大牌挡一下时。',
  },
  {
    id: 'lastOneTwo',
    name: '报单不出单，报双不出对',
    aliases: [],
    group: 'team',
    meaning: '对手只剩 1 张时别出单张，只剩 2 张时别出对子。',
    why: '他剩 1 张，你出单张，他只要比你大就出完了；剩 2 张时，如果正好是一对，你出对子他也可能一下出完。',
    except: '手里只能出单张（或对子）时，出最大的那一手顶住。',
  },
];

export function getSaying(id: SayingId): Saying {
  return SAYINGS.find((saying) => saying.id === id)!;
}

export type SayingAdvice =
  | { kind: 'lead'; types: PatternType[]; smallOnly?: boolean }
  | { kind: 'avoid'; types: PatternType[] }
  | { kind: 'stop' } | { kind: 'holdBomb' } | { kind: 'pass' } | { kind: 'free' };

export interface SayingScene {
  id: SayingId;
  advice: SayingAdvice;
  /** 触发它的对手（或队友）座位；跟牌场景是出牌的人。 */
  seats: PlayerPosition[];
  /** 触发它的剩牌张数；与张数无关的口诀没有。 */
  count?: number;
  /** 跟牌场景：只有炸弹能压。 */
  onlyBomb?: boolean;
}

/** 牌桌提醒的显示顺序，matchSayings 按它排好返回。 */
export const SAYING_DISPLAY_ORDER: readonly SayingId[] = [
  'lastOneTwo', 'partner', 'bomb5not4', 'six', 'bomb7not8', 'firstStraight',
  'lead5pair', 'lead9single10pair', 'lead78', 'smallSingles', 'jokerSingle', 'unclearPair',
];

/** 开局：两个对手都还剩这么多张或更多。 */
const OPENING_MIN_CARDS = 11;
const SMALL_RANKS = new Set(['2', '3', '4', '5', '6', '7', '8', '9', '10']);

/** 小单张：点数 2–10、不是当前级牌的单张（王不算）。 */
export function isSmallSingle(play: Play, level: string): boolean {
  const rank = play.pattern.mainRank;
  return play.pattern.type === 'single' && !!rank && SMALL_RANKS.has(rank) && rank !== level;
}

/** 规划里的小单张有几张（按一种最少手数的分法算）。 */
export function smallSingleCount(hand: Card[], level: string): number {
  return planHand(hand, level).filter((play) => isSmallSingle(play, level)).length;
}

function isEnemy(a: PlayerPosition, b: PlayerPosition): boolean {
  return a !== b && PARTNER[a] !== b;
}

function nextActive(state: GameState, position: PlayerPosition): PlayerPosition | null {
  const start = TURN_ORDER.indexOf(position);
  for (let step = 1; step < TURN_ORDER.length; step += 1) {
    const candidate = TURN_ORDER[(start + step) % TURN_ORDER.length];
    if (!state.players[candidate].isOut) return candidate;
  }
  return null;
}

/** 不拆规划里的炸弹类也能出的牌型。 */
function readyTypes(hand: Card[], plan: Play[], level: string): Set<PatternType> {
  const bombIds = new Set(plan.filter((play) => isBombLike(play.pattern)).flatMap((play) => play.cards.map((card) => card.id)));
  const rest = hand.filter((card) => !bombIds.has(card.id));
  return new Set(generatePlays(rest, level).map((play) => play.pattern.type));
}

function isOpening(state: GameState, me: PlayerPosition, opponents: PlayerPosition[]): boolean {
  const played = state.history.some((entry) => entry.player === me && entry.action === 'play');
  return !played && opponents.length === 2 && opponents.every((seat) => state.players[seat].cardCount >= OPENING_MIN_CARDS);
}

function leadScenes(state: GameState, me: PlayerPosition, hand: Card[], plan: Play[]): SayingScene[] {
  if (plan.length <= 1) return [];
  const level = state.table.level;
  const opponents = TURN_ORDER.filter((seat) => isEnemy(me, seat) && !state.players[seat].isOut);
  const ready = readyTypes(hand, plan, level);
  const normalTypes = new Set(generatePlays(hand, level).filter((play) => !isBombLike(play.pattern)).map((play) => play.pattern.type));
  const scenes: SayingScene[] = [];
  const counts = [...new Set(opponents.map((seat) => state.players[seat].cardCount))];
  for (const count of counts) {
    const seats = opponents.filter((seat) => state.players[seat].cardCount === count);
    const add = (id: SayingId, advice: SayingAdvice) => scenes.push({ id, advice, seats, count });
    if (count === 1 && [...normalTypes].some((type) => type !== 'single')) add('lastOneTwo', { kind: 'avoid', types: ['single'] });
    if (count === 2 && [...normalTypes].some((type) => type !== 'pair')) add('lastOneTwo', { kind: 'avoid', types: ['pair'] });
    if (count === 5 && ready.has('pair')) add('lead5pair', { kind: 'lead', types: ['pair'] });
    if (count === 6 && (ready.has('triple') || ready.has('tripleWithPair'))) add('six', { kind: 'lead', types: ['triple', 'tripleWithPair'] });
    if (count === 7 || count === 8) add('lead78', { kind: 'free' });
    if (count === 9 && ready.has('single')) add('lead9single10pair', { kind: 'lead', types: ['single'] });
    if (count === 10 && ready.has('pair')) add('lead9single10pair', { kind: 'lead', types: ['pair'] });
  }
  const someoneOnOne = opponents.some((seat) => state.players[seat].cardCount === 1);
  if (!someoneOnOne && plan.filter((play) => isSmallSingle(play, level)).length >= 2) {
    scenes.push({ id: 'smallSingles', advice: { kind: 'lead', types: ['single'], smallOnly: true }, seats: [] });
  }
  if (isOpening(state, me, opponents)) {
    if (ready.has('pair')) scenes.push({ id: 'unclearPair', advice: { kind: 'lead', types: ['pair'] }, seats: [] });
    if (hand.some((card) => card.rank === 'JK' || card.rank === 'jk')) {
      if (plan.some((play) => isSmallSingle(play, level))) {
        scenes.push({ id: 'jokerSingle', advice: { kind: 'lead', types: ['single'], smallOnly: true }, seats: [] });
      }
    } else if (ready.has('tripleWithPair')) {
      scenes.push({ id: 'jokerSingle', advice: { kind: 'lead', types: ['tripleWithPair'] }, seats: [] });
    }
  }
  return scenes;
}

function combinations<T>(items: T[], size: number): T[][] {
  if (size === 0) return [[]];
  if (items.length < size) return [];
  const [first, ...rest] = items;
  return [...combinations(rest, size - 1).map((combo) => [first, ...combo]), ...combinations(rest, size)];
}

const FIVE_WINDOWS: StandardRank[][] = [
  ['A', '2', '3', '4', '5'],
  ...STANDARD_RANKS.slice(0, STANDARD_RANKS.length - 4).map((_, start) => STANDARD_RANKS.slice(start, start + 5) as StandardRank[]),
];

/**
 * 手里每一种炸弹类的实体组合（generatePlays 同牌力只给一种，这里不去重）：
 * 用哪几张同点数的牌、逢人配补哪个位置，都会影响剩下的牌能不能一手出完。
 */
function bombVariants(hand: Card[], level: string): Play[] {
  const wilds = hand.filter((card) => isWildCard(card, level));
  const naturals = hand.filter((card) => card.suit !== null && !isWildCard(card, level));
  const plays: Play[] = [];
  const attempt = (natural: Card[], needs: { asRank: StandardRank; asSuit: Suit }[]) => {
    const used = wilds.slice(0, needs.length);
    const declarations = used.map((card, index) => ({
      cardId: card.id ?? '',
      asRank: needs[index].asRank as GameLevel,
      asSuit: needs[index].asSuit,
      natural: needs[index].asRank === card.rank && needs[index].asSuit === card.suit,
    }));
    const cards = [...natural, ...used];
    const pattern = classifyHand(cards, level, declarations.length > 0 ? declarations : undefined).patterns.find(isBombLike);
    if (pattern) plays.push({ cards, pattern });
  };
  for (const rank of STANDARD_RANKS) {
    const same = naturals.filter((card) => card.rank === rank);
    for (let wild = 0; wild <= wilds.length; wild += 1) {
      for (let size = Math.max(0, RULESET_CONFIG.minBombSize - wild); size <= Math.min(same.length, RULESET_CONFIG.maxBombSize - wild); size += 1) {
        for (const natural of combinations(same, size)) attempt(natural, Array.from({ length: wild }, () => ({ asRank: rank, asSuit: 'hearts' as Suit })));
      }
    }
  }
  for (const ranks of FIVE_WINDOWS) {
    for (const suit of SUITS) {
      const present = ranks.map((rank) => naturals.find((card) => card.suit === suit && card.rank === rank));
      const missing = ranks.filter((_, index) => !present[index]);
      if (missing.length > wilds.length) continue;
      const presentRanks = ranks.filter((_, index) => present[index]);
      for (let extra = 0; extra <= wilds.length - missing.length; extra += 1) {
        for (const replaced of combinations(presentRanks, extra)) {
          const natural = present.filter((card): card is Card => !!card && !replaced.includes(card.rank as StandardRank));
          attempt(natural, [...missing, ...replaced].map((rank) => ({ asRank: rank, asSuit: suit })));
        }
      }
    }
  }
  const big = hand.filter((card) => card.rank === 'JK');
  const small = hand.filter((card) => card.rank === 'jk');
  if (big.length === 2 && small.length === 2) attempt([...big, ...small], []);
  return plays;
}

/** 有没有一种炸法压得住桌上的牌、炸完剩下的牌一手就能出完。 */
function canBombThenFinish(hand: Card[], level: string, previous: HandPattern): boolean {
  if (planHand(hand, level).length > 2) return false;
  return bombVariants(hand, level).some((bomb) => {
    if (!canBeat(bomb.pattern, previous, level)) return false;
    const used = new Set(bomb.cards.map((card) => card.id));
    return planHand(hand.filter((card) => !used.has(card.id)), level).length <= 1;
  });
}

function followScenes(state: GameState, me: PlayerPosition, hand: Card[]): SayingScene[] {
  const level = state.table.level;
  const last = state.table.lastHand!;
  const previous = last.pattern!;
  const beats = generatePlays(hand, level, previous);
  if (beats.length === 0 || beats.some((play) => play.cards.length === hand.length)) return [];
  const bombs = beats.filter((play) => isBombLike(play.pattern));
  const onlyBomb = bombs.length > 0 && bombs.length === beats.length;

  if (last.player === PARTNER[me]) {
    if (state.players[last.player].isOut) return [];
    const next = nextActive(state, me);
    if (next && isEnemy(me, next) && state.players[next].cardCount <= DANGER_CARDS) return [];
    return [{ id: 'partner', advice: { kind: 'pass' }, seats: [last.player], onlyBomb }];
  }

  const threat = threatOf(state, last.player);
  if (!threat) return [];
  const { count } = threat;
  const seats = [last.player];
  const scenes: SayingScene[] = [];
  const bombThenFinish = () => canBombThenFinish(hand, level, previous);
  if (count === 5) scenes.push({ id: 'bomb5not4', advice: { kind: 'stop' }, seats, count, onlyBomb });
  if (count === 4 && bombs.length > 0 && !bombThenFinish()) scenes.push({ id: 'bomb5not4', advice: { kind: 'holdBomb' }, seats, count, onlyBomb });
  if (count === 6) scenes.push({ id: 'six', advice: { kind: 'stop' }, seats, count, onlyBomb });
  if (count === 7 && bombs.length > 0) scenes.push({ id: 'bomb7not8', advice: { kind: 'stop' }, seats, count, onlyBomb });
  if (count === 8 && bombs.length > 0 && !bombThenFinish()) scenes.push({ id: 'bomb7not8', advice: { kind: 'holdBomb' }, seats, count, onlyBomb });
  if (previous.type === 'straight' && onlyBomb && !state.players[last.player].isOut && count >= 5) {
    const enemyStraights = state.history.filter((entry) => entry.action === 'play' && isEnemy(me, entry.player) && entry.pattern?.type === 'straight');
    if (enemyStraights.length === 1) scenes.push({ id: 'firstStraight', advice: { kind: 'stop' }, seats, count, onlyBomb });
  }
  return scenes;
}

/** 轮到 position 出牌时，用得上哪些口诀。不是他的回合、或这一副已结束，返回空数组。结果按 SAYING_DISPLAY_ORDER 排好。 */
export function matchSayings(state: GameState, position: PlayerPosition): SayingScene[] {
  const player = state.players[position];
  if (state.table.phase !== 'playing' || state.table.currentPlayer !== position || player.isOut) return [];
  const hand = player.cards;
  const last = state.table.lastHand;
  const scenes = !last || last.player === position
    ? leadScenes(state, position, hand, planHand(hand, state.table.level))
    : last.pattern ? followScenes(state, position, hand) : [];
  return scenes.sort((a, b) => SAYING_DISPLAY_ORDER.indexOf(a.id) - SAYING_DISPLAY_ORDER.indexOf(b.id) || (a.count ?? 0) - (b.count ?? 0));
}

/** 这一手算不算照口诀出了；不对照时返回 null。play 为空表示过；cardsBefore 是出牌前手里的张数。 */
export function followsSaying(scene: SayingScene, play: Play | undefined, cardsBefore: number, level: string): boolean | null {
  if (play && play.cards.length === cardsBefore) return null;
  const { advice } = scene;
  switch (advice.kind) {
    case 'lead': return !!play && advice.types.includes(play.pattern.type) && (!advice.smallOnly || isSmallSingle(play, level));
    case 'avoid': return !!play && !advice.types.includes(play.pattern.type);
    case 'stop': return !!play;
    case 'holdBomb': return !play || !isBombLike(play.pattern);
    case 'pass': return !play;
    case 'free': return null;
  }
}

function seatNames(seats: PlayerPosition[]): string {
  return seats.map((seat) => POSITION_NAMES[seat]).join('和');
}

/** “下家剩 6 张，轮到你领出”这样的局面描述（站在被判断的那一家说“你”）。 */
export function sceneText(state: GameState, scene: SayingScene): string {
  const level = state.table.level;
  const last = state.table.lastHand;
  const me = state.table.currentPlayer;
  const both = scene.seats.length > 1 ? '都' : '';
  switch (scene.id) {
    case 'smallSingles':
      return `你手里有 ${smallSingleCount(state.players[me].cards, level)} 张小单张，轮到你领出`;
    case 'unclearPair':
      return '刚开局，你还没出过牌，轮到你领出';
    case 'jokerSingle':
      return `刚开局，你还没出过牌，手里${scene.advice.kind === 'lead' && scene.advice.types.includes('single') ? '有王' : '没有王'}，轮到你领出`;
    case 'partner':
      return `队友出了 ${last?.pattern ? describePattern(last.pattern) : '一手牌'}，轮到你${scene.onlyBomb ? '，你只有炸弹压得住' : ''}`;
    default:
      break;
  }
  if (!last || last.player === me) return `${seatNames(scene.seats)}${both}${remaining(scene.count ?? 0)}，轮到你领出`;
  const player = last.player;
  const threat = threatOf(state, player);
  const played = last.pattern ? describePattern(last.pattern) : '一手牌';
  const bombOnly = scene.onlyBomb ? '，你只有炸弹压得住' : '';
  const first = scene.id === 'firstStraight' ? '（这一副对手出的第一手顺子）' : '';
  if (threat && threat.taker !== player) {
    const gap = first || played.endsWith('）') ? '' : ' ';
    return `${POSITION_NAMES[player]}出了 ${played}${first}${gap}后已出完，没人压就由${POSITION_NAMES[threat.taker]}接风，他${remaining(threat.count)}${bombOnly}`;
  }
  return `${POSITION_NAMES[player]}出了 ${played}${first}，出完${remaining(threat?.count ?? 0)}${bombOnly}`;
}

/** 牌桌提醒行用的短说法，如“下家剩 6 张”“队友出的牌”。 */
export function sceneLabel(state: GameState, scene: SayingScene): string {
  const both = scene.seats.length > 1 ? '都' : '';
  switch (scene.id) {
    case 'smallSingles': return `你有 ${smallSingleCount(state.players[state.table.currentPlayer].cards, state.table.level)} 张小单张`;
    case 'unclearPair':
    case 'jokerSingle': return '刚开局';
    case 'partner': return '队友出的牌';
    case 'firstStraight': return `${seatNames(scene.seats)}出了第一手顺子`;
    default: break;
  }
  const last = state.table.lastHand;
  if (!last || last.player === state.table.currentPlayer) return `${seatNames(scene.seats)}${both}剩 ${scene.count} 张`;
  const threat = threatOf(state, last.player);
  if (threat && threat.taker !== last.player) return `${POSITION_NAMES[last.player]}出完了，没人压就由${POSITION_NAMES[threat.taker]}接风（剩 ${scene.count} 张）`;
  return `${POSITION_NAMES[last.player]}这手后剩 ${scene.count} 张`;
}

/** 教练建议的那一手（play 为空表示过）与哪些口诀说法不同；都一致或不对照时返回 null。 */
export function differingNote(scenes: SayingScene[], play: Play | undefined, cardsBefore: number, level: string): string | null {
  const names = [...new Set(scenes.filter((scene) => followsSaying(scene, play, cardsBefore, level) === false).map((scene) => `“${getSaying(scene.id).name}”`))];
  return names.length > 0 ? `口诀${names.join('')}说法不同。两边都是建议，自己拿主意。` : null;
}

/** “对家的牌不压”在牌桌上每天最多提醒几次（Glen 2026-12-13 定）。 */
export const PARTNER_TIPS_PER_DAY = 2;

/**
 * 牌桌提醒里留哪些口诀。“对家的牌不压”太常见，只在你能用炸弹压队友时留，
 * partnerAllowed 为 false（今天次数用完）时也不留；其他口诀照常。
 */
export function tableTips(state: GameState, scenes: SayingScene[], partnerAllowed: boolean): SayingScene[] {
  return scenes.filter((scene) => scene.id !== 'partner' || (partnerAllowed && canBombPartner(state)));
}

function canBombPartner(state: GameState): boolean {
  const previous = state.table.lastHand?.pattern;
  if (!previous) return false;
  const me = state.table.currentPlayer;
  return generatePlays(state.players[me].cards, state.table.level, previous).some((play) => isBombLike(play.pattern));
}

function remaining(count: number): string {
  return `${count <= DANGER_CARDS ? '只剩' : '还剩'} ${count} 张`;
}

function typesText(types: PatternType[]): string {
  return types.map(typeLabel).join('或');
}

/** “出三张或三带二”“别用炸弹压”这样的建议描述。 */
export function adviceText(advice: SayingAdvice): string {
  switch (advice.kind) {
    case 'lead': return advice.smallOnly ? '先出小单张' : `出${typesText(advice.types)}`;
    case 'avoid': return `别出${typesText(advice.types)}`;
    case 'stop': return '拦住他，能压就压，只有炸弹能压也要炸';
    case 'holdBomb': return '别用炸弹压';
    case 'pass': return '过，让队友接着出';
    case 'free': return '照常出，不用特意改牌型';
  }
}
