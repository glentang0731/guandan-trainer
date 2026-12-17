import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const SRC_DIR = path.resolve(import.meta.dirname, '..');
const DOMAIN_DIR = path.resolve(import.meta.dirname);

function collectNonTestModules(dir: string): string[] {
  const result: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'selfPlay.checks') continue;
      result.push(...collectNonTestModules(fullPath));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name)) {
      result.push(fullPath);
    }
  }
  return result.sort();
}

function extractModuleSpecifiers(fileName: string, sourceText: string): string[] {
  const sf = ts.createSourceFile(fileName, sourceText, ts.ScriptTarget.Latest, true);
  const specifiers: string[] = [];

  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      specifiers.push(node.moduleSpecifier.text);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
      specifiers.push(node.moduleSpecifier.text);
    } else if (
      ts.isCallExpression(node)
      && node.expression.kind === ts.SyntaxKind.ImportKeyword
      && node.arguments.length === 1
      && ts.isStringLiteral(node.arguments[0])
    ) {
      specifiers.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  }

  visit(sf);
  return specifiers;
}

function resolveLocalModule(fromFile: string, specifier: string, knownModules: Set<string>): string | null {
  let base: string | null = null;
  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    base = path.resolve(path.dirname(fromFile), specifier);
  } else if (specifier.startsWith('@/')) {
    base = path.join(SRC_DIR, specifier.slice(2));
  }
  if (!base) return null;

  for (const candidate of [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
  ]) {
    if (knownModules.has(candidate)) return candidate;
  }
  return null;
}

function buildDependencyGraph(sources: Map<string, string>): Map<string, string[]> {
  const knownModules = new Set(sources.keys());
  const graph = new Map<string, string[]>();
  for (const [filePath, text] of sources.entries()) {
    const deps: string[] = [];
    for (const spec of extractModuleSpecifiers(filePath, text)) {
      const target = resolveLocalModule(filePath, spec, knownModules);
      if (target) deps.push(target);
    }
    graph.set(filePath, deps);
  }
  return graph;
}

function findCyclesInvolvingDomain(graph: Map<string, string[]>): string[] {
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
        const ring = [...stack.slice(idx), next];
        if (ring.some((p) => p.startsWith(`${DOMAIN_DIR}${path.sep}`))) {
          cycles.push(ring.map((p) => path.relative(SRC_DIR, p)).join(' -> '));
        }
      } else if (!visited.has(next)) {
        dfs(next);
      }
    }

    stack.pop();
    onStack.delete(node);
  }

  for (const mod of graph.keys()) {
    if (!visited.has(mod)) dfs(mod);
  }
  return cycles;
}

function loadSourceMap(): Map<string, string> {
  const modules = collectNonTestModules(SRC_DIR);
  const sources = new Map<string, string>();
  for (const mod of modules) {
    sources.set(mod, fs.readFileSync(mod, 'utf8'));
  }
  return sources;
}

describe('src/domain 模块依赖图', () => {
  it('所有涉及 src/domain 的非测试模块之间不存在循环依赖（含重导出、副作用、动态导入与跨目录引用）', () => {
    const graph = buildDependencyGraph(loadSourceMap());
    expect(findCyclesInvolvingDomain(graph)).toEqual([]);
  });

  it('反例守卫：能检出重导出、副作用导入、动态导入与跨目录形成的循环依赖', () => {
    const baseSources = loadSourceMap();
    const patternTextPath = path.join(DOMAIN_DIR, 'patternText.ts');
    const original = baseSources.get(patternTextPath)!;

    // 1. export ... from 重导出成环
    const withReExport = new Map(baseSources);
    withReExport.set(patternTextPath, `${original}\nexport { generateQuiz } from './quiz';\n`);
    expect(findCyclesInvolvingDomain(buildDependencyGraph(withReExport)).length).toBeGreaterThan(0);

    // 2. 副作用导入成环
    const withSideEffect = new Map(baseSources);
    withSideEffect.set(patternTextPath, `${original}\nimport './quiz';\n`);
    expect(findCyclesInvolvingDomain(buildDependencyGraph(withSideEffect)).length).toBeGreaterThan(0);

    // 3. 动态 import() 成环
    const withDynamicImport = new Map(baseSources);
    withDynamicImport.set(patternTextPath, `${original}\nexport const lazyQuiz = () => import('./quiz');\n`);
    expect(findCyclesInvolvingDomain(buildDependencyGraph(withDynamicImport)).length).toBeGreaterThan(0);

    // 4. 跨目录绕回 domain 成环（patternText -> lib/dailyTraining -> domain/quiz -> patternText）
    const withCrossDir = new Map(baseSources);
    withCrossDir.set(patternTextPath, `${original}\nimport '@/lib/dailyTraining';\n`);
    expect(findCyclesInvolvingDomain(buildDependencyGraph(withCrossDir)).length).toBeGreaterThan(0);
  });
});
