---
trigger: glob
globs: "src/data/**/*.ts, src/lib/storage.ts, src/lib/pokerData.ts"
description: "改题库或本地存档时的约束。Antigravity 在碰到这些文件时加载。"
---

# 题库与进度（src/data、src/lib/storage.ts）

- 题库开关在 `src/data/questionBankStatus.ts`。旧的手写决策题已删除，不要加回来。配合判断是 quiz 题型 `teamplay`，答案必须等于 `tableAI` 的决定。
- 理牌题（`arrangeQuestions.ts`）：用结构化 `GroupSpec` 生成 27 张实体牌，每手参考分组都要被引擎识别且全覆盖；`targetHands` 必须等于参考分组数；`explanation` 必须含“不代表已证明的全局最少手数”（`arrangeValidation.ts` 会强制检查）。
- 记牌题（`memoryQuestions.ts`）：题干和解析由 `renderCountQuestion` 从结构化场景生成，答案由数据复算，不允许手写与数据脱节的文字。
- 新题或改题要换新 ID（如 `a1-v3`），并更新 `storage.ts` 的 `LEVEL_CONFIGS`。旧 ID 的成绩不得继承到新题。
- 入门关卡只留给 12 道题，其余由每日训练排。每关所有题至少通过一次才解锁下一关；单题连续答对 3 次才为“掌握”，答错清零并降级。统计用本机自然日（`getLocalDateKey`）。
- 本地数据只有一个 key：`guandan_trainer_data`。只加字段时不升 `SCHEMA_VERSION`：默认值里给新字段一个值，读取时与默认值合并，并在 `storage.test.ts` 加一条完整旧存档的读取测试。改名、删字段、改含义才升级版本号并写迁移。
- 改完运行 `pnpm run validate:data`，再跑 `pnpm run build`。
