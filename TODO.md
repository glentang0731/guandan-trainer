# 掼蛋训练器 — TODO（按 v3.0 开发计划）

> 阶段划分与验收标准见 `docs/掼蛋训练器-开发计划-v3.0.md`。打勾时写证据（测试数、命令、手机目测结果）。Manus 时期的旧清单在 `docs/legacy/TODO-v2.md`。

## 阶段 0 · 搭建（已完成）

- [x] 归档被 v3.0 取代的文档，删除 Manus 托管文件（`app.config.ts`、`public/manus-routes.json`、未用的 `src/pages/Home.tsx`、`allowedHosts`）。
- [x] 本地数据改为单个带版本信封 `guandan_trainer_data`（`schemaVersion: 1`），按 Glen 决定不迁移 Manus 旧数据。证据：`storage.test.ts` 新增 4 项。
- [x] 界面清理：理牌手牌按牌力排序（`src/lib/cardSort.ts`，2 项测试）；大王红、小王黑并显示中文；目标手数与已分进度合为一条；去掉“开发版”标识与内部术语。
- [x] PWA：manifest、PNG 图标（由 `public/icon.svg` 生成）、Service Worker 预缓存。证据：`vite preview` 下关闭服务器后刷新，页面仍可打开；375×812 下理牌题 27 张牌都在首屏。
- [x] CI：`.github/workflows/ci.yml` 跑 `build` + `lint:core`。
- [x] `AGENTS.md`、`.cursor/rules/*` 按 v3.0 更新。
- [x] 推送到 [glentang0731/guandan-trainer](https://github.com/glentang0731/guandan-trainer)，GitHub Pages 自动部署（`.github/workflows/deploy.yml`）。证据：首次部署因 Pages 尚未开启失败，开启后重跑成功；线上 https://glentang0731.github.io/guandan-trainer/ 可打开，Service Worker 已生效。
- [x] Glen 在手机上打开线上地址并添加到主屏幕（2026-11-30：试玩基本正常）。
- [x] 修复 Glen 反馈的“第一、二关出题重复”：原来每次从 3–4 道题里独立随机抽，刚做完的题有约 1/3 概率马上再出。改为 `src/lib/problemRotation.ts` 轮换出题，同一关每道题出过一遍才重复，新一轮开头不接上一题；理牌、记牌共用。证据：新增 4 项测试（每轮全覆盖、连续两题不重复各 200 次随机、题池缩小、关卡互不影响），共 68 项通过。

## 阶段 1 · 每日训练 + 生成式快测 + 课程（已交付，待 Glen 手机验收）

- [x] 合法出牌生成器 `src/domain/moveGenerator.ts`（逢人配按最少用量替代，每种出法再用 `classifyHand` 复核）。证据：9 张小手牌与“穷举全部子集再判型”逐一一致（有/无上家牌两种）；1000 手随机 27 张牌全部合法且只用手里的实体牌 ID。手牌分解器按计划放在阶段 2。
- [x] 可重现出题：`src/domain/random.ts`（带种子的随机数），每道题只存“题型 + 种子”，同种子必出同一题。
- [x] 五种快速判断题 `src/domain/quiz.ts`：认牌型、比大小、能不能压、找出能压的牌、逢人配怎么用。证据：`quiz.test.ts` 每种 1000 道逐道由规则引擎复核；“找出能压的牌”前 150 道与穷举核对“要不起”；认牌型里“不成牌型”约占 20%–50%，“要不起”约占 10%–40%。
- [x] 6 节短课 `src/data/lessons.ts`（牌力与级牌、基本牌型、顺子连对钢板、炸弹、出牌和压牌、逢人配），要点文字取自 `RULES_OVERVIEW`/`PATTERN_GUIDE`/`PLAY_FLOW_RULES`；每个例子由引擎判型且只能有一种读法（`lessons.test.ts`）。进贡/还贡、升级两节留到阶段 4。
- [x] 每日训练 `src/lib/dailyTraining.ts` + `src/sections/DailyTraining.tsx`：短课 → 错题复习 → 热身 16 题 → 专项（理牌或记牌轮换）→ 实战 6 道“找出能压的牌”，约 25 分钟；“只练 10 分钟”为短课 + 热身 10 题 + 专项。新题型等对应短课学完才出；弱项（近 20 题正确率 < 70%）加倍出题；答错的题进复习队列，下节先复习。证据：`dailyTraining.test.ts` 7 项（连续三节无重复题、中断后从同一题继续、复习、弱项加量等）。
- [x] 新首页：一个主按钮（开始今天的训练 / 继续训练 / 再练一节）+“只练 10 分钟”，显示连续天数、已学短课、各项能力正确率与平均用时。
- [x] 本地数据升级到 `schemaVersion: 2`（新增 `training`），v1 数据自动补齐、不丢进度（`storage.test.ts`）。
- [x] 牌型按读法展示（三带二先三张后对子，顺子类从小到大，逢人配放在替代位置），`cardSort.test.ts`。
- [x] 375×812 浏览器目测：短课、热身答对/答错讲解、刷新后回到同一题、理牌嵌入训练、找出能压的牌（出牌/要不起/答错给示例）、当日小结、10 分钟短节。
- 已知取舍：“训练”页旧的固定关卡仍保留；错题复习会刻意让做错的题再出一次。
- 证据汇总：`pnpm run build` 93 项测试通过；`lint:core`、`validate:data`、`git diff --check` 通过。

## 阶段 2 · 随机发牌理牌 + 最少手数求解器

## 阶段 3 · 教练牌桌 + AI + 2000 局自对弈检查 + 复盘（含“双下”提前结束）

## 阶段 4 · 进贡/还贡/抗贡/升级 + 记牌回放 + “和朋友核对规则”页

## 阶段 5 · 弱项排程 + 导出/导入
