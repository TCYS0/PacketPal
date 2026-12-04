export type KeyValue = {
  key: string;
  value: string;
  enabled: boolean;
  desc?: string;
};

export type BodyMode = 'none' | 'json' | 'text' | 'form' | 'file';

// 参考 Apifox 的 Body 类型单选；mode 仍用于实际发送，kind 仅记录界面选中项
export type BodyKind = 'none' | 'form-data' | 'urlencoded' | 'binary' | 'msgpack' | 'raw';

export type RequestBody = {
  mode: BodyMode;
  content: string;
  form: KeyValue[];
  kind?: BodyKind;
  rawFormat?: 'JSON' | 'Text' | 'HTML' | 'XML';
};

export type HttpRequest = {
  name: string;
  method: string;
  url: string;
  headers: KeyValue[];
  query: KeyValue[];
  body: RequestBody;
  path?: KeyValue[];
  cookies?: KeyValue[];
};

export type SavedRequest = HttpRequest & { id: string; updatedAt?: string };

export type Collection = {
  id: string;
  name: string;
  requests: SavedRequest[];
  createdAt?: string;
  parentId?: string | null; // 为空表示根集合，否则为父集合 ID
  /** 集合标记色（十六进制），用于侧栏区分不同集合 */
  color?: string;
};

export type HistoryItem = {
  id: string;
  name: string;
  request: HttpRequest;
  response: { status?: number; timeMs: number; ok: boolean; error?: string };
  createdAt: string;
};

export type Environment = {
  id: string;
  name: string;
  variables: KeyValue[];
};

export type ThemeMode = 'system' | 'light' | 'dark';
export type Locale = 'zh-CN' | 'en';

export type Settings = {
  mcpAutoStart: boolean;
  mcpHttpEnabled: boolean;
  mcpPort: number;
  timeoutMs: number;
  screenshotDir: string;
  theme: ThemeMode;
  /** 界面语言 */
  language: Locale;
  /** 历史记录保留小时数，0 表示永久保留 */
  historyTtlHours: number;
  /** 每个请求保留的响应历史条数，0 表示不保存（只保留当前会话的实时响应） */
  responseHistoryLimit: number;
  /** 同时打开的标签页上限，0 表示不限制 */
  maxOpenTabs: number;
  /** 关闭有未保存修改的标签页前是否提醒 */
  warnOnUnsavedClose: boolean;
  /** 已保存请求修改后是否自动保存 */
  autoSave: boolean;
};

/** 导出结果：取消时只有 canceled 字段 */
export type ExportResult = {
  canceled: boolean;
  filePath?: string;
  collections?: number;
  requests?: number;
  environments?: number;
};

/** 导入结果 */
export type ImportResult = {
  canceled: boolean;
  fileName?: string;
  summary?: {
    collections: number;
    requests: number;
    environments: number;
    mergedEnvironments: number;
    variables: number;
  };
};

export type StoreData = {
  collections: Collection[];
  history: HistoryItem[];
  environments: Environment[];
  configVariables: KeyValue[];
  settings: Settings;
};

export type ResponseData = {
  ok: boolean;
  status?: number;
  statusText?: string;
  url: string;
  timeMs: number;
  size: number;
  headers: Record<string, string>;
  contentType: string;
  body: string;
  error?: string;
  /** 响应体过大时历史记录只保存了前面一段 */
  truncated?: boolean;
};

/** 一次响应结果的历史记录（按请求标识归档） */
export type ResponseRecord = {
  id: string;
  /** 请求标识：saved:<savedId> 或 draft:<method url> */
  key: string;
  requestName: string;
  method: string;
  url: string;
  createdAt: string;
  response: ResponseData;
};

export type McpStatus = {
  running: boolean;
  port: number;
  endpoint: string;
  error?: string;
};

export type EditorTab = HttpRequest & {
  id: string;
  savedId?: string;
  collectionId?: string;
  dirty: boolean;
};

export type AppInfo = {
  dataDir: string;
  dataFile: string;
  mcpScript: string;
  version: string;
};

export type DirEntry = { name: string; path: string };

export type DirListing = {
  path: string;
  parent: string | null;
  dirs: DirEntry[];
  shortcuts: { label: string; path: string }[];
  error?: string;
};

export type Api = {
  getStore: () => Promise<StoreData>;
  getAppInfo: () => Promise<AppInfo>;
  sendRequest: (request: HttpRequest, variables: Record<string, string>) => Promise<ResponseData>;
  resolveUrl: (url: string, variables: Record<string, string>) => Promise<string>;
  listResponses: (key: string) => Promise<ResponseRecord[]>;
  addResponse: (entry: {
    key: string;
    requestName: string;
    method: string;
    url: string;
    response: ResponseData;
  }) => Promise<ResponseRecord[]>;
  clearResponses: (key: string) => Promise<void>;
  createCollection: (name: string, parentId?: string) => Promise<Collection>;
  renameCollection: (id: string, name: string) => Promise<void>;
  setCollectionColor: (id: string, color: string | null) => Promise<void>;
  deleteCollection: (id: string) => Promise<void>;
  saveRequest: (collectionId: string, request: HttpRequest) => Promise<SavedRequest>;
  updateRequest: (collectionId: string, requestId: string, request: HttpRequest) => Promise<void>;
  renameRequest: (collectionId: string, requestId: string, name: string) => Promise<void>;
  deleteRequest: (collectionId: string, requestId: string) => Promise<void>;
  moveRequest: (fromCollectionId: string, requestId: string, toCollectionId: string) => Promise<void>;
  moveCollection: (id: string, parentId: string | null) => Promise<void>;
  reorderRequest: (
    fromCollectionId: string,
    requestId: string,
    toCollectionId: string,
    beforeRequestId: string | null,
  ) => Promise<void>;
  reorderCollection: (id: string, parentId: string | null, beforeCollectionId: string | null) => Promise<void>;
  clearHistory: () => Promise<void>;
  createEnvironment: (name: string) => Promise<Environment>;
  deleteEnvironment: (id: string) => Promise<void>;
  updateEnvironment: (environment: Environment) => Promise<void>;
  updateConfigVariables: (variables: KeyValue[]) => Promise<void>;
  updateSettings: (settings: Settings) => Promise<void>;
  applyTheme: (theme: ThemeMode) => Promise<void>;
  /** 打开（或聚焦）独立的设置窗口 */
  openSettings: () => Promise<void>;
  getMcpTools: () => Promise<{ name: string; description: string; inputSchema: unknown }[]>;
  openDataDir: () => Promise<string>;
  exportRequests: (options?: { collectionId?: string }) => Promise<ExportResult>;
  importRequests: () => Promise<ImportResult>;
  listDir: (target?: string) => Promise<DirListing>;
  openPath: (target: string) => Promise<string>;
  mcpStatus: () => Promise<McpStatus>;
  mcpStart: (port: number) => Promise<McpStatus>;
  mcpStop: () => Promise<McpStatus>;
  onMcpStatus: (callback: (status: McpStatus) => void) => () => void;
  onStoreChanged: (callback: (data: StoreData) => void) => () => void;
};

declare global {
  interface Window {
    api: Api;
  }
}
