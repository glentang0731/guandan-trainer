#!/usr/bin/env bash
# 本地完整核对（与 CI 一致）：安装 → 测试+类型检查+构建 → 源码 lint → 关键文件存在性。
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
$PNPM run build

say "题库校验"
$PNPM run validate:data

say "源码 lint（不含 shadcn 生成目录 src/components/ui）"
$PNPM run lint:core

say "关键文件检查"
for f in AGENTS.md .cursor/rules/00-guandan-core.mdc docs/掼蛋训练器-需求文档-v3.0.md \
         docs/掼蛋训练器-开发计划-v3.0.md docs/规则基线与原方案修正.md \
         src/domain/guandanRules.ts src/data/questionBankStatus.ts; do
  if [ -f "$f" ]; then echo "OK  $f"; else echo "缺失 $f"; exit 1; fi
done

printf '\n核对通过。\n'
