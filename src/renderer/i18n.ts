/**
 * 界面文案（i18n）。
 *
 * 设计取舍：以中文原文作为 key（模板串里的插值统一记作 {0}、{1}…），
 * 这样源码里读到的就是最终中文文案，不必为每个字符串另造一套语义 key，
 * 也不会出现「改了文案但忘了同步 key」的漂移。英文翻译集中在本文件末尾。
 *
 * 用法：
 *   t('设置')                     // 静态文案
 *   t`已导出 ${count} 个请求`      // 带插值的文案（用 tagged template）
 *
 * locale 是模块级状态，切换时通过 useSyncExternalStore 通知窗口重渲染。
 * 语言偏好存在 data.json 的 settings.language 里，因此工作台、设置窗口、
 * 独立 stdio MCP 进程写数据时都能同步生效。
 */

import { useSyncExternalStore } from 'react';
import type { Locale } from './types';

export type { Locale } from './types';

export const LANGUAGES: { value: Locale; label: string }[] = [
  { value: 'zh-CN', label: '简体中文' },
  { value: 'en', label: 'English' },
];

let currentLocale: Locale = 'zh-CN';
const listeners = new Set<() => void>();

export function getLocale(): Locale {
  return currentLocale;
}

export function setLocale(locale: Locale): void {
  if (currentLocale === locale) return;
  currentLocale = locale;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** 在窗口根组件调用一次，语言变化时触发整棵子树重渲染 */
export function useLocale(): Locale {
  return useSyncExternalStore(subscribe, getLocale, getLocale);
}

/**
 * 翻译函数。既是普通函数也是模板标签：
 * - 中文环境：直接返回原文（把 {n} 还原成插值）
 * - 英文环境：查英文字典，未收录的条目退回中文
 */
export function t(input: string | TemplateStringsArray, ...args: unknown[]): string {
  if (typeof input === 'string') return render(input, args);
  const key = input.map((part, index) => part + (index < args.length ? `{${index}}` : '')).join('');
  return render(key, args);
}

function render(key: string, args: unknown[]): string {
  const template = currentLocale === 'en' ? (EN[key] ?? key) : key;
  return template.replace(/\{(\d+)\}/g, (_match, index: string) => {
    const value = args[Number(index)];
    return value === undefined || value === null ? '' : String(value);
  });
}

/** 简体中文字典无需定义：原文即文案。这里只收录英文翻译。 */
const EN: Record<string, string> = {
  // ---- 通用 ----
  '取消': 'Cancel',
  '确定': 'OK',
  '删除': 'Delete',
  '保存': 'Save',
  '创建': 'Create',
  '复制': 'Copy',
  '设置': 'Settings',
  '全局': 'Global',
  '在线': 'Online',
  '离线': 'Offline',
  '描述': 'Description',
  '值': 'Value',
  '名称': 'Name',
  '写法': 'Syntax',
  '说明': 'Description',
  '示例值': 'Example',
  '（空值）': '(empty)',
  '加载中…': 'Loading…',
  '读取中…': 'Loading…',
  '处理中…': 'Working…',
  '正在加载 PacketPal…': 'Loading PacketPal…',
  '正在加载设置…': 'Loading settings…',
  'PacketPal 设置': 'PacketPal Settings',
  '已复制': 'Copied',
  '复制失败': 'Copy failed',
  '带值复制': 'Copy with resolved values',
  '美化': 'Pretty print',
  '可视化编辑': 'Visual editor',
  '原生': 'Raw',
  '预览': 'Preview',
  '最新': 'Latest',
  '错误': 'Error',

  // ---- 工作台 / 标签页 ----
  '新建请求': 'New Request',
  '新建集合': 'New Collection',
  '新建子集合': 'New Subcollection',
  '集合名称': 'Collection name',
  '请求名称': 'Request name',
  '目标集合': 'Target collection',
  '请选择集合': 'Select a collection',
  '请选择': 'Select',
  '暂无可选项': 'No options',
  '保存请求': 'Save Request',
  '保存请求 (⌘S / Ctrl+S)': 'Save request (⌘S / Ctrl+S)',
  '在独立窗口中打开设置（⌘,）': 'Open settings in a separate window (⌘,)',
  '还没有打开的请求': 'No open requests',
  '有未保存的修改': 'Unsaved changes',
  '关闭标签': 'Close tab',
  '切换为左右布局': 'Switch to side-by-side layout',
  '切换为上下布局': 'Switch to stacked layout',
  '鼠标滚轮切换标签，右键查看更多操作': 'Scroll to switch tabs, right-click for more actions',
  '拖动调整左侧宽度，双击恢复默认': 'Drag to resize the sidebar, double-click to reset',
  '拖动调整请求/响应区域宽度，双击恢复默认': 'Drag to resize request/response width, double-click to reset',
  '拖动调整请求/响应区域高度，双击恢复默认': 'Drag to resize request/response height, double-click to reset',
  '{0} {1}{2}': '{0} {1}{2}',
  '（未保存）': ' (unsaved)',
  '最多同时打开 {0} 个标签页，先关掉几个再打开（可在设置里调整上限）':
    'At most {0} tabs can be open. Close a few first (change the limit in Settings).',
  '已达 {0} 个标签页上限，已关闭最旧的「{1}」': 'Reached the {0}-tab limit; closed the oldest tab "{1}".',
  '{0} 副本': '{0} Copy',
  '请输入请求名称': 'Enter a request name',
  '请输入子集合名称': 'Enter a subcollection name',
  '请先创建一个集合': 'Create a collection first',
  '已保存到集合': 'Saved to collection',
  '已创建请求，请输入名称': 'Request created. Enter a name.',
  '已保存': 'Saved',
  '加载失败：{0}': 'Load failed: {0}',
  '发送失败：{0}': 'Send failed: {0}',
  '保存失败：{0}': 'Save failed: {0}',
  '创建失败：{0}': 'Create failed: {0}',
  '重命名失败：{0}': 'Rename failed: {0}',
  '移动失败：{0}': 'Move failed: {0}',
  '排序失败：{0}': 'Reorder failed: {0}',
  '导出失败：{0}': 'Export failed: {0}',
  '导入失败：{0}': 'Import failed: {0}',
  '启动失败：{0}': 'Start failed: {0}',
  '操作失败：{0}': 'Operation failed: {0}',
  '打开失败：{0}': 'Open failed: {0}',
  '无法读取该目录：{0}': 'Cannot read this directory: {0}',
  '无法读取目录：{0}': 'Cannot read directory: {0}',
  '子集合已创建': 'Subcollection created',
  '集合已创建': 'Collection created',
  '集合已移动到目标集合': 'Collection moved into the target collection',
  '集合已移到根目录': 'Collection moved to root',

  // ---- 集合树 / 侧栏 ----
  '集合': 'Collections',
  '搜索请求…': 'Search requests…',
  '定位当前打开的请求': 'Locate the active request',
  '定位当前请求': 'Locate active request',
  '全部收起': 'Collapse all',
  '全部展开': 'Expand all',
  '一键展开': 'Expand all',
  '一键收起': 'Collapse all',
  '展开历史记录': 'Expand request history',
  '收起历史记录': 'Collapse request history',
  '导入 / 导出请求': 'Import / export requests',
  '暂无集合，点击“＋集合”创建': 'No collections yet — click “＋ Collection” to create one',
  '已收起全部 {0} 个集合': 'Collapsed all {0} collections',
  '已展开全部 {0} 个集合': 'Expanded all {0} collections',
  '还没有集合': 'No collections yet',
  '当前请求还没保存到集合，无法定位': 'This request is not saved to a collection yet',
  '当前请求不在任何集合里': 'This request is not in any collection',
  '{0}\n拖动可调整顺序，拖到集合中间可变成子集合':
    '{0}\nDrag to reorder; drop onto the middle of a collection to make it a child',
  '拖动可调整顺序，或移动到其他集合': 'Drag to reorder or move to another collection',
  '删除集合': 'Delete collection',
  '删除请求': 'Delete request',
  '删除集合「{0}」及其子集合和请求？': 'Delete collection "{0}" with all its subcollections and requests?',
  '删除请求「{0}」？': 'Delete request "{0}"?',
  '重命名集合': 'Rename collection',
  '重命名请求': 'Rename request',
  '设置颜色': 'Set color',
  '设置集合颜色': 'Set collection color',
  '设置失败：{0}': 'Failed to set: {0}',
  '为「{0}」选择一个标记色：': 'Pick a color for "{0}":',
  '无颜色': 'No color',
  '集合颜色已更新': 'Collection color updated',
  '已清除集合颜色': 'Collection color cleared',
  '橙': 'Orange',
  '红': 'Red',
  '黄': 'Yellow',
  '绿': 'Green',
  '青': 'Cyan',
  '蓝': 'Blue',
  '紫': 'Purple',
  '粉': 'Pink',
  '父集合：{0}': 'Parent collection: {0}',
  '在此新建请求': 'New request here',
  '导出该集合…': 'Export this collection…',
  '导出全部请求…': 'Export all requests…',
  '导出当前集合…': 'Export current collection…',
  '导入请求文件…': 'Import request file…',
  '打开请求': 'Open request',
  '复制请求': 'Duplicate request',
  '重命名': 'Rename',
  '关闭': 'Close',
  '关闭其他': 'Close others',
  '关闭右侧': 'Close to the right',
  '关闭全部': 'Close all',
  '已导出 {0} 个集合、{1} 个请求': 'Exported {1} requests in {0} collections',
  '已导入 {0} 个集合、{1} 个请求': 'Imported {1} requests in {0} collections',
  '，新增 {0} 个环境': ', {0} environments added',
  '，{0} 个同名环境已合并变量': ', {0} same-named environments merged',
  '已导出「{0}」：{1} 个请求': 'Exported "{0}": {1} requests',
  '导入完成': 'Import complete',

  // ---- 历史记录 ----
  '历史记录': 'History',
  '历史记录保留：{0}': 'History retention: {0}',
  '永久保留': 'Keep forever',
  '近 {0} 小时': 'Last {0} hours',
  '近 {0} 天': 'Last {0} days',
  '暂无历史记录': 'No history yet',
  '{0}暂无历史记录': 'No history in {0}',
  '清空': 'Clear',
  '{0}\n状态 {1} · 耗时 {2} ms': '{0}\nStatus {1} · {2} ms',
  '请求失败': 'Request failed',
  '刚刚': 'Just now',
  '{0} 分钟前': '{0} min ago',
  '{0} 小时前': '{0} h ago',
  '{0} 天前': '{0} d ago',

  // ---- 环境与变量 ----
  '变量管理': 'Variables',
  '全局变量：不依赖环境，选了环境也会叠加生效': 'Global variables apply in every environment',
  '内置变量：发送时自动生成，无需保存': 'Built-in variables are generated when sending — no need to save',
  '内置变量': 'Built-in variables',
  '${变量名}': '${variableName}',
  '${$变量名}': '${$builtInName}',
  '${$uuid}': '${$uuid}',
  '${$randomInt(6)}': '${$randomInt(6)}',
  '${CRM_HOST}': '${CRM_HOST}',
  '${': '${',
  '，例如': ', e.g. ',
  '；输入': '; type ',
  '已复制 {0}': 'Copied {0}',
  '{0}已复制': '{0} copied',
  '参数名': 'Key',
  '参数值': 'Value',
  '启用该变量': 'Enable this variable',
  '复制变量': 'Copy variable',
  '删除变量': 'Delete variable',
  '在请求中用 ': 'In a request, use ',
  ' 引用变量，例如 ': ' to reference a variable, e.g. ',
  '；输入 ': '; type ',
  ' 会自动提示已有变量。': ' to autocomplete existing variables.',
  '内置变量在发送时自动生成，写法 ': 'Built-in variables are generated at send time. Syntax: ',
  '，例如 ': ', e.g. ',
  '、': ', ',
  '；同一次请求内同名变量取值一致，无需保存。': '; the same name resolves to the same value within one request.',
  '全局变量不依赖环境：在请求中用 ': 'Global variables are environment-independent: use ',
  ' 引用，选任何一个环境都会叠加生效；与环境变量同名时，以环境的值为准。':
    ' in a request. They apply on top of any environment; an environment variable with the same name wins.',
  '共 {0} 个变量': '{0} variables',
  '共 {0} 个内置变量 · 点击任意一行复制写法': '{0} built-in variables · click any row to copy its syntax',
  '保存全局': 'Save globals',
  '保存环境': 'Save environment',
  '＋ 新建环境': '＋ New environment',
  '⚙ 管理环境…': '⚙ Manage environments…',
  '选择环境变量集；全局变量始终生效': 'Choose an environment; global variables always apply',
  '环境变量集': 'Environment sets',
  '全局变量不依赖环境，选了环境也会叠加生效': 'Global variables apply in every environment',
  '删除环境': 'Delete environment',
  '确定删除环境「{0}」？该环境的变量会一并移除。': 'Delete environment "{0}"? Its variables will be removed too.',
  '新建环境': 'New environment',
  '环境名称': 'Environment name',
  '环境：{0}': 'Environment: {0}',
  '全局：{0} 个变量': 'Global: {0} variables',
  '环境：{0}{1}（{2} 个变量）': 'Environment: {0}{1} ({2} variables)',
  ' + 全局 {0}': ' + {0} globals',
  '当前没有公共参数，可在下方添加请求级参数。': 'No common parameters yet — add request-level parameters below.',
  '点击变量插入到请求体': 'Click a variable to insert it into the body',
  '当前环境没有变量': 'No variables in the current environment',
  '启用该参数': 'Enable this parameter',
  '复制参数': 'Copy parameter',
  '删除参数': 'Delete parameter',
  '切换参数描述列': 'Toggle the description column',
  '字段描述': 'Field description',
  '批量补全': 'Bulk fill',
  '智能填充参数值': 'Smart value fill',
  '✦ 智能填充': '✦ Smart fill',

  // ---- 请求编辑器 ----
  '完整地址': 'Full URL',
  '历史地址': 'Recent URLs',
  '可直接编辑': 'Editable',
  '把 ${变量} 与 ${$内置变量} 换成实际值后再复制': 'Copy after resolving ${variable} and ${$builtIn} placeholders',
  '该请求不发送请求体。': 'This request has no body.',
  '选择请求方法': 'Select HTTP method',
  '输入请求 URL，例如 https://httpbin.org/get 或 ${baseUrl}/users':
    'Enter a request URL, e.g. https://httpbin.org/get or ${baseUrl}/users',
  '发送中…': 'Sending…',
  '发送': 'Send',
  '请求体格式': 'Body format',
  '参数助手': 'Parameter helper',
  '提示：当前内容不是 JSON 对象，若需高亮请使用 JSON 格式。':
    'Tip: the content is not a JSON object — switch to JSON format for highlighting.',

  // ---- 响应查看器 ----
  '实时响应': 'Live response',
  '响应头{0}': 'Headers{0}',
  '实际请求': 'Actual request',
  '控制台': 'Console',
  '请求中…': 'Requesting…',
  '这个请求保存的最近几次响应，可点开查看': 'Recent responses saved for this request — click to open',
  '保存到集合后才会记录响应历史': 'Save the request to a collection to keep response history',
  '响应内容格式': 'Response format',
  '响应内容编码': 'Response encoding',
  '复制响应内容': 'Copy response body',
  '保存为响应示例': 'Save as response example',
  '响应体过大，历史记录只保留了前面一段；需要完整内容请重新发送。':
    'The response body was too large; history kept only the beginning. Send again for the full content.',
  '正在等待响应…': 'Waiting for response…',
  '填写请求 URL 后点击「发送」，响应会显示在这里': 'Enter a request URL and click Send — the response appears here',
  '响应头': 'Headers',
  '响应中没有 Cookie': 'No cookies in the response',
  '请求 URL': 'Request URL',
  '响应类型': 'Response type',
  '响应状态': 'Response status',
  '响应历史': 'Response history',
  '最近 {0} 次': 'Last {0}',
  '暂无记录': 'No records',
  '发送一次请求后，这里会保留最近几次的结果': 'Send a request — the most recent results are kept here',
  '保存到集合后，响应结果才会记录下来': 'Save the request to a collection to record responses',
  '已清除该请求的响应历史': 'Response history cleared for this request',
  '正在查看历史响应': 'Viewing a historical response',
  '回到最新': 'Back to latest',

  // ---- 设置页 ----
  '外观': 'Appearance',
  '界面主题、显示与标签页': 'Theme, display and tabs',
  '请求': 'Request',
  '超时与发送行为': 'Timeout and sending',
  '变量': 'Variables',
  '内置变量清单': 'Built-in variable reference',
  '数据与历史': 'Data & History',
  '导入导出、历史与存储': 'Import/export, history and storage',
  'MCP 服务': 'MCP Server',
  'AI 调用能力': 'AI integration',
  '关于': 'About',
  '版本与运行环境': 'Version and runtime',
  '跟随系统': 'Follow system',
  '随 macOS 外观自动切换': 'Switch automatically with macOS appearance',
  '浅色': 'Light',
  '始终使用浅色界面': 'Always use the light theme',
  '深色': 'Dark',
  '始终使用深色界面': 'Always use the dark theme',
  '1 小时': '1 hour',
  '6 小时': '6 hours',
  '12 小时': '12 hours',
  '1 天': '1 day',
  '3 天': '3 days',
  '7 天': '7 days',
  '5 个': '5',
  '8 个': '8',
  '10 个': '10',
  '15 个': '15',
  '20 个': '20',
  '30 个': '30',
  '不限制': 'Unlimited',
  '不保存': 'Do not save',
  '1 条': '1',
  '3 条': '3',
  '5 条': '5',
  '10 条': '10',
  '20 条': '20',
  '50 条': '50',
  '{0} 小时': '{0} hours',
  '超时时间需在 1000 - 600000 毫秒之间': 'Timeout must be between 1000 and 600000 ms',
  '已保存超时时间': 'Timeout saved',
  '主题': 'Theme',
  '深色模式对全部界面生效，包括地址栏、代码区与弹窗。':
    'Dark mode applies everywhere, including the URL bar, editors and dialogs.',
  '标签页': 'Tabs',
  '同时打开上限': 'Maximum open tabs',
  '标签页数量不限制': 'No limit on open tabs',
  '最多同时打开 {0} 个标签页': 'At most {0} open tabs',
  '请求超时': 'Request timeout',
  '超过该时长未响应则判定为超时，单位毫秒（1000 - 600000）。':
    'Requests that take longer are aborted. In milliseconds (1000 - 600000).',
  '点击任意一行可复制该写法。': 'Click any row to copy its syntax.',
  '环境变量': 'Environment variables',
  '当前变量集': 'Active variable set',
  '导入导出': 'Import / Export',
  '导出请求': 'Export requests',
  '导出全部…': 'Export all…',
  '导入请求': 'Import requests',
  '选择文件…': 'Choose file…',
  '每个请求保留条数': 'Responses kept per request',
  '已关闭响应历史保存': 'Response history is disabled',
  '每个请求保留最近 {0} 次响应': 'Keep the last {0} responses per request',
  '保留时长': 'Retention period',
  '历史保留时长已更新': 'History retention updated',
  '清空历史': 'Clear history',
  '立即删除全部历史记录，不可恢复。': 'Delete all history records immediately. This cannot be undone.',
  '历史记录已清空': 'History cleared',
  '存储': 'Storage',
  '数据文件': 'Data file',
  '集合、环境、历史与设置都存在这个文件里。': 'Collections, environments, history and settings live in this file.',
  '版本': 'Version',
  'macOS HTTP 测试工具，同时对外提供 MCP 能力。': 'A macOS HTTP testing tool that also exposes an MCP server.',
  '数据目录': 'Data directory',
  '可用环境变量 PACKETPAL_DATA_DIR 覆盖。': 'Can be overridden with the PACKETPAL_DATA_DIR environment variable.',
  'MCP 入口脚本': 'MCP entry script',
  'stdio 模式独立运行时可指向此脚本。': 'Point standalone stdio clients to this script.',
  '把集合、请求、环境变量与公共变量导出成一个 JSON 文件，别人在 PacketPal 里导入就能拿到同样的接口；不包含响应历史、截图与本地设置。环境变量的值会原样导出，含密钥时请注意接收方。':
    'Export collections, requests, environments and global variables to a JSON file that others can import into PacketPal. Response history, screenshots and local settings are not included. Variable values are exported as-is — be careful with secrets.',
  '支持 PacketPal 导出的文件，也能识别 Postman 集合（v2.0 / v2.1）。导入的集合追加到现有列表，不会覆盖已有请求；同名环境只补缺失的变量。':
    'Accepts PacketPal export files and Postman collections (v2.0 / v2.1). Imported collections are appended; existing requests are never overwritten. Same-named environments only gain missing variables.',

  // ---- MCP 面板 ----
  '<项目目录>/src/main/mcp-stdio.cjs': '<project>/src/main/mcp-stdio.cjs',
  '<数据目录>': '<data-dir>',
  '已开启：MCP 随软件自动启停': 'On: MCP starts and stops with the app',
  '已关闭：软件启动时不再自动开启 MCP': 'Off: MCP no longer starts with the app',
  '端口必须是 1-65535 的数字': 'Port must be a number between 1 and 65535',
  'MCP 服务已停止': 'MCP server stopped',
  'MCP 服务已启动': 'MCP server started',
  '运行中': 'Running',
  '未运行': 'Stopped',
  '启动后：http://127.0.0.1:{0}/mcp': 'Endpoint: http://127.0.0.1:{0}/mcp',
  'HTTP 传输（Streamable HTTP）': 'HTTP transport (Streamable HTTP)',
  '在应用内启动 MCP Server，AI 客户端通过本地 HTTP 连接。适合 Claude Desktop、Cursor、WorkBuddy 等。':
    'Run the MCP server inside the app so AI clients connect over local HTTP. Works with Claude Desktop, Cursor, WorkBuddy and others.',
  '随软件自动开启 / 关闭': 'Start / stop with the app',
  'PacketPal 启动时自动开启 MCP，退出时自动关闭；默认端口被占用会自动顺延。':
    'MCP starts when PacketPal opens and stops on quit. If the default port is taken, the next free port is used.',
  '已关闭：软件启动时不再自动开启 MCP，需要时可在此手动启动。':
    'Off: MCP does not start with the app; you can start it manually here.',
  '点击关闭自动启动': 'Click to disable auto-start',
  '点击开启自动启动': 'Click to enable auto-start',
  '停止服务': 'Stop server',
  '启动服务': 'Start server',
  '客户端配置 · HTTP': 'Client config · HTTP',
  'HTTP 配置': 'HTTP config',
  '支持远程 MCP 的客户端可直接填写 URL：': 'Clients that support remote MCP can use this URL directly:',
  '客户端配置 · stdio': 'Client config · stdio',
  'stdio 配置': 'stdio config',
  '无需启动软件，独立进程直接读写同一份数据：': 'No need to launch the app — a standalone process reads the same data:',
  '截图保存目录': 'Screenshot directory',
  'MCP 的': 'The MCP ',
  '工具截图默认保存到此目录；调用时传入': ' tool saves screenshots here by default; pass ',
  '参数（完整文件路径或目录）可覆盖此设置。': ' (a full file path or directory) when calling to override it.',
  '留空使用默认：{0}/screenshots': 'Leave empty to use the default: {0}/screenshots',
  '浏览目录…': 'Browse…',
  '打开目录': 'Open directory',
  '当前生效：': 'Active: ',
  '数据存储': 'Data storage',
  '集合、历史与环境保存在本机，MCP 工具与应用共享此文件：':
    'Collections, history and environments are stored locally; MCP tools and the app share this file:',
  '选择截图保存目录': 'Choose screenshot directory',
  '截图保存目录已更新': 'Screenshot directory updated',

  // ---- 内置变量说明 ----
  '毫秒时间戳': 'Millisecond timestamp',
  '秒级时间戳': 'Second timestamp',
  '日期 yyyy-MM-dd': 'Date yyyy-MM-dd',
  '时间 HH:mm:ss': 'Time HH:mm:ss',
  '日期时间 yyyy-MM-dd HH:mm:ss': 'Date-time yyyy-MM-dd HH:mm:ss',
  '自定义格式的当前时间': 'Current time in a custom format',
  '年': 'Year',
  '月（两位）': 'Month (2 digits)',
  '日（两位）': 'Day (2 digits)',
  '时（两位）': 'Hour (2 digits)',
  '分（两位）': 'Minute (2 digits)',
  '秒（两位）': 'Second (2 digits)',
  '无横线 UUID': 'UUID without hyphens',
  '指定位数的随机整数': 'Random integer with N digits',
  '指定区间的随机整数': 'Random integer in a range',
  '指定位小数的随机小数': 'Random decimal with N places',
  '指定位数的随机字母数字': 'Random alphanumeric string of length N',
  '指定位数的随机十六进制': 'Random hex string of length N',
  '随机 true / false': 'Random true / false',
  '随机手机号': 'Random phone number',
  '随机邮箱': 'Random email',
  '随机 IPv4': 'Random IPv4 address',

  // ---- 目录选择 ----
  '选择目录': 'Choose directory',
  '选择此目录': 'Choose this directory',
  '磁盘根目录': 'Disk root',
  '回到上一级目录': 'Go to parent directory',
  '此目录下没有子文件夹': 'No subfolders in this directory',
  '当前目录': 'Current directory',

  // ---- 与表达式拼接的文案碎片 ----
  // JSX 里 <code>…</code> 与变量插值会把句子切开，这些片段单独收录。
  '内置变量在发送时自动生成，写法': 'Built-in variables are generated at send time. Syntax:',
  '共': 'Total',
  '个内置变量 · 点击任意一行复制写法': 'built-in variables · click a row to copy its syntax',
  '个变量': 'variables',
  '全局变量不依赖环境：在请求中用': 'Global variables are environment-independent: use',
  '引用，选任何一个环境都会叠加生效；与环境变量同名时，以环境的值为准。':
    'in a request. They apply on top of any environment; an environment variable with the same name wins.',
  '在请求中用': 'In a request, use',
  '引用变量，例如': 'to reference a variable, e.g.',
  '会自动提示已有变量。': 'to autocomplete existing variables.',
  '端口': 'Port',
  '已暴露的工具（{0}）': 'Exposed tools ({0})',
  '[INFO] Content-Type：': '[INFO] Content-Type: ',
  '字符 · 发送时替换 ${变量}': 'chars · ${variable} placeholders are resolved on send',
  '公共参数 (': 'Common parameters (',
  '从设计请求参数生成': 'Generate from design parameters',
  '历史': 'History',
  '正在查看历史响应 ·': 'Viewing a historical response ·',
  '（第': ' (#',
  '次）': ')',
  '[INFO] 请求完成，耗时': '[INFO] Request completed in',
  'ms，响应大小': 'ms · response size',
  '[INFO] HTTP 状态码：': '[INFO] HTTP status:',
  '清除该请求的响应历史': 'Clear response history for this request',
  '达到上限后再打开请求，会自动关掉最久未用且没有未保存修改的标签；剩下的标签都有改动时会提示并停下，不会悄悄丢内容。':
    'When the limit is reached, opening a request closes the oldest tab with no unsaved changes. If every tab has changes, a warning appears instead — nothing is silently discarded.',
  '在地址、参数、Body 里直接用': 'Use',
  '，发送时自动替换；同一次请求内同名变量取值一致。\n                输入':
    ' directly in the URL, parameters or body; it is resolved on send. The same name gives the same value within one request.\n                Type ',
  '会自动提示这些变量。': 'to autocomplete them.',
  '全局变量': 'Global variables',
  '个 · 环境': ' · Environments',
  '个': '',
  '每次发送都会把结果存进该请求的响应历史，在响应区右上角「历史」里可以回看；选「不保存」时只显示当前会话中的结果。':
    'Every send is stored in this request\'s response history; open "History" at the top-right of the response pane to review it. With "Do not save", only the current session\'s result is shown.',
  '当前保留': 'Retention:',
  '，已记录': ' · ',
  '条；超出时长的记录会自动清理。': 'records; older records are pruned automatically.',
  '变量 · 共': 'Variables · ',

  // ---- 自动保存 ----
  '自动保存': 'Auto-save',
  '默认开启自动保存': 'Enable auto-save by default',
  '已保存请求修改后自动更新；新请求仍需先手动保存一次。页面上的开关可随时临时开启或关闭。':
    'Saved requests are updated automatically. New requests still need one manual save first. Use the switch on the page to turn auto-save on or off at any time.',
  '自动保存已开启': 'Auto-save enabled',
  '自动保存已关闭': 'Auto-save disabled',
  '正在自动保存…': 'Auto-saving…',
  '自动保存失败，点击可关闭；修改后会重试': 'Auto-save failed. Click to turn it off; edit again to retry.',
  '自动保存失败：{0}': 'Auto-save failed: {0}',
  '自动保存已开启，点击关闭': 'Auto-save is on. Click to turn it off.',
  '自动保存已关闭，点击开启': 'Auto-save is off. Click to turn it on.',
  '开': 'On',
  '关': 'Off',

  // ---- 关闭未保存标签页 ----
  '关闭未保存标签页时提醒': 'Warn before closing unsaved tabs',
  '关闭有未保存修改的标签页前提醒；关闭提醒后仍可在下方重新开启。':
    'Warn before closing tabs with unsaved changes. You can turn the warning back on here at any time.',
  '「{0}」有未保存的修改，关闭后将丢失这些修改。': '"{0}" has unsaved changes. Closing it will discard them.',
  '有 {0} 个标签页包含未保存的修改，关闭后将丢失这些修改。':
    '{0} tabs have unsaved changes. Closing them will discard those changes.',
  '记住我的选择，以后不再提示': 'Remember my choice and do not ask again',
  '放弃修改并关闭': 'Discard changes and close',

  // ---- 报文折叠 ----
  '折叠全部': 'Collapse all',
  '展开全部': 'Expand all',

  // ---- 语言切换 ----
  '界面语言': 'Language',
  '切换工作台与设置窗口的显示语言；偏好会保存到数据文件。':
    'Switch the display language of the workbench and settings window. The preference is saved to the data file.',
  '切换到 English': 'Switch to English',
  '切换到简体中文': 'Switch to 简体中文',
};
