# Manus 交接文档 — 掼蛋训练器 V1.2.6

> 本文档供 Manus Agent 阅读，帮助快速理解项目全貌和当前阻塞点。

---

## 1. 项目概述

**产品名**：掼蛋训练营  
**定位**：移动端优先的掼蛋扑克技能训练器  
**目标用户**：正在系统学习掼蛋的玩家（本项目为一位公司经营者个人定制）  
**当前版本**：V1.2.6  
**状态**：MVP 已完成验证，进入数据质量加固阶段

### 已完成功能
- **理牌工坊**：12 道关卡式理牌题，支持选牌、分手、逐手点评、最优解参考
- **记牌特训**：10 道记牌推理题（选择题型）
- **残局决策**：8 道决策题（选择题型）
- **模拟对局**：4 人随机发牌，AI 自动出单张（MVP）
- **进度系统**：关卡解锁、掌握计数、连续天数统计

### 核心交互截图
理牌模式：27 张牌 → 点击选牌 → 确认每手 → 提交 → 系统逐手判定合法性 + 最优解参考

---

## 2. 技术栈

```
React 18 + TypeScript + Vite + Tailwind CSS + shadcn/ui
数据持久化：localStorage（guandan_stats_v1, guandan_progress_v1）
部署：静态 HTML，部署到 k.ok.kimi.link
```

### 目录结构
```
src/
├── components/
│   ├── ui/                  # shadcn/ui 组件库
│   ├── CardView.tsx         # 扑克牌 UI 组件
│   └── CardTable.tsx        # 牌桌展示
├── lib/
│   ├── pokerData.ts         # ⚠️ 全部题目数据（约 900 行，当前最大痛点）
│   ├── storage.ts           # localStorage 持久化 + 进度计算
│   ├── simulationEngine.ts  # 模拟局引擎（MVP）
│   └── utils.ts             # 工具函数
├── sections/                # 各页面/模式组件
│   ├── ArrangeMode.tsx      # 理牌模式（最复杂交互）
│   ├── MemoryMode.tsx       # 记牌模式
│   ├── DecisionMode.tsx     # 决策模式
│   ├── SimulationMode.tsx   # 模拟对局
│   ├── TrainingPage.tsx     # 训练中心（关卡列表）
│   ├── HomePage.tsx         # 首页
│   ├── ProgressPage.tsx     # 进度统计
│   └── CheatsheetPage.tsx   # 规则速查
├── types/
│   ├── guandan.ts           # 核心类型定义
│   └── simulation.ts        # 模拟局类型
├── App.tsx                  # 路由中心
└── main.tsx
```

---

## 3. 已知阻塞性问题（P0 — 必须优先修复）

### P0-1: validateHand 的 rank 索引重叠

**文件**：`src/lib/pokerData.ts`（第 1~60 行左右）

```typescript
// 当前有问题的代码
const rankIdx = (r: string) => {
  if (r === '10') return 8;
  const i = '3456789JQKA'.indexOf(r);
  return i >= 0 ? i + (i >= 7 ? 1 : 0) : -1;
};
// rankIdx('10') === 8, rankIdx('J') === 8 ← 10 和 J 被视为同一 rank！
```

**影响**：连对/顺子/钢板验证中，10 和 J 的连续性判断错误。  
**修复**：改用明确的 rank 顺序数组：`['3','4','5','6','7','8','9','10','J','Q','K','A']`

### P0-2: 三带二/钢板不校验总张数

**文件**：`src/lib/pokerData.ts` — `validateHand` 函数

```typescript
// 当前代码只检查"有3张的rank"和"有2张的rank"，不检查总张数
if (rankWith3 && pairRanks.length > 0) {
  return { valid: true, type: '三带二' };
}
```

**影响**：6 张牌 `[A,A,A,K,Q,Q]` 会被误判为三带二（多出 K）。  
**修复**：`n === 5` 时才允许三带二，`n === 6` 时才允许钢板。

### P0-3: problemMap key 格式不一致

**文件**：`src/lib/storage.ts` — `updateProblemProgress` 函数

```typescript
// 保存时
const problemKey = `${levelKey}-${problemId}`;  // "arr-1-a1"
progress.problemMap[problemKey] = { ... };

// 读取时（reset 中）
const p = progress.problemMap[problemId];       // "a1"
// 永远读不到！streak 始终为 0
```

**影响**：连续正确 streak 从未被正确记录，掌握条件（连续3次正确）形同虚设。  
**修复**：统一使用 `problemId` 作为 key。

### P0-4: optimalHands 全部空置

**文件**：`src/lib/pokerData.ts` — 全部 12 道 ArrangeProblem

```typescript
{
  id: 'a1',
  optimalHands: [],  // ← 全部为空！
  optimalCount: 7,
  explanation: '...',
}
```

**影响**：系统无法结构化比对用户分法与最优解，只能依赖手工填写的 `optimalCount` 和 `explanation`（两者都极易出错）。  
**修复**：为每道题填充 `optimalHands` 结构化数据，格式见下文。

### P0-5: 12 道理牌题的数据全部经过人工修正但仍可能有问题

**文件**：`src/lib/pokerData.ts` — `arrangeProblems` 数组

**修正历史**：
- a1: optimalCount 9→7（八连对不存在）
- a2: optimalCount 6→5（用户发现更优解）
- a3: optimalCount 10→6（严重写错）
- a4: optimalCount 10→8
- a5: optimalCount 7→8（explanation 原声称"999+33三带二"不可能）
- a6: optimalCount 8→7
- a7: optimalCount 8→7
- a8: optimalCount 8→6
- a9: optimalCount 8→7
- a10: 保持 7（但原 explanation 声称"AAAAA 五头炸"不可能）
- a11: optimalCount 7→6（原 explanation 自承"不对"）
- a12: optimalCount 8→7

**建议**：用 Python 脚本穷举验证每道题的最优解，不要依赖人工验算。

---

## 4. 关键业务规则

### 4.1 掼蛋牌型规则（必须严格遵守）

| 牌型 | 构成 | 张数 | 示例 |
|------|------|------|------|
| 单张 | 任意1张 | 1 | A |
| 对子 | 同 rank 2张 | 2 | AA |
| 三张 | 同 rank 3张 | 3 | AAA |
| 三带二 | 三张 + 对子 | 5 | AAA + QQ |
| 顺子 | 连续5张单牌 | 5 | 34567 |
| 连对 | 连续对子，3~6对 | 6~12 | 334455 (3对) ~ JJQQKKAA (6对) |
| 钢板 | 连续两组三张 | 6 | 999 + 101010 |
| 炸弹 | 4+ 同 rank | 4~8 | AAAA, 888888 (6头炸) |
| 王炸 | 大小王 | 2 | JOKER + joker |

**关键规则**：
- 连对上限 **6 对**（12张），不可更多
- 红桃级牌 = "逢人配"，可替代任何非王牌（2 和王不能用逢人配替代）
- 级牌本身在比大小时大于 A，小于王
- 2 是最大的单张，不参与顺子/连对/钢板
- 钢板必须是**连续的两组三张**（如 999+101010），不能是 999+QQQ（不连续）

### 4.2 掌握条件

```
理牌：handCount <= optimalCount 且全部手牌合法 → correct
记牌/决策：answer === correctAnswer → correct
掌握：同一 problemId 连续 3 次 correct
```

**注意**：由于 P0-3（problemMap key 不一致），当前 streak 从未被正确记录。

### 4.3 关卡解锁

```
arr-1: 默认解锁
arr-2: arr-1 达到 passed 或 mastered
arr-3: arr-2 达到 passed 或 mastered
...以此类推
```

---

## 5. 推荐下一步工作（按优先级）

### Phase 1: 数据质量加固（1~2 周）

1. **修复 P0-1 ~ P0-3**（rankIdx、张数校验、problemMap key）
2. **编写 Python 最优解求解器**（在 sandbox 或本地运行）
   - 输入：27 张牌 + 级牌
   - 输出：optimalHands（结构化最优解）+ optimalCount
   - 算法：递归 + 剪枝，优先枚举炸弹/连对/钢板等大牌型
3. **用求解器重新验证全部 12 道题**
4. **填充 optimalHands 结构化数据**
5. **编写 `validateProblem` 脚本**
   - 检查：cards.length === 27
   - 检查：optimalHands 不为空
   - 检查：optimalHands 所有牌 === cards（集合相等）
   - 检查：每手 validateHand 通过
   - 检查：optimalCount === optimalHands.length
6. **将 validateProblem 集成到 build pipeline**

### Phase 2: 模拟局升级（2~3 周）

1. AI 支持对子、顺子、炸弹出牌
2. 实现跟牌逻辑（对子跟对子，顺子跟顺子）
3. 玩家 UI 支持多选牌（拖选/点击多选）
4. AI 基础策略（优先出小牌、保留炸弹）

### Phase 3: 体验优化（1 周）

1. 理牌模式支持"撤销单张"（从已分手牌移除单张）
2. 进度页增加每关详细数据
3. 首页口诀与当前关卡动态关联
4. 增加"提示"功能

---

## 6. 参考文档

- `掼蛋训练器-产品设计文档-v1.2.md` — 完整的设计文档，包含 5 Whys 根因分析、架构审计、缺陷清单、重构方案
- `README.md` — 项目基础信息

---

## 7. 部署说明

```bash
npm install
npm run build
# dist/ 目录即为静态站点，可直接部署
```

当前部署地址：https://kcox5evz32i7k.ok.kimi.link

---

*交接时间：2026-11-03*  
*交接方：Kimi Chat Agent*  
*接收方：Manus Agent*
