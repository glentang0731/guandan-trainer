---
trigger: glob
globs: "src/sections/**/*.tsx, src/components/**/*.tsx, src/App.tsx"
description: "改页面时的手机端和组件约定。Antigravity 在碰到这些文件时加载。"
---

# 界面（src/sections、src/components）

- 先按 375×812 的手机竖屏来。可点区域不小于 44px（现用 `min-h-11`）。底部有 Tab 栏，注意安全区。
- 外观是浅色清爽，牌桌和牌面区仍用深绿毡（Glen 2026-12-09 定的方案 B）。不要改回整页深绿，也不要引入新的界面库。
- `src/components/ui/*` 是 shadcn 生成物，非必要不改。
- 牌面一律用 `CardView` / `CardTable`，并传入 `level={题目级牌}`：红桃级牌显示金色“配”，其它花色级牌显示蓝色“级”。不要自己画牌或自己判断逢人配。
- 文案用简体中文、短句、讲人话。不写“最优”“保证提升”。
- 按钮用 `<button type="button">`。牌和图标按钮提供中文 `aria-label`。状态变化用 `role="status"`。
- 组件文件只导出组件。工具函数放 `src/lib/`，否则会触发 `react-refresh/only-export-components`。
- 组件测试用 `renderToStaticMarkup`（见 `src/components/CardView.test.tsx`）。项目没有 jsdom / Testing Library。要加交互测试，先说明并得到 Glen 同意再引入依赖。
- 没有 react-router。`App.tsx` 用 `tab + subPage` 切换。新的静态资源放 `public/`，并确认会被 Service Worker 预缓存。
