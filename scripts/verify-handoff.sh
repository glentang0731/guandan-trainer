#!/usr/bin/env bash
# 交接基线核对：安装 → 测试+类型检查+构建 → 交接相关文件 lint → 关键文件存在性。
# 用法：在项目根目录执行  bash scripts/verify-handoff.sh
set -euo pipefail

cd "$(dirname "$0")/.."
PNPM="npx --yes pnpm@11.25.0"

say() { printf '\n== %s ==\n' "$1"; }

say "环境"
node -v
node -e 'const [maj,min]=process.versions.node.split(".").map(Number); if (maj<22 || (maj===22 && min<12)) { console.error("需要 Node >= 22.12"); process.exit(1); }'

say "安装依赖（只认 pnpm-lock.yaml）"
$PNPM install --frozen-lockfile

say "构建：Vitest → tsc -b → vite build"
BUILD_LOG="$(mktemp)"
$PNPM run build 2>&1 | tee "$BUILD_LOG"
TESTS_LINE="$(grep -E '^\s*Tests\s' "$BUILD_LOG" | tail -1 || true)"
echo "测试汇总：${TESTS_LINE:-未找到}"
if ! echo "$TESTS_LINE" | grep -q "60 passed"; then
  echo "提示：测试数量不是 60。若你新增了测试，这是正常的；否则请检查。"
fi

say "题库校验"
$PNPM run validate:data

say "核心源码 lint（不含 shadcn 生成目录的 8 个已知错误）"
$PNPM exec eslint src/domain src/data src/lib src/sections src/components/CardView.tsx src/components/CardTable.tsx src/components/ArrangeRoundContext.tsx src/components/CardView.test.tsx

say "关键文件检查"
for f in AGENTS.md .cursor/rules/00-guandan-core.mdc docs/handoff/00-先读我-交接总览.md \
         docs/规则基线与原方案修正.md src/domain/guandanRules.ts src/data/questionBankStatus.ts; do
  if [ -f "$f" ]; then echo "OK  $f"; else echo "缺失 $f"; exit 1; fi
done

printf '\n交接基线核对通过。\n'
