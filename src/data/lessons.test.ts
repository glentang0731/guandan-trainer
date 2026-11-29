import { describe, expect, it } from 'vitest';
import { classifyHand, getPreferredPattern } from '@/domain/guandanRules';
import { playSignature } from '@/domain/moveGenerator';
import { exampleCards, LESSONS } from './lessons';

describe('短课示例由规则引擎核对', () => {
  for (const lesson of LESSONS) {
    it(`${lesson.title}`, () => {
      lesson.pages.forEach((page, pageIndex) => {
        page.examples.forEach((example, exampleIndex) => {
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
