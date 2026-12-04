<p align="center">
  <img src="./build/icon.png" alt="PacketPal app icon" width="96" />
</p>

# PacketPal

An HTTP testing tool for macOS and Windows with a built-in MCP server — send requests from a clean native UI, or let an AI client drive the same collections through the Model Context Protocol.

> 中文文档：[README.zh-CN.md](./README.zh-CN.md) · [使用指南](./docs/使用指南.md) · [架构说明](./docs/架构说明.md)

## Download

Get PacketPal 1.1.0 from the [Releases page](https://github.com/TCYS0/PacketPal/releases/tag/v1.1.0):

| Platform | Installer                                                                                                          | Requirements              |
| -------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------- |
| macOS    | [PacketPal-1.1.0-arm64.dmg](https://github.com/TCYS0/PacketPal/releases/download/v1.1.0/PacketPal-1.1.0-arm64.dmg) | Apple Silicon（M-series） |
| Windows  | [PacketPal-1.1.0-x64.exe](https://github.com/TCYS0/PacketPal/releases/download/v1.1.0/PacketPal-1.1.0-x64.exe)     | Windows 10/11 64-bit      |

Use [SHA256SUMS.txt](https://github.com/TCYS0/PacketPal/releases/download/v1.1.0/SHA256SUMS.txt) to verify the downloaded installers.

> The current installers are not officially code-signed or notarized. If Gatekeeper blocks the macOS app, allow it in System Settings → Privacy & Security. If Windows SmartScreen warns about the installer, verify the file source and choose Run anyway.

## Screenshots

<p align="center">
  <img src="./docs/screenshots/main-light-en.png" alt="PacketPal light mode" width="100%" />
</p>

<p align="center">
  <img src="./docs/screenshots/main-dark-en.png" alt="PacketPal dark mode" width="100%" />
</p>

## Why PacketPal

- **Local-first.** Collections, environments, history and responses live in plain JSON files on your Mac. No account, no cloud sync, no telemetry.
- **One data source, two frontends.** The desktop app and the MCP server (HTTP or stdio) read and write the same `data.json`, so changes made by an AI assistant show up in the UI immediately, and vice versa.
- **Built for real API work.** Multi-tab editor, environment variables with `${VAR}` interpolation, built-in dynamic variables (`${$uuid}`, `${$timestamp}`, …), request body editor, response highlighting, and response history per request.
- **Interoperable.** Export collections to a JSON file and hand them to a teammate; import PacketPal files, raw `data.json`, or Postman collections v2.0 / v2.1.
- **Bilingual UI.** Switch between 简体中文 and English from the sidebar or Settings.

## Features

| Area        | What you get                                                                                                                    |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Requests    | GET/POST/PUT/PATCH/DELETE/HEAD/OPTIONS, headers, query, path, cookies, JSON / text / form / file bodies                         |
| Variables   | Global variables always apply; environment variables override them. Type `${` for autocomplete                                  |
| Collections | Nested collections, drag-to-reorder, right-click menus, search, locate active request                                           |
| Responses   | Status, time, size, headers, cookies, pretty/raw/preview views, copy as example, last N responses per request                   |
| History     | Request history with configurable retention; response history kept separately                                                   |
| Settings    | Independent settings window, themes (system/light/dark), tab limit, response history limit, request timeout, interface language |
| MCP         | Streamable HTTP on `127.0.0.1:3333/mcp` (auto-starts with the app) or standalone stdio via `npm run mcp`                        |

## Requirements

- macOS (Apple Silicon, packaged as `.dmg` with electron-builder)
- Windows 10/11 (x64, packaged as an NSIS `.exe` installer with electron-builder)
- Node.js 22 or newer for development (`.nvmrc` is provided)

## Getting started

```bash
npm install
npm run dev          # Vite dev server + Electron app
npm run build        # typecheck + production bundle into dist/
npm run start        # build and launch the packaged-equivalent app
npm run dist:mac     # build a macOS .dmg into release/
npm run dist:win     # build a Windows x64 .exe into release/
npm run dist         # build both macOS and Windows packages
```

Before opening a PR, run:

```bash
npm run check        # typecheck + ESLint + Prettier --check
```

Development notes on macOS: if your shell exports `ELECTRON_RUN_AS_NODE=1`, the `dev`/`start`/`dist` scripts already unset it. On some machines Electron also needs `--no-sandbox` for the GPU process.

## Connecting an AI client (MCP)

Both transports share the same data directory, so pick whichever your client supports.

**HTTP (Streamable HTTP)** — the app starts this automatically on launch:

```json
{
  "mcpServers": {
    "packetpal": {
      "url": "http://127.0.0.1:3333/mcp"
    }
  }
}
```

If port 3333 is occupied, PacketPal tries the next free port; the actual endpoint is shown in **Settings → MCP Server**.

**stdio (standalone, no app window needed)**:

```json
{
  "mcpServers": {
    "packetpal": {
      "command": "node",
      "args": ["<project>/src/main/mcp-stdio.cjs"]
    }
  }
}
```

`npm run mcp` starts the same stdio process directly. Available tools include `http_request`, `list_collections`, `create_collection`, `save_request`, `rename_collection`, `delete_collection`, `rename_request`, `delete_request`, `list_environments`, `get_all_variables`, `set_environment_variable`, `get_history` and `screenshot`. See [docs/MCP-服务.md](./docs/MCP-服务.md) (Chinese) for the full list.

## Where data lives

| File                          | Contents                                                                        |
| ----------------------------- | ------------------------------------------------------------------------------- |
| `~/.packetpal/data.json`      | Collections, request history, environments, global variables, settings          |
| `~/.packetpal/responses.json` | Response history (kept separate so frequent sends do not rewrite the main file) |

Override the directory with `PACKETPAL_DATA_DIR` (the legacy `APITEST_DATA_DIR` still works). The old `~/.api-test-studio/data.json` is migrated automatically on first launch.

> Export files contain environment variable values verbatim. If you keep tokens or passwords there, review the file before sharing it.

## Project layout

```
src/main/          Electron main process (CommonJS .cjs): IPC, HTTP sender, store, MCP servers
src/renderer/      React UI (TypeScript): App shell, components, hooks, i18n, styles
src/renderer/i18n.ts   English dictionary; Chinese source text is used as the key
build/             App icon sources and the macOS icon generator
docs/              Architecture, MCP, usage and data-format notes
```

See [docs/架构说明.md](./docs/架构说明.md) for the full module map.

## Contributing

Issues and pull requests are welcome. Read [CONTRIBUTING.md](./CONTRIBUTING.md) for the development setup, code conventions and commit style. Please report security issues privately as described in [SECURITY.md](./SECURITY.md).

## License

[MIT](./LICENSE) © 2026 PacketPal Contributors
