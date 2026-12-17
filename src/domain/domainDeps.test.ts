import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const DOMAIN_DIR = path.resolve(import.meta.dirname);

function collectDomainModules(): string[] {
  return fs
    .readdirSync(DOMAIN_DIR)
    .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
    .map((name) => path.join(DOMAIN_DIR, name))
    .sort();
}

function parseLocalDomainImports(filePath: string): string[] {
  const source = fs.readFileSync(filePath, 'utf8');
  const targets: string[] = [];
  const re = /import\s+(?:type\s+)?[\s\S]*?from\s+['"]([^'"]+)['"]/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source))) {
    const spec = match[1];
    let resolved: string | null = null;
    if (spec.startsWith('./') || spec.startsWith('../')) {
      resolved = path.resolve(path.dirname(filePath), spec);
    } else if (spec.startsWith('@/domain/')) {
      resolved = path.join(DOMAIN_DIR, spec.slice('@/domain/'.length));
    }
    if (!resolved) continue;
    if (!resolved.endsWith('.ts')) resolved += '.ts';
    if (path.dirname(resolved) === DOMAIN_DIR && fs.existsSync(resolved)) {
      targets.push(resolved);
    }
  }
  return targets;
}

describe('src/domain 模块依赖图', () => {
  it('所有非测试模块之间不存在循环依赖（含 type import）', () => {
    const modules = collectDomainModules();
    const graph = new Map<string, string[]>();
    for (const mod of modules) {
      graph.set(mod, parseLocalDomainImports(mod));
    }

    const cycles: string[] = [];
    const stack: string[] = [];
    const onStack = new Set<string>();
    const visited = new Set<string>();

    function dfs(node: string) {
      visited.add(node);
      onStack.add(node);
      stack.push(node);

      for (const next of graph.get(node) ?? []) {
        if (onStack.has(next)) {
          const idx = stack.indexOf(next);
          cycles.push([...stack.slice(idx), next].map((p) => path.basename(p)).join(' -> '));
        } else if (!visited.has(next)) {
          dfs(next);
        }
      }

      stack.pop();
      onStack.delete(node);
    }

    for (const mod of modules) {
      if (!visited.has(mod)) dfs(mod);
    }

    expect(cycles).toEqual([]);
  });
});
