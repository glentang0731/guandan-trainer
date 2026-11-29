/** 同一关内先把每道题都出一遍再重复；新一轮开头不会紧接着出上一题。 */
export function rotateProblem(
  pool: string[],
  seen: string[],
  random: () => number = Math.random,
): { id: string | undefined; seen: string[] } {
  if (pool.length === 0) return { id: undefined, seen };
  let candidates = pool.filter((id) => !seen.includes(id));
  let history = seen;
  if (candidates.length === 0) {
    const last = seen[seen.length - 1];
    candidates = pool.length > 1 ? pool.filter((id) => id !== last) : pool;
    history = [];
  }
  const id = candidates[Math.floor(random() * candidates.length)];
  return { id, seen: [...history, id] };
}

const seenByLevel = new Map<string, string[]>();

export function pickNextProblemId(levelKey: string, pool: string[]): string | undefined {
  const { id, seen } = rotateProblem(pool, seenByLevel.get(levelKey) ?? []);
  seenByLevel.set(levelKey, seen);
  return id;
}
