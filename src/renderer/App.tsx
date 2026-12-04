import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import type {
  AppInfo,
  Collection,
  EditorTab,
  Environment,
  HttpRequest,
  KeyValue,
  McpStatus,
  ResponseData,
  ResponseRecord,
  StoreData,
} from './types';
import { RequestEditor } from './components/RequestEditor';
import { RequestBar } from './components/RequestBar';
import { ResponseViewer } from './components/ResponseViewer';
import { EnvManagerModal } from './components/EnvManagerModal';
import { EnvPicker } from './components/EnvPicker';
import { ConfirmDialog, Modal, PromptDialog } from './components/Modal';
import { CreateCollectionModal, SaveRequestModal } from './components/SaveRequestModal';
import { Sidebar } from './components/Sidebar';
import { TabBar } from './components/TabBar';
import { TabContextMenu } from './components/TabContextMenu';
import { TooltipLayer } from './components/Tooltip';
import { useTabs } from './hooks/useTabs';
import { trackDrag } from './dragTrack';
import { CONFIG_ID, DEFAULT_MAX_TABS, enabledMap, newTab, toRequest } from './tabModel';
import {
  DEFAULT_SIDEBAR_WIDTH,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_MIN_WIDTH,
  loadLayoutMode,
  loadSidebarWidth,
  writePref,
  type LayoutMode,
} from './prefs';
import { hydrateTabQuery } from './urlQuery';
import { responseKeyOf } from './responseHistory';
import type { SelectOption } from './components/Select';
import { setLocale, t, useLocale } from './i18n';

// 请求区/响应区拖动时的最小尺寸，以及中间分隔条的厚度
const HORIZONTAL_MIN_PANE = 260;
const VERTICAL_MIN_REQUEST = 150;
const VERTICAL_MIN_RESPONSE = 140;
const SPLITTER_SIZE = 9;

type DialogState =
  | {
      kind: 'prompt';
      title: string;
      label?: string;
      defaultValue?: string;
      confirmText?: string;
      onSubmit: (value: string) => void;
    }
  | { kind: 'confirm'; title: string; message: string; confirmText?: string; onConfirm: () => void }
  | null;

/**
 * 工作台主界面。
 *
 * 只做三件事：加载数据、编排「集合 → 标签页 → 请求 → 响应」的数据流、
 * 摆放各区块的位置。标签页状态机在 useTabs，集合树在 Sidebar，
 * 请求编辑与响应展示各自独立。
 */
export default function App() {
  // 订阅语言变化，让整棵工作台在切换语言后重渲染
  useLocale();
  const [data, setData] = useState<StoreData | null>(null);
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [mcpStatus, setMcpStatus] = useState<McpStatus>({ running: false, port: 3333, endpoint: '' });
  const [activeEnvId, setActiveEnvId] = useState('');
  // 响应：每个标签页记住自己最近一次的实时响应；已保存的请求额外落盘成历史
  const [liveResponses, setLiveResponses] = useState<Record<string, ResponseData>>({});
  const [responseHistory, setResponseHistory] = useState<Record<string, ResponseRecord[]>>({});
  const [historyPick, setHistoryPick] = useState<Record<string, string | null>>({});
  const [loading, setLoading] = useState(false);
  const [envModal, setEnvModal] = useState(false);
  // 变量管理弹窗左侧选中项：普通变量（全局/环境）还是内置变量清单
  const [envTab, setEnvTab] = useState<'vars' | 'builtins'>('vars');
  const [saveModal, setSaveModal] = useState(false);
  // 新建请求后在集合树里就地命名的请求 id（先落库展示，再改名）
  const [inlineRenameRequestId, setInlineRenameRequestId] = useState('');
  const [collectionModal, setCollectionModal] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [saveCollectionId, setSaveCollectionId] = useState('');
  const [toast, setToast] = useState('');
  const [, setAutoSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const autoSaveTimers = useRef(new Map<string, number>());
  const autoSaveInFlight = useRef(new Set<string>());
  // 供异步的自动保存回调校验标签页是否仍然存在（关闭后不能把已放弃的修改写回）
  const tabsRef = useRef<EditorTab[]>([]);
  const [pendingClose, setPendingClose] = useState<{
    tabIds: string[];
    preferredId?: string;
    names: string[];
  } | null>(null);
  const [rememberCloseChoice, setRememberCloseChoice] = useState(false);
  // 自定义弹窗（替代 window.prompt / window.confirm，Electron 不支持 prompt）
  const [dialog, setDialog] = useState<DialogState>(null);
  const [envMenuOpen, setEnvMenuOpen] = useState(false);
  const [requestPaneHeight, setRequestPaneHeight] = useState<number | null>(null);
  const [resizing, setResizing] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(loadSidebarWidth);
  const [resizingSidebar, setResizingSidebar] = useState(false);
  const [layoutMode, setLayoutMode] = useState<LayoutMode>(loadLayoutMode);
  const [requestPaneWidth, setRequestPaneWidth] = useState<number | null>(null);
  const [systemDark, setSystemDark] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches,
  );

  const toastTimer = useRef<number | undefined>(undefined);
  const notify = useCallback((message: string) => {
    setToast(message);
    // 连续通知时先清掉上一条的定时器，避免早到的定时器把新消息提前清掉
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 2400);
  }, []);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  const reload = useCallback(async () => {
    const store = await window.api.getStore();
    setData(store);
    return store;
  }, []);

  const requestClose = (tabIds: string[], dirtyTabs: EditorTab[], preferredId?: string) => {
    if (dirtyTabs.length === 0 || data?.settings.warnOnUnsavedClose === false) return false;
    setRememberCloseChoice(false);
    setPendingClose({ tabIds, preferredId, names: dirtyTabs.map((tab) => tab.name) });
    return true;
  };

  const {
    tabs,
    activeTab,
    activeTabId,
    tabBarRef,
    tabMenu,
    renamingTabId,
    renameValue,
    setRenameValue,
    setRenamingTabId,
    setActiveTabId,
    setTabs,
    setTabMenu,
    patchTab,
    openTab,
    openSavedRequest,
    openHistory,
    closeTab,
    removeTabs,
    duplicateTab,
    startRename,
    commitRename,
    closeOtherTabs,
    closeTabsToRight,
    closeAllTabs,
    openTabMenu,
  } = useTabs({
    maxOpenTabs: Number(data?.settings.maxOpenTabs ?? DEFAULT_MAX_TABS),
    onNotify: notify,
    onRequestClose: requestClose,
  });
  // 渲染期间同步最新标签列表，供异步自动保存回调校验标签是否仍存在
  tabsRef.current = tabs;

  // 标签关闭后回收它占用的实时响应体（每份可能数 MB），避免长期会话内存无限增长
  useEffect(() => {
    const liveIds = new Set(tabs.map((tab) => tab.id));
    setLiveResponses((current) => {
      const stale = Object.keys(current).filter((id) => !liveIds.has(id));
      if (!stale.length) return current;
      const next = { ...current };
      for (const id of stale) delete next[id];
      return next;
    });
  }, [tabs]);

  const autoSave = data?.settings.autoSave !== false;
  const toggleAutoSave = async () => {
    if (!data) return;
    const next = !autoSave;
    setAutoSaveStatus('idle');
    await window.api.updateSettings({ ...data.settings, autoSave: next });
    await reload();
    notify(next ? t('自动保存已开启') : t('自动保存已关闭'));
  };

  const confirmDiscardClose = async () => {
    if (!pendingClose) return;
    const closing = pendingClose;
    removeTabs(closing.tabIds, closing.preferredId);
    setPendingClose(null);
    if (rememberCloseChoice && data) {
      await window.api.updateSettings({ ...data.settings, warnOnUnsavedClose: false });
      await reload();
    }
  };

  const requestPaneRef = useRef<HTMLDivElement>(null);
  const responsePaneRef = useRef<HTMLDivElement>(null);
  const panesRef = useRef<HTMLDivElement>(null);

  // 响应展示：选中历史记录就看那条，否则看本标签最近一次实时响应，
  // 重启后再打开请求时退回历史里最新的一条（这样「最新一次结果」不会丢）
  const activeResponseKey = responseKeyOf(activeTab);
  const responseRecords = useMemo(
    () => (activeResponseKey ? responseHistory[activeResponseKey] || [] : []),
    [activeResponseKey, responseHistory],
  );
  const pickedRecordId = activeResponseKey ? historyPick[activeResponseKey] || null : null;
  const pickedRecord = pickedRecordId ? responseRecords.find((item) => item.id === pickedRecordId) || null : null;
  const liveResponse = activeTab ? liveResponses[activeTab.id] || null : null;
  const response: ResponseData | null = pickedRecord
    ? pickedRecord.response
    : liveResponse || responseRecords[0]?.response || null;

  // 打开请求时按需读取它的响应历史
  useEffect(() => {
    if (!activeResponseKey) return;
    if (responseHistory[activeResponseKey]) return;
    let cancelled = false;
    window.api
      .listResponses(activeResponseKey)
      .then((records) => {
        if (cancelled) return;
        setResponseHistory((current) =>
          current[activeResponseKey] ? current : { ...current, [activeResponseKey]: records },
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [activeResponseKey, responseHistory]);

  // 首次进入/双击重置时，按内容自然高度确定请求区高度
  useLayoutEffect(() => {
    if (requestPaneHeight !== null || layoutMode !== 'vertical') return;
    const pane = requestPaneRef.current;
    if (pane) setRequestPaneHeight(pane.getBoundingClientRect().height);
  }, [requestPaneHeight, data, tabs.length, layoutMode]);

  const startResize = (event: ReactMouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    const pane = requestPaneRef.current;
    const responsePane = responsePaneRef.current;
    if (!pane || !responsePane) return;
    setResizing(true);

    if (layoutMode === 'horizontal') {
      const startX = event.clientX;
      const startWidth = pane.getBoundingClientRect().width;
      const containerWidth = panesRef.current?.getBoundingClientRect().width || 0;
      const maxWidth = Math.max(HORIZONTAL_MIN_PANE, containerWidth - HORIZONTAL_MIN_PANE - SPLITTER_SIZE);
      setRequestPaneWidth(startWidth);
      trackDrag({
        cursor: 'col-resize',
        onMove: (moveEvent) => {
          setRequestPaneWidth(
            Math.min(maxWidth, Math.max(HORIZONTAL_MIN_PANE, startWidth + moveEvent.clientX - startX)),
          );
        },
        onEnd: () => setResizing(false),
      });
      return;
    }

    const startY = event.clientY;
    const startHeight = pane.getBoundingClientRect().height;
    const responseHeight = responsePane.getBoundingClientRect().height;
    const maxHeight = startHeight + Math.max(0, responseHeight - VERTICAL_MIN_RESPONSE);
    if (requestPaneHeight === null) setRequestPaneHeight(startHeight);
    trackDrag({
      cursor: 'row-resize',
      onMove: (moveEvent) => {
        setRequestPaneHeight(
          Math.min(maxHeight, Math.max(VERTICAL_MIN_REQUEST, startHeight + moveEvent.clientY - startY)),
        );
      },
      onEnd: () => setResizing(false),
    });
  };

  // 左侧宽度/布局持久化（仅界面偏好，不写入共享数据文件）
  useEffect(() => {
    writePref('sidebar-width', String(sidebarWidth));
  }, [sidebarWidth]);
  useEffect(() => {
    writePref('layout-v2', layoutMode);
  }, [layoutMode]);

  const startSidebarResize = (event: ReactMouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = sidebarWidth;
    setResizingSidebar(true);
    trackDrag({
      cursor: 'col-resize',
      onMove: (moveEvent) => {
        setSidebarWidth(
          Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, startWidth + moveEvent.clientX - startX)),
        );
      },
      onEnd: () => setResizingSidebar(false),
    });
  };

  useEffect(() => {
    // 版本号单独取：它跟数据加载互不依赖，任何一个 IPC 失败都不该让状态栏显示错误版本
    window.api
      .getAppInfo()
      .then(setAppInfo)
      .catch(() => undefined);
    Promise.all([reload(), window.api.getAppInfo(), window.api.mcpStatus()])
      .then(([store, info, status]) => {
        setAppInfo(info);
        setMcpStatus(status);
        setActiveEnvId(store.environments[0]?.id || '');
      })
      .catch((error) => notify(t`加载失败：${error.message}`));
    return window.api.onMcpStatus(setMcpStatus);
  }, [notify, reload]);

  // 应用内操作或 MCP（含独立 stdio 进程）写数据文件后，实时同步集合/历史/环境/设置
  useEffect(() => {
    return window.api.onStoreChanged((store) => {
      setData((current) => (JSON.stringify(current) === JSON.stringify(store) ? current : store));
      setActiveEnvId((id) => (id === CONFIG_ID || !id || store.environments.some((env) => env.id === id) ? id : ''));
    });
  }, []);

  // 系统外观变化时同步（「跟随系统」模式下即时切换）
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    media.addEventListener('change', handler);
    return () => media.removeEventListener('change', handler);
  }, []);

  const themeMode = data?.settings.theme || 'system';
  const isDark = themeMode === 'dark' || (themeMode === 'system' && systemDark);
  // 主题落到 <html data-theme>，同时通知主进程调整窗口底色与系统控件
  useEffect(() => {
    document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
    writePref('theme', themeMode);
    void window.api.applyTheme(themeMode);
  }, [isDark, themeMode]);

  // 语言偏好存在共享数据文件里，两个窗口与 stdio MCP 进程改设置后都能同步
  const language = data?.settings.language || 'zh-CN';
  useEffect(() => {
    setLocale(language);
    document.documentElement.lang = language;
  }, [language]);

  const activeEnv = useMemo(() => data?.environments.find((env) => env.id === activeEnvId), [data, activeEnvId]);
  const configVariables = useMemo(() => data?.configVariables || [], [data?.configVariables]);
  const configCount = Object.keys(enabledMap(configVariables)).length;
  const historyTtlHours = data?.settings.historyTtlHours ?? 24;
  const historyTtlLabel =
    historyTtlHours === 0
      ? t('永久保留')
      : historyTtlHours < 24
        ? t`近 ${historyTtlHours} 小时`
        : t`近 ${Math.round(historyTtlHours / 24)} 天`;
  const historyHint = historyTtlHours === 0 ? t('暂无历史记录') : t`${historyTtlLabel}暂无历史记录`;
  // 侧栏/状态栏展示用：「环境：xxx」或「全局：n 个变量」
  const variableLabel = activeEnv ? t`环境：${activeEnv.name}` : t`全局：${configCount} 个变量`;

  // 保存弹窗里的集合选项：按父子层级缩进，便于区分同名集合
  const collectionOptions = useMemo<SelectOption[]>(() => {
    const collections: Collection[] = data?.collections || [];
    const depthOf = (target: Collection) => {
      let depth = 0;
      let cursor: Collection | undefined = target;
      const guard = new Set<string>();
      while (cursor?.parentId && !guard.has(cursor.id)) {
        guard.add(cursor.id);
        const parent: Collection | undefined = collections.find((item) => item.id === cursor!.parentId);
        if (!parent) break;
        depth += 1;
        cursor = parent;
      }
      return depth;
    };
    return collections
      .map((collection) => ({ collection, depth: depthOf(collection) }))
      .sort((a, b) => a.depth - b.depth)
      .map(({ collection, depth }) => ({
        value: collection.id,
        label: depth ? `${'　'.repeat(depth)}└ ${collection.name}` : collection.name,
      }));
  }, [data?.collections]);

  // 全局变量作为基线，环境同名变量覆盖它
  const variables = useMemo(
    () => ({ ...enabledMap(configVariables), ...enabledMap(activeEnv?.variables) }),
    [configVariables, activeEnv],
  );

  // 地址栏历史提示：发送历史 + 已保存请求的地址，去重后最近的在前
  const urlHistory = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    const push = (url: string | undefined) => {
      const next = (url || '').trim();
      if (next && !seen.has(next)) {
        seen.add(next);
        list.push(next);
      }
    };
    (data?.history || []).forEach((item) => push(item.request.url));
    (data?.collections || []).forEach((collection) => collection.requests.forEach((request) => push(request.url)));
    return list;
  }, [data?.history, data?.collections]);

  const send = async () => {
    if (!activeTab.url.trim()) return;
    const tab = activeTab;
    const key = responseKeyOf(tab);
    setLoading(true);
    try {
      const result = await window.api.sendRequest(toRequest(tab), variables);
      setLiveResponses((current) => ({ ...current, [tab.id]: result }));
      if (key) {
        // 每次发送都回到「最新」，并把本次结果追加进该请求的响应历史
        setHistoryPick((current) => ({ ...current, [key]: null }));
        try {
          const records = await window.api.addResponse({
            key,
            requestName: tab.name,
            method: tab.method,
            url: result.url || tab.url,
            response: result,
          });
          setResponseHistory((current) => ({ ...current, [key]: records }));
        } catch {
          /* 历史落盘失败不影响本次响应展示 */
        }
      }
      await reload();
    } catch (error) {
      notify(t`发送失败：${(error as Error).message}`);
    } finally {
      setLoading(false);
    }
  };

  const pickResponseRecord = (key: string, id: string | null) => {
    setHistoryPick((current) => ({ ...current, [key]: id }));
  };

  const clearResponseHistory = async (key: string) => {
    if (!key) return;
    await window.api.clearResponses(key);
    setResponseHistory((current) => ({ ...current, [key]: [] }));
    setHistoryPick((current) => ({ ...current, [key]: null }));
    notify(t('已清除该请求的响应历史'));
  };

  /**
   * 真正落库：有 savedId 就更新原请求，否则新建。
   * 保存前顺手把 URL 里的 Query 同步进参数表，并返回补齐后的标签内容。
   */
  const persistTab = useCallback(
    async (
      tab: EditorTab,
      collectionId: string,
      name: string,
      savedId?: string,
    ): Promise<{ tab: EditorTab; savedId: string }> => {
      const hydrated = hydrateTabQuery(tab);
      const request = { ...toRequest(hydrated), name };
      if (savedId) {
        await window.api.updateRequest(collectionId, savedId, request);
        return { tab: hydrated, savedId };
      }
      const saved = await window.api.saveRequest(collectionId, request);
      return { tab: hydrated, savedId: saved.id };
    },
    [],
  );

  const requestSave = useCallback(async () => {
    if (tabs.length === 0) return;
    const current = tabs.find((tab) => tab.id === activeTabId) || tabs[0];
    // 已保存请求直接覆盖原记录；只有新请求（或另存为的副本）才需要弹窗选名称/集合
    if (!current.savedId || !current.collectionId) {
      setSaveName(current.name === t('新建请求') ? current.method + ' ' + current.url.slice(0, 40) : current.name);
      setSaveCollectionId(current.collectionId || data?.collections[0]?.id || '');
      setSaveModal(true);
      return;
    }
    try {
      const result = await persistTab(current, current.collectionId, current.name, current.savedId);
      setTabs((items) =>
        items.map((tab) =>
          tab.id === current.id ? { ...tab, ...result.tab, savedId: result.savedId, dirty: false } : tab,
        ),
      );
      await reload();
      notify(t('已保存'));
    } catch (error) {
      notify(t`保存失败：${(error as Error).message}`);
    }
  }, [tabs, activeTabId, data?.collections, persistTab, setTabs, reload, notify]);

  /** 自动保存只更新已保存请求；新请求必须先手动保存，避免擅自选择名称或集合 */
  const autoSaveTab = useCallback(
    async (tab: EditorTab) => {
      if (!tab.savedId || !tab.collectionId || autoSaveInFlight.current.has(tab.id)) return;
      // 标签可能已在这 600ms 内被关闭（用户点了"放弃修改"），此时不能再写回
      if (!tabsRef.current.some((item) => item.id === tab.id)) return;
      autoSaveInFlight.current.add(tab.id);
      setAutoSaveStatus('saving');
      try {
        const result = await persistTab(tab, tab.collectionId, tab.name, tab.savedId);
        setTabs((items) =>
          items.map((item) => {
            if (item.id !== tab.id) return item;
            // 保存期间又改了内容：只记录保存结果，不能把新修改覆盖掉或错误清除 dirty
            const unchanged = JSON.stringify(item) === JSON.stringify(tab);
            return unchanged
              ? { ...item, ...result.tab, savedId: result.savedId, dirty: false }
              : { ...item, savedId: result.savedId };
          }),
        );
        await reload();
        setAutoSaveStatus('saved');
      } catch (error) {
        setAutoSaveStatus('error');
        notify(t`自动保存失败：${(error as Error).message}`);
      } finally {
        autoSaveInFlight.current.delete(tab.id);
      }
    },
    [persistTab, setTabs, reload, notify],
  );

  // 停止输入 600ms 后保存；继续输入会重置定时器，保存期间的新修改会安排下一轮
  useEffect(() => {
    if (!autoSave) {
      for (const timer of autoSaveTimers.current.values()) window.clearTimeout(timer);
      autoSaveTimers.current.clear();
      return;
    }
    // 清理已移除/已保存标签残留的定时器，避免到点后把已放弃的修改写回
    const liveIds = new Set(tabs.map((tab) => tab.id));
    for (const [id, timer] of autoSaveTimers.current) {
      if (!liveIds.has(id)) {
        window.clearTimeout(timer);
        autoSaveTimers.current.delete(id);
      }
    }
    for (const tab of tabs) {
      if (!tab.dirty || !tab.savedId || !tab.collectionId || autoSaveInFlight.current.has(tab.id)) continue;
      const previous = autoSaveTimers.current.get(tab.id);
      if (previous) window.clearTimeout(previous);
      autoSaveTimers.current.set(
        tab.id,
        window.setTimeout(() => {
          autoSaveTimers.current.delete(tab.id);
          void autoSaveTab(tab);
        }, 600),
      );
    }
  }, [tabs, autoSave, autoSaveTab]);

  useEffect(
    () => () => {
      for (const timer of autoSaveTimers.current.values()) window.clearTimeout(timer);
    },
    [],
  );

  // ⌘S / Ctrl+S 保存请求，⌘, 打开设置窗口（macOS 习惯）
  const requestSaveRef = useRef(requestSave);
  requestSaveRef.current = requestSave;
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void requestSaveRef.current();
      }
      if ((event.metaKey || event.ctrlKey) && event.key === ',') {
        event.preventDefault();
        void window.api.openSettings();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const confirmSave = async () => {
    if (!saveName.trim()) {
      notify(t('请输入请求名称'));
      return;
    }
    if (!saveCollectionId) {
      notify(t('请先创建一个集合'));
      setSaveModal(false);
      setCollectionModal(true);
      return;
    }
    if (!activeTab) return;
    const name = saveName.trim();
    // 同一集合里的已保存请求走更新；新请求或换集合走新建
    const savedId = activeTab.collectionId === saveCollectionId ? activeTab.savedId : undefined;
    try {
      const result = await persistTab(activeTab, saveCollectionId, name, savedId);
      setTabs((items) =>
        items.map((tab) =>
          tab.id === activeTab.id
            ? { ...tab, ...result.tab, name, collectionId: saveCollectionId, savedId: result.savedId, dirty: false }
            : tab,
        ),
      );
      await reload();
      setSaveModal(false);
      notify(t('已保存到集合'));
    } catch (error) {
      notify(t`保存失败：${(error as Error).message}`);
    }
  };

  /**
   * 在指定集合里新建请求：先落库一个默认名请求，让集合树立即出现该行，
   * 再打开标签页并让侧栏进入就地命名状态，输入名字后立刻改到已落库的请求上。
   */
  const createRequestInCollection = async (collectionId?: string) => {
    // 没有目标集合时沿用旧逻辑：开一个空白标签，保存时再让用户选集合
    if (!collectionId) {
      openTab(newTab());
      return;
    }
    const tab = newTab();
    try {
      const saved = await window.api.saveRequest(collectionId, toRequest(tab));
      await reload();
      openTab({ ...tab, name: saved.name, savedId: saved.id, collectionId, dirty: false });
      setInlineRenameRequestId(saved.id);
      notify(t('已创建请求，请输入名称'));
    } catch (error) {
      notify(t`创建失败：${(error as Error).message}`);
    }
  };

  const createCollection = async (name: string, parentId?: string) => {
    if (!name.trim()) return;
    try {
      const created = await window.api.createCollection(name.trim(), parentId);
      setSaveCollectionId((current) => current || created.id);
      await reload();
      if (!parentId) setCollectionModal(false);
      notify(parentId ? t('子集合已创建') : t('集合已创建'));
    } catch (error) {
      notify(t`创建失败：${(error as Error).message}`);
    }
  };

  const renameCollection = async (id: string, name: string) => {
    if (!name.trim()) return;
    try {
      await window.api.renameCollection(id, name.trim());
      await reload();
    } catch (error) {
      notify(t`重命名失败：${(error as Error).message}`);
    }
  };

  const setCollectionColor = async (id: string, color: string | null) => {
    try {
      await window.api.setCollectionColor(id, color);
      await reload();
      notify(color ? t('集合颜色已更新') : t('已清除集合颜色'));
    } catch (error) {
      notify(t`设置失败：${(error as Error).message}`);
    }
  };

  const renameRequest = async (collectionId: string, requestId: string, name: string) => {
    if (!name.trim()) return;
    try {
      await window.api.renameRequest(collectionId, requestId, name.trim());
      // 集合里改名后，打开的对应标签页同步显示新名字（不改变其未保存状态）
      setTabs((current) =>
        current.map((tab) =>
          tab.savedId === requestId && tab.collectionId === collectionId ? { ...tab, name: name.trim() } : tab,
        ),
      );
      await reload();
    } catch (error) {
      notify(t`重命名失败：${(error as Error).message}`);
    }
  };

  const moveCollection = async (id: string, parentId: string | null) => {
    try {
      await window.api.moveCollection(id, parentId);
      await reload();
      notify(parentId ? t('集合已移动到目标集合') : t('集合已移到根目录'));
    } catch (error) {
      notify(t`移动失败：${(error as Error).message}`);
    }
  };

  // 拖拽排序：请求插入到目标位置（beforeRequestId 为空表示放到末尾）
  const reorderRequest = async (
    fromCollectionId: string,
    requestId: string,
    toCollectionId: string,
    beforeRequestId: string | null,
  ) => {
    if (!requestId) return;
    try {
      await window.api.reorderRequest(fromCollectionId, requestId, toCollectionId, beforeRequestId);
      await reload();
    } catch (error) {
      notify(t`排序失败：${(error as Error).message}`);
    }
  };

  // 拖拽排序：集合换层级并插入到目标位置
  const reorderCollection = async (id: string, parentId: string | null, beforeCollectionId: string | null) => {
    try {
      await window.api.reorderCollection(id, parentId, beforeCollectionId);
      await reload();
    } catch (error) {
      notify(t`排序失败：${(error as Error).message}`);
    }
  };

  const duplicateRequest = (request: HttpRequest, collectionId: string, name: string) => {
    openTab({
      ...request,
      id: crypto.randomUUID(),
      name: t`${name} 副本`,
      savedId: undefined,
      collectionId,
      dirty: true,
    });
  };

  const updateEnvironment = (environment: Environment) => {
    setData((current) =>
      current
        ? {
            ...current,
            environments: current.environments.map((env) => (env.id === environment.id ? environment : env)),
          }
        : current,
    );
  };

  const persistConfigVariables = async (entries: KeyValue[]) => {
    // 末行占位空行不落库
    const cleaned = entries.filter((item) => item.key.trim() || item.value.trim());
    setData((current) => (current ? { ...current, configVariables: cleaned } : current));
    await window.api.updateConfigVariables(cleaned);
    await reload();
  };

  const persistEnvironment = async (environment: Environment) => {
    const cleaned: Environment = {
      ...environment,
      variables: environment.variables.filter((item) => item.key.trim() || item.value.trim()),
    };
    updateEnvironment(cleaned);
    await window.api.updateEnvironment(cleaned);
    await reload();
  };

  const askDeleteEnvironment = (environment: Environment) => {
    setDialog({
      kind: 'confirm',
      title: t('删除环境'),
      message: t`确定删除环境「${environment.name}」？该环境的变量会一并移除。`,
      onConfirm: async () => {
        setDialog(null);
        await window.api.deleteEnvironment(environment.id);
        if (activeEnvId === environment.id) setActiveEnvId('');
        await reload();
      },
    });
  };

  const askCreateEnvironment = () => {
    setDialog({
      kind: 'prompt',
      title: t('新建环境'),
      label: t('环境名称'),
      confirmText: t('创建'),
      onSubmit: async (name) => {
        setDialog(null);
        const environment = await window.api.createEnvironment(name);
        setActiveEnvId(environment.id);
        await reload();
      },
    });
  };

  // 环境选择菜单：点击别处或 Esc 关掉
  useEffect(() => {
    if (!envMenuOpen) return;
    const onMouseDown = (event: MouseEvent) => {
      if (!(event.target as HTMLElement)?.closest?.('.env-picker')) setEnvMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setEnvMenuOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [envMenuOpen]);

  if (!data) return <div className="loading-screen">{t('正在加载 PacketPal…')}</div>;

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark">PP</span>
          <span className="brand-name">PacketPal</span>
        </div>
        <div className="header-center">
          <EnvPicker
            environments={data.environments}
            activeEnvId={activeEnvId}
            activeEnvName={activeEnv ? activeEnv.name : t('全局')}
            configCount={configCount}
            open={envMenuOpen}
            onToggle={() => setEnvMenuOpen((open) => !open)}
            onSelect={(id) => {
              setActiveEnvId(id);
              setEnvMenuOpen(false);
            }}
            onManage={() => {
              setEnvMenuOpen(false);
              setEnvModal(true);
            }}
          />
        </div>
        <div className="header-actions">
          <button
            className="ghost-btn"
            data-tip={t('在独立窗口中打开设置（⌘,）')}
            onClick={() => void window.api.openSettings()}
          >
            {t('设置')}
          </button>
          <span className={mcpStatus.running ? 'mcp-pill running' : 'mcp-pill'}>
            <span className="badge-dot" /> MCP {mcpStatus.running ? t('在线') : t('离线')}
          </span>
        </div>
      </header>

      <div className="app-body">
        <Sidebar
          data={data}
          width={sidebarWidth}
          variableLabel={variableLabel}
          historyHint={historyHint}
          historyTtlLabel={historyTtlLabel}
          activeRequestId={activeTab?.savedId}
          activeRequestCollectionId={activeTab?.collectionId}
          onToast={notify}
          onOpenRequest={openSavedRequest}
          onOpenHistory={openHistory}
          onNewRequest={(collectionId) => void createRequestInCollection(collectionId)}
          onNewCollection={() => setCollectionModal(true)}
          onCreateCollection={createCollection}
          inlineRenameRequestId={inlineRenameRequestId}
          onInlineRenameDone={() => setInlineRenameRequestId('')}
          onRenameCollection={renameCollection}
          onSetCollectionColor={(id, color) => void setCollectionColor(id, color)}
          onDeleteCollection={async (id) => {
            await window.api.deleteCollection(id);
            await reload();
          }}
          onRenameRequest={renameRequest}
          onDuplicateRequest={duplicateRequest}
          onMoveCollection={moveCollection}
          onReorderRequest={reorderRequest}
          onReorderCollection={reorderCollection}
          onDeleteRequest={async (collectionId, requestId) => {
            await window.api.deleteRequest(collectionId, requestId);
            // 集合里删除请求后，同步关掉对应的标签页
            const tabIds = tabs.filter((tab) => tab.savedId === requestId).map((tab) => tab.id);
            if (tabIds.length) removeTabs(tabIds);
            await reload();
          }}
          onClearHistory={async () => {
            await window.api.clearHistory();
            await reload();
          }}
          onManageEnvironments={() => setEnvModal(true)}
        />
        <div
          className={`sidebar-splitter${resizingSidebar ? ' dragging' : ''}`}
          onMouseDown={startSidebarResize}
          onDoubleClick={() => setSidebarWidth(DEFAULT_SIDEBAR_WIDTH)}
          data-tip={t('拖动调整左侧宽度，双击恢复默认')}
        >
          <span className="sidebar-splitter-grip" />
        </div>

        <main className="main-area">
          {tabs.length === 0 ? (
            <div className="empty-workbench">
              <p>{t('还没有打开的请求')}</p>
              <button className="primary-btn" onClick={() => openTab(newTab())}>
                {t('新建请求')}
              </button>
            </div>
          ) : (
            <div className={`workbench layout-${layoutMode}`}>
              <TabBar
                tabs={tabs}
                activeTabId={activeTabId}
                layoutMode={layoutMode}
                renamingTabId={renamingTabId}
                renameValue={renameValue}
                barRef={tabBarRef}
                onActivate={setActiveTabId}
                onStartRename={startRename}
                onCommitRename={commitRename}
                onRenameChange={setRenameValue}
                onCancelRename={() => setRenamingTabId('')}
                onOpenMenu={openTabMenu}
                onClose={closeTab}
                onNewTab={() => openTab(newTab())}
                onToggleLayout={() => setLayoutMode(layoutMode === 'vertical' ? 'horizontal' : 'vertical')}
              />

              <RequestBar
                tab={activeTab}
                onChange={patchTab}
                onSend={send}
                onSave={() => void requestSave()}
                onToggleAutoSave={() => void toggleAutoSave()}
                autoSave={autoSave}
                loading={loading}
                variables={variables}
                history={urlHistory}
              />

              <div className="workbench-panes" ref={panesRef}>
                <div
                  ref={requestPaneRef}
                  className={`request-pane${layoutMode === 'vertical' && requestPaneHeight === null ? ' auto' : ''}`}
                  style={
                    layoutMode === 'horizontal'
                      ? requestPaneWidth === null
                        ? undefined
                        : { width: requestPaneWidth }
                      : requestPaneHeight === null
                        ? undefined
                        : { height: requestPaneHeight }
                  }
                >
                  <RequestEditor tab={activeTab} onChange={patchTab} variables={variables} />
                </div>

                <div
                  className={`pane-splitter${resizing ? ' dragging' : ''}${layoutMode === 'horizontal' ? ' horizontal' : ''}`}
                  onMouseDown={startResize}
                  onDoubleClick={() =>
                    layoutMode === 'horizontal' ? setRequestPaneWidth(null) : setRequestPaneHeight(null)
                  }
                  data-tip={
                    layoutMode === 'horizontal'
                      ? t('拖动调整请求/响应区域宽度，双击恢复默认')
                      : t('拖动调整请求/响应区域高度，双击恢复默认')
                  }
                >
                  <span className="splitter-grip" />
                </div>

                <div className="response-pane" ref={responsePaneRef}>
                  <ResponseViewer
                    response={response}
                    loading={loading}
                    records={responseRecords}
                    activeRecordId={pickedRecord?.id || null}
                    historyEnabled={!!activeResponseKey}
                    onPickRecord={(id) => pickResponseRecord(activeResponseKey, id)}
                    onClearHistory={() => void clearResponseHistory(activeResponseKey)}
                  />
                </div>
              </div>

              <div className="status-bar">
                <span>
                  {activeEnv
                    ? t`环境：${activeEnv.name}${configCount ? t` + 全局 ${configCount}` : ''}（${Object.keys(variables).length} 个变量）`
                    : t`全局：${Object.keys(variables).length} 个变量`}
                </span>
                <span className="spacer" />
                <span>PacketPal{appInfo?.version ? ` v${appInfo.version}` : ''}</span>
              </div>
            </div>
          )}
        </main>
      </div>

      {tabMenu && (
        <TabContextMenu
          menu={tabMenu}
          onNewTab={() => {
            openTab(newTab());
            setTabMenu(null);
          }}
          onDuplicate={duplicateTab}
          onRename={startRename}
          onClose={closeTab}
          onCloseOthers={closeOtherTabs}
          onCloseRight={closeTabsToRight}
          onCloseAll={closeAllTabs}
        />
      )}

      {envModal && (
        <EnvManagerModal
          environments={data.environments}
          activeEnv={activeEnv}
          activeEnvId={activeEnvId}
          tab={envTab}
          configVariables={configVariables}
          configCount={configCount}
          onClose={() => setEnvModal(false)}
          onSelectConfig={() => {
            setEnvTab('vars');
            setActiveEnvId(CONFIG_ID);
          }}
          onSelectBuiltins={() => setEnvTab('builtins')}
          onSelectEnvironment={(id) => {
            setEnvTab('vars');
            setActiveEnvId(id);
          }}
          onDraftConfigVariables={(entries) =>
            setData((current) => (current ? { ...current, configVariables: entries } : current))
          }
          onSaveConfigVariables={() => void persistConfigVariables(configVariables)}
          onDraftEnvironment={updateEnvironment}
          onSaveEnvironment={(environment) => void persistEnvironment(environment)}
          onCreateEnvironment={askCreateEnvironment}
          onDeleteEnvironment={askDeleteEnvironment}
          onToast={notify}
        />
      )}

      {saveModal && (
        <SaveRequestModal
          name={saveName}
          collectionId={saveCollectionId}
          options={collectionOptions}
          onNameChange={setSaveName}
          onCollectionChange={setSaveCollectionId}
          onCancel={() => setSaveModal(false)}
          onConfirm={() => void confirmSave()}
        />
      )}

      {collectionModal && (
        <CreateCollectionModal
          onCreate={(name) => void createCollection(name)}
          onCancel={() => setCollectionModal(false)}
        />
      )}

      {pendingClose && (
        <Modal title={t('有未保存的修改')} onClose={() => setPendingClose(null)}>
          <p className="modal-message">
            {pendingClose.names.length === 1
              ? t`「${pendingClose.names[0]}」有未保存的修改，关闭后将丢失这些修改。`
              : t`有 ${pendingClose.names.length} 个标签页包含未保存的修改，关闭后将丢失这些修改。`}
          </p>
          {pendingClose.names.length > 1 && (
            <ul className="unsaved-tab-list">
              {pendingClose.names.map((name, index) => (
                <li key={`${name}-${index}`}>{name}</li>
              ))}
            </ul>
          )}
          <label className="remember-choice">
            <input
              type="checkbox"
              checked={rememberCloseChoice}
              onChange={(event) => setRememberCloseChoice(event.target.checked)}
            />
            {t('记住我的选择，以后不再提示')}
          </label>
          <div className="modal-actions">
            <button className="ghost-btn" onClick={() => setPendingClose(null)}>
              {t('取消')}
            </button>
            <button className="primary-btn danger" onClick={() => void confirmDiscardClose()}>
              {t('放弃修改并关闭')}
            </button>
          </div>
        </Modal>
      )}

      {dialog?.kind === 'prompt' && (
        <PromptDialog
          title={dialog.title}
          label={dialog.label}
          defaultValue={dialog.defaultValue}
          confirmText={dialog.confirmText}
          onConfirm={(value) => dialog.onSubmit(value)}
          onCancel={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'confirm' && (
        <ConfirmDialog
          title={dialog.title}
          message={dialog.message}
          confirmText={dialog.confirmText}
          onConfirm={dialog.onConfirm}
          onCancel={() => setDialog(null)}
        />
      )}

      {toast && <div className="toast">{toast}</div>}
      <TooltipLayer />
    </div>
  );
}
