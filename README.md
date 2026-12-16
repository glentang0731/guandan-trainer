# 掼蛋训练器

手机优先的简体中文掼蛋训练网页，可添加到手机主屏幕、离线使用。线上地址：https://glentang0731.github.io/guandan-trainer/ （push main 后自动部署）。每天练 20–30 分钟，帮助新手在 1–2 个月后跟朋友打牌过得去。本地优先：无账号、无服务端、无云同步，进度只存在本机浏览器。

## 当前状态

阶段 0–8 已完成。Glen 2026-12-14 把线上版本当作稳定版，并暂停新功能；没有他开口不要开工。规则冻结为竞技掼蛋 2022 版（`guandan-competition-2022-v2`，见 `docs/规则基线与原方案修正.md`）。进度见 `docs/掼蛋训练器-开发计划-v3.0.md` 第 9 节和 `TODO.md`。

开发前请先读 `AGENTS.md`。需求见 `docs/掼蛋训练器-需求文档-v3.0.md`，进度清单见 `TODO.md`。

## 运行

Node.js 22.12 或以上；项目固定 pnpm 11.25.0。

```bash
npx --yes pnpm@11.25.0 install --frozen-lockfile
npx --yes pnpm@11.25.0 dev        # http://localhost:3000
npx --yes pnpm@11.25.0 run build  # 测试 → 类型检查 → 打包到 dist/
npx --yes pnpm@11.25.0 run lint:core
npx --yes pnpm@11.25.0 preview    # 预览生产构建，可验证离线
```

`dist/` 是纯静态输出，任何静态托管都能部署。`bash scripts/verify-handoff.sh` 跑一遍与 CI 相同的完整核对。

## 素材

应用图标为本项目自绘（`public/icon.svg`，PNG 由 `@vite-pwa/assets-generator` 生成）。界面图标来自 `lucide-react`，许可证见 `public/lucide-LICENSE.txt`。
