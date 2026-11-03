# 掼蛋训练器

手机优先的简体中文 React/TypeScript/Vite 训练型 Web 应用。本地优先，无账号、服务端、数据库、云同步或在线多人。

## 当前状态

当前仍是开发版，不是可信训练版的最终交付。Glen 已冻结 `guandan-competition-2022-v1`；牌型分类/比较、桌面状态机、规则速查、关卡解锁和记牌题校验共有 41 项 Vitest 检查通过。十道结构化计数题已可练（m1-v2 至 m10-v2，关卡 mem-1-v2 至 mem-3-v2，旧成绩不抵扣新题通过要求）；逢人配选择 UI、理牌参考解/最优手数、策略题和训练桌可用性仍未完成/校验，继续关闭。

详见 `TODO.md`、`docs/掼蛋训练器-产品设计文档-v2.0.md` 及 `docs/规则基线与原方案修正.md`。原交接说明保留于 `MANUS_HANDOFF.md`，其中规则与部分缺陷描述已经过时，不作为当前实现指令。

## 运行

使用 Node.js 22.12 或以上；项目固定 pnpm 11.25.0。无需任何 API key 或服务端环境变量。

```bash
npx --yes pnpm@11.25.0 install --frozen-lockfile
npx --yes pnpm@11.25.0 dev
```

Vite 固定监听 `0.0.0.0:3000`，端口占用时明确报错，不自动换端口。开发预览不等于发布。

```bash
npx --yes pnpm@11.25.0 run build
npx --yes pnpm@11.25.0 run lint
```

`dist/` 为静态输出。构建依次运行 Vitest、TypeScript 和 Vite；`pnpm validate:data` 对当前开放的十道计数题执行合法点数/库存/唯一答案/题面与解析一致性校验，理牌与策略题库仍未审核且在训练中心禁用。完整 lint 仍有 8 个错误、0 个警告，均来自原型自带的通用 UI 组件；新规则、动作、进度和页面代码没有对应 lint 错误，不绕过或静默禁用规则。

## 本次承接改动

保留原依赖锁定版本、主要页面和卡牌布局，统一旧镜像下载源。去掉仅供旧平台使用的 `kimi-plugin-inspect-react`，改用托管 TypeScript 诊断。包管理唯一有效锁为 `pnpm-lock.yaml`；历史 npm 锁归档在 `docs/legacy/`，不参与安装。安装脚本仅允许 esbuild，显式禁用当前环境不需的 fsevents。

已补充简体中文页面元数据、手机安全区、卡牌按钮语义/键盘焦点/中文读屏名称及文字选中标志。三个训练模式在“再来一题”时重置计时起点，不再把前题时间计入后一题。首页移除了夸大训练效果的承诺；训练中心默认仅开放结构化计数题，未经验证的理牌/决策题与未完成模拟局明确禁用。

## 数据与架构

原型仍使用 `localStorage` 中的 `guandan_stats_v1` 与 `guandan_progress_v1`；连续天数和近七日统计已改按本机自然日计算，重置会清除统计、进度与预留的草稿 key；schema 迁移、导入导出和草稿恢复仍待完成。浏览器存储按站点隔离，旧 Kimi 部署域名中的记录不会自动出现在 Manus 预览或新发布域名；后续可通过导出/导入迁移。

`src/domain/guandanRules.ts` 是当前冻结规则下的牌型分类/牌力比较和速查说明源；`src/domain/guandanGame.ts` 校验训练桌动作；`src/data/` 对当前开放的记牌题执行规则版本、库存和答案复算；`src/lib/` 暂以兼容适配器保留页面和本地存储。无后台或云同步。

## 素材

沿用现有界面配色及 `lucide-react` 图标；平台标识复用该库的 Dices 图标，不宣称原创 logo。对应许可证为 `public/lucide-LICENSE.txt`。
