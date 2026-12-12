import { describe, expect, it } from 'vitest';
import { classifyHand, getPreferredPattern } from '@/domain/guandanRules';
import { returnCandidates, tributeCandidates } from '@/domain/guandanMatch';
import { solveHand } from '@/domain/handSolver';
import { playSignature } from '@/domain/moveGenerator';
import { SAYINGS, SAYINGS_INTRO } from '@/domain/sayings';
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
          const actual = result.valid ? getPreferredPattern(result.patterns)!.type : 'invalid';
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

  it('三节课排在最后，合起来正好讲到 12 条口诀，不重不漏', () => {
    expect(LESSONS.slice(-3).map((lesson) => lesson.id)).toEqual(['sayCount', 'sayLead', 'sayTeam']);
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

  it('只展示的示例：说“两手出完”的，用最少手数求解器核对正好两手', () => {
    const hands: Record<string, number> = {
      '剩 7 张：一手顺子加一对，两手出完': 2,
      '剩 9 张：一个炸弹加一手三带二': 2,
    };
    const shown = sayingLessons.flatMap((lesson) => lesson.pages.flatMap((page) => page.examples.filter((example) => example.expect === null)));
    expect(shown.map((example) => example.caption).sort()).toEqual(Object.keys(hands).sort());
    shown.forEach((example, index) => {
      expect(solveHand(exampleCards(example, `shown-${index}`), example.level).plays.length, example.caption).toBe(hands[example.caption]);
    });
  });

  it('只有口诀短课的页面带口诀', () => {
    for (const lesson of LESSONS.slice(0, -3)) {
      for (const page of lesson.pages) expect(page.sayings, lesson.id).toBeUndefined();
    }
  });
});
