import { describe, expect, it } from 'vitest';
import { pickNextProblemId, rotateProblem } from './problemRotation';

function draw(pool: string[], count: number, random: () => number = Math.random): string[] {
  let seen: string[] = [];
  const ids: string[] = [];
  for (let i = 0; i < count; i++) {
    const next = rotateProblem(pool, seen, random);
    seen = next.seen;
    ids.push(next.id!);
  }
  return ids;
}

describe('轮换出题', () => {
  it('每一轮把每道题各出一次', () => {
    for (let trial = 0; trial < 200; trial++) {
      const ids = draw(['a', 'b', 'c'], 9);
      for (let round = 0; round < 3; round++) {
        expect(ids.slice(round * 3, round * 3 + 3).sort()).toEqual(['a', 'b', 'c']);
      }
    }
  });

  it('连续两题从不重复，包括新一轮开头', () => {
    for (let trial = 0; trial < 200; trial++) {
      const ids = draw(['a', 'b', 'c', 'd'], 40);
      for (let i = 1; i < ids.length; i++) expect(ids[i]).not.toBe(ids[i - 1]);
    }
    expect(draw(['a', 'b', 'c'], 6, () => 0.99)).not.toContain(undefined);
  });

  it('题池缩小（已掌握的题移出）后只在剩余题里轮换', () => {
    const first = rotateProblem(['a', 'b', 'c'], []);
    const next = rotateProblem(['a'], first.seen);
    expect(next.id).toBe('a');
    expect(rotateProblem(['a'], next.seen).id).toBe('a');
    expect(rotateProblem([], []).id).toBeUndefined();
  });

  it('不同关卡各自记录已出过的题', () => {
    const level1 = [pickNextProblemId('test-l1', ['x', 'y']), pickNextProblemId('test-l1', ['x', 'y'])];
    expect(level1.sort()).toEqual(['x', 'y']);
    expect(pickNextProblemId('test-l2', ['z'])).toBe('z');
  });
});
