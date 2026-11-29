# 掼蛋训练器 — TODO（按 v3.0 开发计划）

> 阶段划分与验收标准见 `docs/掼蛋训练器-开发计划-v3.0.md`。打勾时写证据（测试数、命令、手机目测结果）。Manus 时期的旧清单在 `docs/legacy/TODO-v2.md`。

## 阶段 0 · 搭建（进行中）

- [x] 归档被 v3.0 取代的文档，删除 Manus 托管文件（`app.config.ts`、`public/manus-routes.json`、未用的 `src/pages/Home.tsx`、`allowedHosts`）。
- [x] 本地数据改为单个带版本信封 `guandan_trainer_data`（`schemaVersion: 1`），按 Glen 决定不迁移 Manus 旧数据。证据：`storage.test.ts` 新增 4 项。
- [x] 界面清理：理牌手牌按牌力排序（`src/lib/cardSort.ts`，2 项测试）；大王红、小王黑并显示中文；目标手数与已分进度合为一条；去掉“开发版”标识与内部术语。
- [x] PWA：manifest、PNG 图标（由 `public/icon.svg` 生成）、Service Worker 预缓存。证据：`vite preview` 下关闭服务器后刷新，页面仍可打开；375×812 下理牌题 27 张牌都在首屏。
- [x] CI：`.github/workflows/ci.yml` 跑 `build` + `lint:core`。
- [x] `AGENTS.md`、`.cursor/rules/*` 按 v3.0 更新。
- [x] 推送到 [glentang0731/guandan-trainer](https://github.com/glentang0731/guandan-trainer)，GitHub Pages 自动部署（`.github/workflows/deploy.yml`）。证据：首次部署因 Pages 尚未开启失败，开启后重跑成功；线上 https://glentang0731.github.io/guandan-trainer/ 可打开，Service Worker 已生效。
- [x] Glen 在手机上打开线上地址并添加到主屏幕（2026-11-30：试玩基本正常）。
- [x] 修复 Glen 反馈的“第一、二关出题重复”：原来每次从 3–4 道题里独立随机抽，刚做完的题有约 1/3 概率马上再出。改为 `src/lib/problemRotation.ts` 轮换出题，同一关每道题出过一遍才重复，新一轮开头不接上一题；理牌、记牌共用。证据：新增 4 项测试（每轮全覆盖、连续两题不重复各 200 次随机、题池缩小、关卡互不影响），共 68 项通过。

## 阶段 1 · 每日训练 + 生成式快测 + 课程

- [ ] 合法出牌生成器、手牌拆分器（两项共用底座）。
- [ ] 每日 25 分钟训练排程，取代逐关解锁（12 道入门题保留固定关卡）。
- [ ] 生成式快测（牌型识别、谁大谁小、能否压上）。
- [ ] 短课程。

## 阶段 2 · 随机发牌理牌 + 最少手数求解器

## 阶段 3 · 教练牌桌 + AI + 2000 局自对弈检查 + 复盘（含“双下”提前结束）

## 阶段 4 · 进贡/还贡/抗贡/升级 + 记牌回放 + “和朋友核对规则”页

## 阶段 5 · 弱项排程 + 导出/导入
