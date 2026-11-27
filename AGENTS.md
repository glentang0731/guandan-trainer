# AGENTS.md — 掼蛋训练器（给 Cursor / 任何 AI 编码代理）

> 先读本文件，再读 `docs/handoff/00-先读我-交接总览.md`。本文件只放“每次改代码前都必须记住”的内容。

## 这是什么

手机优先的简体中文掼蛋**训练型 Web 应用**。用户 Glen 是掼蛋新手、没有牌友，想在碎片时间练 1–2 个月，之后能跟朋友打牌不拖后腿。
本地优先：**无后端、无账号、无数据库、无云同步**。技术栈：React 19 + TypeScript + Vite 7 + Tailwind 3，pnpm 11.25.0，Node ≥ 22.12，测试 Vitest 3.2.4。

## 常用命令（在项目根目录）

```bash
npx --yes pnpm@11.25.0 install --frozen-lockfile   # 安装；只认 pnpm-lock.yaml
npx --yes pnpm@11.25.0 dev                          # http://localhost:3000，端口被占会报错，不自动换
npx --yes pnpm@11.25.0 run build                    # = vitest run → tsc -b → vite build，交付前必须通过
npx --yes pnpm@11.25.0 run validate:data            # 只跑题库校验（src/data）
npx --yes pnpm@11.25.0 exec eslint <改过的文件>       # 对改动文件跑 lint
```

基线（交接时）：**60 项自动检查全部通过，`build` 通过**。完整 `eslint .` 有 8 个错误，全在 `src/components/ui/*`（shadcn 通用组件，历史遗留，非业务代码）；你改的文件不应新增 lint 错误。

## 不可违反的约束

1. **规则只有一个来源：`src/domain/guandanRules.ts`，版本 `guandan-competition-2022-v1`**（见 `docs/规则基线与原方案修正.md`，Glen 已书面确认）。
   - 不要为了让某道题“通过”而改规则；要改规则必须：升级 `RULESET_ID`、同步 `docs/规则基线与原方案修正.md`、更新测试、重新校验全部题库。
   - 页面、题库、牌桌都必须通过 `classifyHand / comparePatterns / canBeat` 判型，**禁止在组件里另写一套判型逻辑**。
2. **逢人配 = 红桃当前级牌**，身份只由“当前级牌 + 花色”推导（`isWildCard`、`src/lib/cardLevel.ts#getLevelBadge`）。**不要信任题目数据里的 `isWild` 字段**。
3. **所有牌操作按实体牌 ID（`card.id`）**，不能按“点数+花色”删牌——两副牌有重复面。
4. **不得写“最优”“最少手数”**，除非有可证明的求解器。当前理牌评分是“合法分组且手数 ≤ 参考上限”，文案已按此措辞，请保持。
5. **题库改动要换新 ID**（如 `a1-v3`）。进度按题目 ID 存在本地；复用旧 ID 会让用户继承已失效的通过状态。
6. **决策题（`decision`）保持关闭**，直到题目局面由规则引擎验证、答案可复算（见 `src/data/questionBankStatus.ts`）。不要为了“功能完整”重新打开。
7. **模拟牌桌保持关闭**，直到逢人配声明、牌型选择、AI 合法出牌全部接入 `guandanGame.ts`。
8. UI 一律**简体中文**；按手机竖屏（约 375px 宽）设计；可点区域至少 44px（现用 `min-h-11`）；颜色不能是唯一的状态标识（牌面用文字徽标“配”“级”）。
9. 不引入后端/账号/云存储，除非 Glen 明确改变范围。本地存储 key：`guandan_stats_v1`、`guandan_progress_v1`、`guandan_drafts_v1`（预留）。
10. 产品承诺要诚实：这是个人练习工具，不宣传“保证提升”。

## 改动后的完成标准

- `pnpm run build` 通过（含全部 Vitest）；新逻辑要有测试，新题要过 `validate:data`。
- 受影响文件 `eslint` 通过；`git diff --check` 无空白错误。
- 涉及页面的改动，在手机宽度下目测一遍（Chrome DevTools 375×812）。
- 更新 `TODO.md` 对应条目（写证据，不要只打勾），必要时更新 `README.md` 的“当前状态”。

## 目录速览

```
src/domain/     规则引擎(guandanRules)与动作状态机(guandanGame)——纯函数，无 React
src/data/       题库(理牌/记牌/决策)与校验；questionBankStatus 控制题库开关
src/lib/        storage(本地进度/关卡)、pokerData(兼容适配层+旧决策题)、cardLevel、simulationEngine(薄适配)
src/sections/   各页面：Home/Training/Progress/Cheatsheet/Arrange/Memory/Decision/Simulation
src/components/ CardView/CardTable/ArrangeRoundContext + ui/(shadcn)
src/types/      guandan.ts、simulation.ts
docs/           设计文档 v2.0、开发计划、规则基线、审查结论、里程碑报告；docs/handoff/ 为本交接包
```

详细代码地图见 `docs/handoff/02-架构与代码地图.md`。
