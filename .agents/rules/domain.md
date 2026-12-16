---
trigger: glob
globs: "src/domain/**/*.ts"
description: "改规则引擎、出牌、求解器、牌桌 AI 时的约束。Antigravity 在碰到 src/domain 时加载。"
---

# 规则引擎（src/domain）

- 这里是纯函数层：不得 import React、不得访问 `localStorage`、不得依赖 `src/sections` 或 `src/components`。
- 任何行为变更都先补测试，再改实现。不要让已有测试的语义退化。
- 冻结规则要点（出处 `docs/规则基线与原方案修正.md`）：
  - 两副 108 张，四家各 27；牌力 大王 > 小王 > 当前级牌 > A > K > … > 3 > 2。
  - 红桃级牌是逢人配：可按本牌使用，或替代任意非王牌（含 2），不能替代大小王。
  - 顺子恰好 5 张；连对恰好 3 对；钢板为两个连续点数各 3 张；A 可低（A-2-3-4-5）可高，不可循环（Q-K-A-2-3 非法）。
  - 炸弹层级：普通牌型 < 4 张炸弹 < 5 张炸弹 < 同花顺 < 6–10 张炸弹 < 四大天王。
  - 三带二的对子不能是大小王（Glen 已确认）。
  - 含逢人配的出牌必须保留替代声明（`WildAssignment`），同一组牌可能有多种合法声明，界面要让用户选择。
- 不合法时返回明确原因（`reason`），不要静默失败或抛异常。
- 动作状态机只通过 `validateGameAction / applyGameAction` 修改局面；非法动作不得改变状态。
- 进贡、还贡、抗贡、升级已在 `guandanMatch.ts` 实现（规则见 `docs/阶段4-整局规则草案.md`，Glen 2026-12-05 确认）。改动先补 `guandanMatch.test.ts`。赛事计分不做。
- 改了牌桌或电脑玩家后，`src/domain/selfPlay.checks/` 的 2000 副自动对打必须仍然零非法、零卡死。
