# 贡献指南

感谢你愿意改进 PacketPal。本文说明开发环境、代码约定与提交流程。

## 1. 准备环境

```bash
nvm use              # 读取 .nvmrc（Node 22）
npm install
npm run dev
```

`npm run dev` 会同时启动 Vite（`127.0.0.1:5173`）和 Electron。macOS 上若终端全局设置了 `ELECTRON_RUN_AS_NODE=1`，脚本已自动清除；若 GPU 进程崩溃，可在启动命令里追加 `--no-sandbox`。

用独立数据目录做测试，避免污染自己的真实数据：

```bash
PACKETPAL_DATA_DIR=/tmp/packetpal-test npm run dev
```

## 2. 提交前检查

```bash
npm run check        # typecheck + eslint + prettier --check
npm run build        # 类型检查 + 生产构建
npm run format       # 需要格式化时执行
```

请保证 `npm run check` 全绿再提 PR。项目使用 ESLint 9 flat config（`eslint.config.mjs`）与 Prettier（`.prettierrc.json`），`.editorconfig` 统一缩进与换行。

## 3. 代码结构

```
src/main/                 Electron 主进程，CommonJS（.cjs）
  index.cjs               IPC 路由、窗口管理、MCP 生命周期
  store.cjs               data.json 读写、默认值、历史清理
  responses.cjs           responses.json 响应历史
  http.cjs                发请求与变量插值
  transfer.cjs            导入导出（PacketPal / Postman）
  mcp-core.cjs            MCP 工具定义（HTTP 与 stdio 共用）
  mcp-http.cjs             Streamable HTTP 传输
  mcp-stdio.cjs           stdio 传输入口
  preload.cjs             contextBridge 暴露给渲染进程的 API
src/renderer/             React + TypeScript，Vite 构建
  App.tsx                 工作台编排（数据流与布局）
  hooks/useTabs.ts        标签页状态机
  i18n.ts                 语言状态与英文字典
  components/             纯展示组件与自绘控件
  tabModel.ts / prefs.ts / urlQuery.ts / collectionTree.ts / sidebarDrag.ts / dragTrack.ts
```

新增 IPC 时，`preload.cjs` 与 `types.ts` 里的 `Api` 接口要同步更新。

## 4. 界面约定（请勿破坏）

这些是长期积累的坑，改动界面时务必遵守：

- **不使用任何原生控件**：`select` 用 `components/Select.tsx`，选目录用 `components/DirPicker.tsx`，输入框/确认框用 `components/Modal.tsx`（Electron 不支持 `window.prompt`）。
- **不使用原生 `title` 提示**：一律写 `data-tip="..."`，由 `components/Tooltip.tsx` 的 `TooltipLayer` 统一渲染。
- 图标是自绘 SVG（见 `components/glyphs.tsx`），用 `currentColor` 跟随主题，尺寸 15×15。
- 浮层用 `createPortal` 挂到 `document.body` 并 `position: fixed`，否则会被工具栏的 `overflow` 裁切。
- 应用图标必须保留 macOS 版式留白（1024 画布内容区 824），源图在 `build/icon-fullbleed.png`，由 `build/inset_icon.swift` 生成。
- 退出逻辑不要 `event.preventDefault()` 拦 `before-quit`（SIGTERM 时进程会挂住）。

## 5. 国际化约定

界面文案统一经过 `t()`：

```ts
t('保存'); // 静态文案
t`已导出 ${count} 个请求`; // 带插值，用 tagged template
```

- **以中文原文作为 key**，模板串里的插值统一记作 `{0}`、`{1}`…；英文翻译集中写在 `src/renderer/i18n.ts` 的 `EN` 字典里。
- 中文环境直接返回原文，因此新增中文文案无需改字典也能正常显示；但请顺手补上对应英文。
- 不要在模块顶层调用 `t()`（那时 locale 还没初始化，切语言不会更新）。常量里存中文 key，渲染时再 `t(常量)`，并让缓存的 `useMemo` 依赖 `useLocale()`。
- 语言偏好存 `settings.language`（`zh-CN` / `en`），工作台与设置窗口通过 `useLocale()` 订阅变化。

## 6. 提交与 PR

- 提交信息用简短的中文一句话描述改动，例如 `响应区保存最近 N 次结果，支持历史回看与条数设置`；一个提交只做一件事。
- PR 描述里写清楚「改了什么、为什么、怎么验证」；涉及界面的改动请附截图或录屏。
- 不要提交 `data.json`、`responses.json`、`.env`、`dist/`、`release/`、`.dmg` 或本机绝对路径。
- 正式开源前请在 `package.json` 里补上 `repository` / `bugs` / `homepage` 三个字段，并在中英文 README 里补上仓库链接与 `git clone` 命令（当前仓库地址尚未确定，故意留空）。

## 7. 行为准则

参与讨论请遵守 [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md)。安全漏洞请按 [SECURITY.md](./SECURITY.md) 私下反馈，不要开公开 issue。
