<p align="center">
  <img src="./build/icon.png" alt="PacketPal 应用图标" width="96" />
</p>

# PacketPal（报文伙伴）

一款支持 macOS 与 Windows 的 HTTP 接口测试工具，同时内置 MCP Server：既可以在桌面界面里手工发请求，也可以让 AI 客户端通过 MCP 直接操作同一份集合与环境。

> English: [README.md](./README.md)

## 下载

前往 [Releases 页面](https://github.com/TCYS0/PacketPal/releases/tag/v1.0.0) 下载 PacketPal 1.0.0：

| 平台    | 安装包                                                                                                             | 系统要求                    |
| ------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------- |
| macOS   | [PacketPal-1.0.0-arm64.dmg](https://github.com/TCYS0/PacketPal/releases/download/v1.0.0/PacketPal-1.0.0-arm64.dmg) | Apple Silicon（M 系列芯片） |
| Windows | [PacketPal-1.0.0-x64.exe](https://github.com/TCYS0/PacketPal/releases/download/v1.0.0/PacketPal-1.0.0-x64.exe)     | Windows 10/11 64 位         |

下载后可使用 [SHA256SUMS.txt](https://github.com/TCYS0/PacketPal/releases/download/v1.0.0/SHA256SUMS.txt) 校验安装包完整性。

> 当前安装包尚未进行正式代码签名和公证。macOS 首次打开如被 Gatekeeper 拦截，请在「系统设置 → 隐私与安全性」中允许运行；Windows 首次安装如出现 SmartScreen 提示，请确认文件来源后选择「仍要运行」。

## 界面预览

<p align="center">
  <img src="./docs/screenshots/main-light-zh.png" alt="PacketPal 浅色模式主界面" width="100%" />
</p>

<p align="center">
  <img src="./docs/screenshots/main-dark-zh.png" alt="PacketPal 深色模式主界面" width="100%" />
</p>

## 特点

- **纯本地**：集合、环境、历史、响应都以 JSON 文件存在本机，不需要账号、不上传数据。
- **一份数据、两个入口**：桌面应用与 MCP 服务（HTTP / stdio）读写同一个 `data.json`，AI 改了集合界面立刻可见，界面改了 AI 也能读到。
- **面向真实调试**：多标签编辑、`${VAR}` 变量插值、内置动态变量（`${$uuid}`、`${$timestamp}` 等）、请求体编辑、响应高亮、每个请求的响应历史。
- **方便协作**：导出成 JSON 交给同事；支持导入 PacketPal 文件、裸 `data.json`、Postman 集合 v2.0 / v2.1。
- **中英双语**：侧栏图标或「设置 → 外观 → 界面语言」一键切换，两个窗口同步生效。

## 功能一览

| 模块 | 能力                                                                                                 |
| ---- | ---------------------------------------------------------------------------------------------------- |
| 请求 | GET/POST/PUT/PATCH/DELETE/HEAD/OPTIONS，Header / Query / Path / Cookie，JSON、文本、表单、文件请求体 |
| 变量 | 全局变量始终生效，同名环境变量覆盖；输入 `${` 自动补全候选                                           |
| 集合 | 多级子集合、拖拽排序、右键菜单、搜索、定位当前请求                                                   |
| 响应 | 状态码、耗时、大小、响应头、Cookie，美化 / 原生 / 预览，复制为示例，按请求保留最近 N 次结果          |
| 历史 | 请求历史可设保留时长；响应历史单独文件存储                                                           |
| 设置 | 独立设置窗口，主题（跟随系统/浅色/深色）、标签页上限、响应历史条数、请求超时、界面语言               |
| MCP  | 随应用自动启动的 HTTP 服务 `127.0.0.1:3333/mcp`，或 `npm run mcp` 独立 stdio 进程                    |

## 运行环境

- macOS（Apple Silicon，通过 electron-builder 打包为 `.dmg`）
- Windows 10/11（x64，通过 electron-builder 打包为 NSIS `.exe` 安装程序）
- Node.js 22 及以上（仅开发时需要，仓库提供 `.nvmrc`）

## 快速开始

```bash
npm install
npm run dev          # Vite 开发服务器 + Electron 应用
npm run build        # 类型检查 + 构建到 dist/
npm run start        # 构建后启动应用
npm run dist:mac     # 打包 macOS .dmg 到 release/
npm run dist:win     # 打包 Windows x64 .exe 到 release/
npm run dist         # 同时打包 macOS 与 Windows 版本
npm run check        # 提交前检查：类型 + ESLint + Prettier
```

在 macOS 上开发时：若终端全局设置了 `ELECTRON_RUN_AS_NODE=1`，`dev`/`start`/`dist` 脚本已自动清除该变量；个别机器还需要为 GPU 进程加 `--no-sandbox`。

## 接入 AI 客户端（MCP）

两种传输共用同一份数据目录，按客户端支持的方式二选一。

**HTTP（Streamable HTTP）**——应用启动时自动开启：

```json
{
  "mcpServers": {
    "packetpal": { "url": "http://127.0.0.1:3333/mcp" }
  }
}
```

3333 被占用时会自动顺延，实际地址显示在「设置 → MCP 服务」。

**stdio（独立进程，无需打开应用窗口）**：

```json
{
  "mcpServers": {
    "packetpal": {
      "command": "node",
      "args": ["<项目目录>/src/main/mcp-stdio.cjs"]
    }
  }
}
```

工具清单见 [docs/MCP-服务.md](./docs/MCP-服务.md)。

## 数据存放位置

| 文件                          | 内容                                             |
| ----------------------------- | ------------------------------------------------ |
| `~/.packetpal/data.json`      | 集合、请求历史、环境、公共变量、设置             |
| `~/.packetpal/responses.json` | 响应历史（单独存放，避免频繁发送反复重写主文件） |

可用环境变量 `PACKETPAL_DATA_DIR` 覆盖目录（旧名 `APITEST_DATA_DIR` 仍兼容）；老版本 `~/.api-test-studio/data.json` 首次启动自动迁移。

> 导出文件里环境变量的值是原样写出的，含密钥时请先检查再分享。

## 文档

- [使用指南](./docs/使用指南.md)
- [架构说明](./docs/架构说明.md)
- [MCP 服务](./docs/MCP-服务.md)
- [数据格式](./docs/数据格式.md)
- [贡献指南](./CONTRIBUTING.md) · [更新日志](./CHANGELOG.md) · [安全政策](./SECURITY.md)

## 参与贡献

欢迎提交 issue 与 pull request。开发约定与提交规范见 [贡献指南](./CONTRIBUTING.md)；安全漏洞请按 [安全政策](./SECURITY.md) 私下反馈，不要开公开 issue；参与讨论请遵守 [行为准则](./CODE_OF_CONDUCT.md)。

## 许可

[MIT](./LICENSE) © 2026 PacketPal Contributors
