# AGENTS.md — 掼蛋训练器（给 Cursor、Antigravity 和任何 AI 编码代理）

> 换工具或新开对话时，先读 `docs/交接-给下一个代理.md`（现在到哪、什么先不要做）。然后读本文件，再读 `docs/掼蛋训练器-需求文档-v3.0.md` 与 `docs/掼蛋训练器-开发计划-v3.0.md`。本文件只放“每次改代码前都必须记住”的内容。`docs/handoff/` 是 Manus 交接时的历史资料，`docs/legacy/` 是已被 v3.0 取代的旧文档。
>
> Antigravity 自动加载本文件和 `.agents/rules/`，不加载 `.cursor/rules/`。改约束时两处一起改。不要另写一份内容相同的 `GEMINI.md`。

## 当前状态（2026-12-16，Glen 要求换到 Antigravity 时记下）

- 阶段 0–8 已完成。Glen 2026-12-14 把当时的线上版本当作稳定版，并暂停新功能。没有他开口，不要开工新阶段，也不要做下面“等他另说”的清单。
- 2026-12-16 Glen 另开了“产品优化”A–E 五个阶段（`docs/产品优化方案与分阶段计划.md`，按 A → B → C → D → E、每阶段一条分支、手机验收后合入）。阶段 A（0.1.1）已验收；阶段 B 在分支 `opt-b-hand-ux`。只做该文档里写了的事。
- 线上：https://glentang0731.github.io/guandan-trainer/ ，跟 GitHub `main` 一致。关于页只写开发者「Glen Tang」，不放邮箱、不放仓库链接，仓库没有开源许可证，不要加。
- 进度以开发计划第 9 节和 `TODO.md` 为准。`docs/handoff/` 不是待办。
- 等 Glen 另说再做：还贡题写明谁进贡、挑战档做出更接近的干扰项、队友配合“压了正好出完”的变体、拆不拆在对手报单报双时补选项、暂停到一半的今日训练里配合判断题可能换类别。残局题和更强的电脑玩家还没立项。
- 回复 Glen 用简体中文、讲人话。要他拍板的事单独列出，不要自己定规则或产品范围。

## 这是什么

手机优先的简体中文掼蛋**训练型 Web 应用（可添加到主屏幕、离线可用）**。用户 Glen 是掼蛋新手，每天练 20–30 分钟，目标是 1–2 个月后跟朋友打牌“过得去”。
本地优先：**无后端、无账号、无数据库、无云同步**。技术栈：React 19 + TypeScript + Vite 7 + Tailwind 3 + vite-plugin-pwa，pnpm 11.25.0，Node ≥ 22.12，测试 Vitest 3.2.4。

## 常用命令（在项目根目录）

```bash
npx --yes pnpm@11.25.0 install --frozen-lockfile   # 安装；只认 pnpm-lock.yaml
npx --yes pnpm@11.25.0 dev                          # http://localhost:3000，端口被占会报错，不自动换
npx --yes pnpm@11.25.0 run build                    # = vitest run → tsc -b → vite build，交付前必须通过
npx --yes pnpm@11.25.0 run lint:core                # 除 src/components/ui（shadcn 生成物）外的全部源码
npx --yes pnpm@11.25.0 run validate:data            # 只跑题库校验（src/data）
npx --yes pnpm@11.25.0 preview                      # 预览生产构建（含 Service Worker，用于验证离线）
bash scripts/verify-handoff.sh                      # 本地完整核对，与 CI 一致
```

CI（`.github/workflows/ci.yml`）在 push main 和 PR 时跑 `build` + `lint:core`。完整 `eslint .` 也通过。

## 不可违反的约束

1. **规则只有一个来源：`src/domain/guandanRules.ts`，版本 `guandan-competition-2022-v2`**（见 `docs/规则基线与原方案修正.md`，Glen 已书面确认）。
   - 不要为了让某道题“通过”而改规则；要改规则必须先问 Glen，再升级 `RULESET_ID`、同步规则基线文档、更新测试、重新校验全部题库。
   - 页面、题库、牌桌都必须通过 `classifyHand / comparePatterns / canBeat` 判型，**禁止在组件里另写一套判型逻辑**。
   - 三带二的“二”不能是大小王对子（Glen 2026-11-29 确认）。
2. **逢人配 = 红桃当前级牌**，身份只由“当前级牌 + 花色”推导（`isWildCard`、`src/lib/cardLevel.ts#getLevelBadge`）。**不要信任题目数据里的 `isWild` 字段**。
3. **所有牌操作按实体牌 ID（`card.id`）**，不能按“点数+花色”删牌——两副牌有重复面。
4. **不得写“最优”“最少手数”**，除非该结论由可证明的求解器给出且有测试。目前只有 `src/domain/handSolver.ts#solveHand` 的手数可以称为“最少手数”（与穷举对照测试见 `handSolver.test.ts`）；它的分法只是“一种最少手数的分法”，不是“最优打法”。
5. **题库改动要换新 ID**（如 `a1-v3`）。进度按题目 ID 存在本地；复用旧 ID 会让用户继承已失效的通过状态。
6. **决策题只以“配合判断”（quiz 题型 `teamplay`，阶段 8）的形式开放**：局面由出题器按规则引擎生成，判对错按教练思路、只用一眼分得出的局面，对的选项必须等于电脑玩家（`tableAI`）的决定，错的选项各有 `src/domain/teamplay.ts` 能核对的“不行的理由”（Glen 2026-12-14 定）。旧的手写决策题已删除，不要再加手写答案的决策题（见 `src/data/questionBankStatus.ts`）。
7. **教练牌桌在通过自动自对弈检查（2000 局无非法动作、无卡死）后才开放**（Glen 2026-11-29 同意）。检查在 `src/domain/selfPlay.checks/`，随 `build` 每次都跑；改了牌桌/电脑玩家后它不过就不能交付。
8. 进贡、还贡、抗贡、升级在范围内（阶段 4）：先做课程与小测，再接入牌桌；规则细节有疑问时列出来问 Glen。
9. UI 一律**简体中文**；按手机竖屏（约 375px 宽）设计；可点区域至少 44px（现用 `min-h-11`）；颜色不能是唯一的状态标识（牌面用文字徽标“配”“级”“大王”“小王”）。
10. 不引入后端/账号/云存储。本地数据只有一个 key：`guandan_trainer_data`（带 `schemaVersion` 的信封，见 `src/lib/storage.ts`）。Manus 时期的旧 key 按 Glen 决定直接丢弃，不迁移。
11. 产品承诺要诚实：这是个人练习工具，不宣传“保证提升”。
12. **存档只加字段，不升 `SCHEMA_VERSION`**（Glen 2026-12-08 定）。新字段在默认值里给值，读取时与默认值合并，并在 `storage.test.ts` 加一条完整旧存档的读取测试。升版本号会让手机上还没更新的旧版把新存档当成不认识的版本，下次保存时清空进度。只有改名、删字段、改含义这类破坏性变化才升级版本号并写迁移。

## 模型分工与交叉审查（Glen 2026-12-03 确认）

- 在 Cursor 里，规划、设计、开发默认用 Claude Opus 5.5。换到 Antigravity 后可以用那里提供的 Gemini 写代码。
- 凡是改到 `src/domain/`（规则引擎、出牌生成、求解器、牌桌 AI 等）的改动，合并前必须由**另一家**模型独立审查一遍。审查重点是：规则是否与基线 `guandan-competition-2022-v2` 一致、边界情况、测试是否真的覆盖到。Cursor 里这一家是 GPT-6.2（Glen 2026-12-12 由 GPT-5.6 改来的）。
- 审查意见修完后，再由第二家模型复核（Cursor 里是 Gemini Neon，Glen 2026-12-04 指定），确认修复到位并找新的问题。
- 如果当前环境里只有一家模型，改 `src/domain/` 之前先停下来问 Glen 谁来审查，不要自己审自己。
- 审查发现的问题要么修掉，要么写明不修的理由；审查结论和处理结果写进交付说明。审查意见如果涉及改规则，仍然先问 Glen。

## 改动后的完成标准

- `pnpm run build` 通过（含全部 Vitest）；`pnpm run lint:core` 通过；新逻辑要有测试，新题要过 `validate:data`。
- 改到 `src/domain/` 的，已按上一节完成交叉审查。
- `git diff --check` 无空白错误。
- 涉及页面的改动，在手机宽度下目测一遍（375×812）。
- 更新 `docs/掼蛋训练器-开发计划-v3.0.md` 的进度与 `TODO.md` 对应条目（写证据，不要只打勾）。
- 每个阶段在自己的分支上开发（如 `phase-4-match`），Glen 验收后再合并到 main（Glen 2026-12-05 确认）；文档小改可直接提交 main。
- 不 force push、不改写 main 历史。

## 目录速览

```
src/domain/     规则引擎(guandanRules)、动作状态机(guandanGame)、整局规则：升级/进贡/还贡/抗贡(guandanMatch)、出牌生成(moveGenerator)、出题(quiz)、最少手数(handSolver)、随机理牌(arrangeDeal)、电脑玩家(tableAI)、教练与复盘(tableCoach)、自动对打检验(selfPlay + selfPlay.checks/)、口诀目录与场景判定(sayings，阶段 7)、口诀题(sayingQuiz)、配合判断的“不行的理由”(teamplay，阶段 8)与配合判断题(teamplayQuiz)——纯函数，无 React
src/data/       题库(理牌/记牌/决策)与校验；questionBankStatus 控制题库开关
src/lib/        storage(本地数据信封/关卡)、cardSort(按牌力排序)、cardLevel、pokerData(兼容层)、dailyTraining(每日训练编排)
src/sections/   各页面：Home/Training/Progress/Cheatsheet/Lesson/Quiz/Arrange/RandomArrange/Memory/Decision/DailyTraining/CoachTable(教练牌桌)
src/components/ CardView/CardTable/ArrangeRoundContext/SayingCard + app/(通用零件) + ui/(shadcn)
public/         PWA 图标（由 public/icon.svg 生成）
docs/           v3.0 需求文档与开发计划、规则基线；handoff/ 与 legacy/ 为历史资料
```
