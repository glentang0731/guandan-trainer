import { describe, expect, it } from 'vitest';
import { classifyHand, getPreferredPattern } from '@/domain/guandanRules';
import { returnCandidates, tributeCandidates } from '@/domain/guandanMatch';
import { playSignature } from '@/domain/moveGenerator';
import { exampleCards, LESSONS } from './lessons';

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
