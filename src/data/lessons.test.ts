import { describe, expect, it } from 'vitest';
import { classifyHand, getPreferredPattern, RULESET_ID } from '@/domain/guandanRules';
import { returnCandidates, tributeCandidates } from '@/domain/guandanMatch';
import { solveHand } from '@/domain/handSolver';
import { playSignature } from '@/domain/moveGenerator';
import { SAYINGS, SAYINGS_INTRO } from '@/domain/sayings';
import { blockPlay, chooseReturnCard, decideAction } from '@/domain/tableAI';
import { TEAMPLAY_INTRO } from '@/domain/teamplay';
import type { Card } from '@/types/guandan';
import type { GameState, PlayerPosition } from '@/types/simulation';
import { exampleCards, getLesson, LESSONS } from './lessons';

describe('短课示例由规则引擎核对', () => {
  for (const lesson of LESSONS) {
    it(`${lesson.title}`, () => {
      lesson.pages.forEach((page, pageIndex) => {
        page.examples.forEach((example, exampleIndex) => {
          if (example.match) {
            const cards = exampleCards(example, 'm');
            const codes = (picked: { id?: string }[]) => picked.map((card) => example.cards[cards.findIndex((item) => item.id === card.id)]).sort();
            const actual = 'give' in example.match ? tributeCandidates(cards, example.level) : returnCandidates(cards, example.level);
            const wanted = 'give' in example.match ? example.match.give : example.match.returnable;
            expect(codes(actual), example.caption).toEqual([...wanted].sort());
          }
          if (example.expect === null) return;
          const result = classifyHand(exampleCards(example, `${lesson.id}-${pageIndex}-${exampleIndex}`), example.level);
          const actual = result.valid ? getPreferredPattern(result.patterns, example.level)!.type : 'invalid';
          expect(actual, example.caption).toBe(example.expect);
          const readings = new Set(result.patterns.filter((pattern) => pattern.type === actual).map(playSignature));
          expect(readings.size, `${example.caption} 只能有一种读法`).toBeLessThanOrEqual(1);
        });
      });
    });
  }
});

describe('口诀短课', () => {
  const sayingLessons = (['sayCount', 'sayLead', 'sayTeam'] as const).map(getLesson);

  it('三节课连在一起、排在配合短课前面，合起来正好讲到 12 条口诀，不重不漏', () => {
    expect(LESSONS.slice(-5).map((lesson) => lesson.id)).toEqual(['sayCount', 'sayLead', 'sayTeam', 'teamGive', 'teamBlock']);
    const taught = sayingLessons.flatMap((lesson) => lesson.pages.flatMap((page) => page.sayings ?? []));
    expect([...taught].sort()).toEqual(SAYINGS.map((saying) => saying.id).sort());
  });

  it('每节第一页先说清楚口诀是经验、不是规则', () => {
    for (const lesson of sayingLessons) expect(lesson.pages[0].points[0], lesson.id).toBe(SAYINGS_INTRO);
  });

  it('判型示例的所有读法都是同一种牌型（不只看首选读法）', () => {
    for (const lesson of sayingLessons) {
      lesson.pages.forEach((page, pageIndex) => page.examples.forEach((example, index) => {
        if (example.expect === null || example.expect === 'invalid') return;
        const result = classifyHand(exampleCards(example, `${lesson.id}-${pageIndex}-${index}`), example.level);
        expect(new Set(result.patterns.map((pattern) => pattern.type)), example.caption).toEqual(new Set([example.expect]));
      }));
    }
  });

  it('只展示的示例：用最少手数求解器核对正好分成说明里的那两手', () => {
    const hands: Record<string, string[]> = {
      '剩 7 张：一手顺子加一对，两手出完': ['pair', 'straight'],
      '剩 9 张：一个炸弹加一手三带二': ['bomb', 'tripleWithPair'],
    };
    const shown = sayingLessons.flatMap((lesson) => lesson.pages.flatMap((page) => page.examples.filter((example) => example.expect === null)));
    expect(shown.map((example) => example.caption).sort()).toEqual(Object.keys(hands).sort());
    shown.forEach((example, index) => {
      const types = solveHand(exampleCards(example, `shown-${index}`), example.level).plays.map((play) => play.pattern.type).sort();
      expect(types, example.caption).toEqual(hands[example.caption]);
    });
  });

  it('口诀短课的要点和示例说明也不写“最优”“保证”，“最少手数”只用在“一种最少手数的分法”里', () => {
    for (const lesson of sayingLessons) {
      const texts = [lesson.title, ...lesson.pages.flatMap((page) => [page.title, ...page.points, ...page.examples.map((example) => example.caption)])];
      for (const text of texts) {
        for (const banned of ['最优', '保证', '必胜', '正确打法']) expect(text, banned).not.toContain(banned);
        expect(text.replaceAll('一种最少手数的分法', ''), text).not.toContain('最少手数');
      }
    }
  });

  it('只有口诀短课的页面带口诀', () => {
    for (const lesson of LESSONS.filter((item) => !sayingLessons.includes(item))) {
      for (const page of lesson.pages) expect(page.sayings, lesson.id).toBeUndefined();
    }
  });
});

describe('配合短课', () => {
  const teamLessons = (['teamGive', 'teamBlock'] as const).map(getLesson);

  it('每节第一页先说清楚这是教练思路、不是规则', () => {
    for (const lesson of teamLessons) {
      expect(lesson.pages[0].note, lesson.id).toBe(TEAMPLAY_INTRO);
      expect(lesson.pages[0].points, '说明单独显示，不混在要点里').not.toContain(TEAMPLAY_INTRO);
    }
  });

  it('不写“最优”“保证”，“最少手数”只用在“一种最少手数的分法”里', () => {
    for (const lesson of teamLessons) {
      const texts = [lesson.title, ...lesson.pages.flatMap((page) => [page.title, ...page.points, ...page.examples.map((example) => example.caption)])];
      for (const text of texts) {
        for (const banned of ['最优', '最佳', '保证', '必胜', '正确打法']) expect(text, banned).not.toContain(banned);
        expect(text.replaceAll('一种最少手数的分法', ''), text).not.toContain('最少手数');
      }
    }
  });

  it('还贡示例和教练（tableAI）还的牌一致', () => {
    const example = getLesson('teamBlock').pages.find((page) => page.title.startsWith('还贡'))!.examples[0];
    const cards = exampleCards(example, 'r');
    const { card } = chooseReturnCard(cards, example.level);
    expect(example.cards[cards.findIndex((item) => item.id === card.id)]).toBe('4d');
  });

  it('顶牌示例和教练（tableAI）一致：用 ♠A 顶', () => {
    const example = getLesson('teamBlock').pages.find((page) => page.title.includes('顶牌'))!.examples[0];
    const own = exampleCards(example, 'b');
    const others = (seat: PlayerPosition, count: number) => exampleCards({ ...example, cards: Array(count).fill('Qc') }, seat);
    const lead = exampleCards({ ...example, cards: ['4c'] }, 'lead');
    const seats: [PlayerPosition, Card[]][] = [['self', own], ['enemy1', others('enemy1', 3)], ['teammate', others('teammate', 8)], ['enemy2', others('enemy2', 10)]];
    const state: GameState = {
      players: Object.fromEntries(seats.map(([position, cards]) => [position, { position, name: position, cards, cardCount: cards.length, isOut: false, finishOrder: 0 }])) as GameState['players'],
      table: {
        phase: 'playing',
        rulesetId: RULESET_ID,
        currentPlayer: 'self',
        lastHand: { player: 'enemy2', cards: lead, type: '', pattern: getPreferredPattern(classifyHand(lead, example.level).patterns, example.level) },
        lastValidPlayer: 'enemy2',
        roundStarter: 'enemy2',
        passCount: 0,
        level: example.level,
      },
      history: [],
      selfIndex: 0,
    };
    const chosen = decideAction(state, 'self').play!;
    expect(chosen.cards.map((card) => example.cards[own.findIndex((item) => item.id === card.id)])).toEqual(['As']);
    expect(blockPlay(state, 'self')?.cards.map((card) => card.id)).toEqual(chosen.cards.map((card) => card.id));
  });

  it('队友报双送小对子示例和教练（tableAI）一致：送对 4', () => {
    const example = getLesson('teamGive').pages.find((page) => page.title.includes('报双'))!.examples[0];
    const own = exampleCards(example, 'gp');
    const others = (seat: PlayerPosition, count: number) => exampleCards({ ...example, cards: Array(count).fill('Qc') }, seat);
    const seats: [PlayerPosition, Card[]][] = [['self', own], ['enemy1', others('enemy1', 8)], ['teammate', others('teammate', 2)], ['enemy2', others('enemy2', 10)]];
    const state: GameState = {
      players: Object.fromEntries(seats.map(([position, cards]) => [position, { position, name: position, cards, cardCount: cards.length, isOut: false, finishOrder: 0 }])) as GameState['players'],
      table: { phase: 'playing', rulesetId: RULESET_ID, currentPlayer: 'self', lastHand: null, lastValidPlayer: 'self', roundStarter: 'self', passCount: 0, level: example.level },
      history: [],
      selfIndex: 0,
    };
    const chosen = decideAction(state, 'self').play!;
    expect(chosen.pattern.type).toBe('pair');
    expect(chosen.pattern.mainRank).toBe('4');
  });
});
