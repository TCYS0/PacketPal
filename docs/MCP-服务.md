# MCP 服务

PacketPal 同时是一个 MCP Server，让 AI 客户端直接读写本机的集合、环境与请求历史。两种传输共用 `mcp-core.cjs` 里的工具定义和同一份数据文件。

## 两种传输

|                  | HTTP（Streamable HTTP）                                   | stdio                                                |
| ---------------- | --------------------------------------------------------- | ---------------------------------------------------- |
| 入口             | 应用内自动启动                                            | `npm run mcp` 或 `node src/main/mcp-stdio.cjs`       |
| 地址             | `http://127.0.0.1:3333/mcp`                               | 进程标准输入输出                                     |
| 是否需要打开应用 | 是（默认随应用启动/退出）                                 | 否                                                   |
| 配置片段         | `{"url": "..."}`                                          | `{"command": "node", "args": [".../mcp-stdio.cjs"]}` |
| 适合             | Claude Desktop、Cursor、WorkBuddy 等支持远程 MCP 的客户端 | 本地 CLI / 需要随客户端拉起的场景                    |

HTTP 只绑定 `127.0.0.1`；端口被占用时从 3333 起最多顺延 10 个端口，实际地址在「设置 → MCP 服务」显示。可以在设置里关闭「随软件自动开启 / 关闭」，改为手动启动。

`serverInfo` 里的版本号从 `package.json` 读取，避免多处硬编码。

## 客户端配置

**HTTP**

```json
{
  "mcpServers": {
    "packetpal": {
      "url": "http://127.0.0.1:3333/mcp"
    }
  }
}
```

**stdio**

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

两种模式读写同一个 `PACKETPAL_DATA_DIR`（默认 `~/.packetpal`）。用 stdio 时可通过环境变量指定数据目录：

```bash
PACKETPAL_DATA_DIR=/tmp/packetpal-test node src/main/mcp-stdio.cjs
```

## 工具清单

| 工具                       | 作用                                                                 |
| -------------------------- | -------------------------------------------------------------------- |
| `http_request`             | 发送 HTTP 请求并返回响应，支持 `${var}` 与内置变量，自动写入请求历史 |
| `list_collections`         | 以树形结构列出集合与请求（子集合在 `children` 中）                   |
| `create_collection`        | 创建集合；`parentId` / `parentName` 可建子集合                       |
| `save_request`             | 保存请求到集合，支持按 id 或名称定位任意层级集合                     |
| `rename_collection`        | 重命名集合                                                           |
| `delete_collection`        | 删除集合（含子集合与请求）                                           |
| `rename_request`           | 重命名请求                                                           |
| `delete_request`           | 删除请求                                                             |
| `list_environments`        | 列出环境变量集与变量                                                 |
| `get_all_variables`        | 获取当前生效的全部变量（公共 + 环境）                                |
| `set_environment_variable` | 新增或修改环境变量                                                   |
| `get_history`              | 读取请求历史                                                         |
| `screenshot`               | 截取应用窗口或整个屏幕，返回 PNG 与保存路径                          |

### http_request 主要参数

| 参数                | 类型   | 说明                                                   |
| ------------------- | ------ | ------------------------------------------------------ |
| `url`               | string | 必填，支持 `${var}` 占位符                             |
| `method`            | string | 默认 GET；支持 GET/POST/PUT/PATCH/DELETE/HEAD/OPTIONS  |
| `headers` / `query` | object | 键值对                                                 |
| `body` / `bodyType` | string | 请求体与类型（`none` / `json` / `text` / `form`）      |
| `environment`       | string | 可选，环境变量集名称；公共变量始终生效，同名时环境覆盖 |
| `timeoutMs`         | number | 默认 30000                                             |

`${$timestamp}`、`${$uuid}`、`${$randomInt(6)}` 等内置变量在发送时生成，同一次请求内同名取值一致。

### screenshot

默认保存到「设置 → MCP 服务 → 截图保存目录」（留空则 `<数据目录>/screenshots`），调用时传入完整文件路径或目录可覆盖。返回值同时包含 PNG 图片内容与保存后的文件路径。

## 数据一致性

- MCP 写数据后通过 `onStoreChanged` 广播，已打开的工作台/设置窗口会立即刷新。
- 界面里的改动同样会写回 `data.json`，stdio 进程下次读取即最新。
- `responses.json` 只由界面写入，MCP 工具不产生响应历史记录；`http_request` 写的是 `data.json` 里的请求历史（`history`）。

## 排错

| 现象                       | 排查                                                                                    |
| -------------------------- | --------------------------------------------------------------------------------------- |
| 客户端连不上 HTTP          | 顶栏 MCP 状态是否为「在线」；「设置 → MCP 服务」里的实际端口；是否被防火墙/其它进程占用 |
| 端口被占用                 | 应用会自动顺延，按设置页显示的地址配置客户端                                            |
| stdio 读到的数据不是预期的 | 检查 `PACKETPAL_DATA_DIR` / `APITEST_DATA_DIR` 是否与界面一致                           |
| MCP 改了集合界面没变       | 确认 `onStoreChanged` 广播正常；可手动在界面里做一次操作触发 `reload()`                 |
