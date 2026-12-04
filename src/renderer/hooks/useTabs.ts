import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import type { EditorTab, HistoryItem, HttpRequest } from '../types';
import type { TabMenuState } from '../components/TabContextMenu';
import { hydrateTabQuery } from '../urlQuery';
import { t } from '../i18n';

type Options = {
  /** 同时打开的标签页上限，0 表示不限制 */
  maxOpenTabs: number;
  onNotify: (message: string) => void;
  /** 关闭标签页前交给工作台判断是否有未保存修改 */
  /** 返回 true 表示已弹出提醒、需要等待用户确认；false 表示立即关闭 */
  onRequestClose: (tabIds: string[], dirtyTabs: EditorTab[], preferredId?: string) => boolean;
};

/**
 * 标签页状态机。
 *
 * 负责打开/关闭/复制/重命名标签，以及标签栏的滚轮切换与右键菜单。
 * 打开已保存请求时会按 URL 补齐 Query，保证地址栏与参数表一致。
 */
export function useTabs({ maxOpenTabs, onNotify, onRequestClose }: Options) {
  // 启动时保持空工作台（显示「还没有打开的请求」），不自动新建标签
  const [tabs, setTabs] = useState<EditorTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string>('');
  const [tabMenu, setTabMenu] = useState<TabMenuState | null>(null);
  const [renamingTabId, setRenamingTabId] = useState('');
  const [renameValue, setRenameValue] = useState('');
  const tabBarRef = useRef<HTMLDivElement>(null);
  // 事件监听里拿最新的 tabs/activeTabId，避免闭包捕获取到旧值
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const activeTabIdRef = useRef(activeTabId);
  activeTabIdRef.current = activeTabId;

  const activeTab = tabs.find((tab) => tab.id === activeTabId) || tabs[0];

  const patchTab = (patch: Partial<EditorTab>) => {
    setTabs((current) => current.map((tab) => (tab.id === activeTabId ? { ...tab, ...patch, dirty: true } : tab)));
  };

  const openTab = (tab: EditorTab) => {
    // 打开时按 URL 补齐 Query 表格，避免出现「地址栏有参数、Query 却是空表」的情况
    const next = hydrateTabQuery(tab);
    const limit = Math.max(0, Math.round(Number(maxOpenTabs)));
    const current = tabsRef.current;
    if (limit > 0 && current.length >= limit) {
      // 先关掉最久未用且没有未保存修改的标签；全都有改动时宁可不打开，避免悄悄丢数据
      const victim = current.find((item) => item.id !== activeTabIdRef.current && !item.dirty);
      if (!victim) {
        onNotify(t`最多同时打开 ${limit} 个标签页，先关掉几个再打开（可在设置里调整上限）`);
        return;
      }
      setTabs([...current.filter((item) => item.id !== victim.id), next]);
      setActiveTabId(next.id);
      onNotify(t`已达 ${limit} 个标签页上限，已关闭最旧的「${victim.name}」`);
      return;
    }
    setTabs([...current, next]);
    setActiveTabId(next.id);
  };

  const openSavedRequest = (request: HttpRequest, collectionId: string, savedId: string, name: string) => {
    // 同一个已保存请求已经在标签里打开时，直接切过去，避免重复开新标签
    const existing = tabsRef.current.find((tab) => tab.savedId === savedId);
    if (existing) {
      setActiveTabId(existing.id);
      return;
    }
    openTab({ ...request, id: crypto.randomUUID(), name, savedId, collectionId, dirty: false });
  };

  const openHistory = (item: HistoryItem) => {
    openTab({
      ...item.request,
      id: crypto.randomUUID(),
      name: `${item.request.method} ${item.request.url}`,
      dirty: true,
    });
  };

  /** 已确认关闭后真正移除标签；保留页优先，否则激活第一个剩余标签 */
  const removeTabs = (tabIds: string[], preferredId?: string) => {
    const closing = new Set(tabIds);
    if (closing.size === 0) return;
    const keepId =
      preferredId && !closing.has(preferredId) ? preferredId : tabsRef.current.find((tab) => !closing.has(tab.id))?.id;
    setTabs((current) => current.filter((tab) => !closing.has(tab.id)));
    if (closing.has(activeTabIdRef.current)) setActiveTabId(keepId || '');
    setTabMenu(null);
  };

  const requestClose = (tabIds: string[], preferredId?: string) => {
    const closing = new Set(tabIds);
    setTabMenu(null);
    const deferred = onRequestClose(
      tabIds,
      tabsRef.current.filter((tab) => closing.has(tab.id) && tab.dirty),
      preferredId,
    );
    // 没有弹出提醒时立即关闭；preferredId 供批量关闭保留指定标签
    if (!deferred) removeTabs(tabIds, preferredId);
  };

  const closeTab = (id: string) => requestClose([id]);

  const duplicateTab = (id: string) => {
    const source = tabsRef.current.find((tab) => tab.id === id);
    if (!source) return;
    openTab({
      ...source,
      id: crypto.randomUUID(),
      name: t`${source.name} 副本`,
      // 副本必须保存成新请求，不能带着原请求的 savedId 去覆盖它
      savedId: undefined,
      dirty: true,
    });
    setTabMenu(null);
  };

  const startRename = (id: string) => {
    const tab = tabsRef.current.find((item) => item.id === id);
    if (!tab) return;
    setRenameValue(tab.name);
    setRenamingTabId(id);
    setTabMenu(null);
  };

  const commitRename = () => {
    const name = renameValue.trim();
    if (renamingTabId && name) {
      setTabs((current) => current.map((tab) => (tab.id === renamingTabId ? { ...tab, name, dirty: true } : tab)));
    }
    setRenamingTabId('');
  };

  const closeOtherTabs = (id: string) => {
    requestClose(
      tabsRef.current.filter((tab) => tab.id !== id).map((tab) => tab.id),
      id,
    );
  };

  const closeTabsToRight = (id: string) => {
    const index = tabsRef.current.findIndex((tab) => tab.id === id);
    if (index < 0) return;
    requestClose(
      tabsRef.current.slice(index + 1).map((tab) => tab.id),
      id,
    );
  };

  const closeAllTabs = () => requestClose(tabsRef.current.map((tab) => tab.id));

  const openTabMenu = (event: ReactMouseEvent<HTMLDivElement>, tabId: string) => {
    event.preventDefault();
    setActiveTabId(tabId);
    setTabMenu((current) => (current?.tabId === tabId ? null : { x: event.clientX, y: event.clientY, tabId }));
  };

  // 标签栏鼠标滚轮切换：纵向/横向滚动都按方向切到上/下一个标签
  useEffect(() => {
    const element = tabBarRef.current;
    if (!element) return;
    let accumulator = 0;
    let resetTimer = 0;
    const onWheel = (event: WheelEvent) => {
      const currentTabs = tabsRef.current;
      if (currentTabs.length < 2) return;
      const raw = Math.abs(event.deltaY) >= Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
      if (!raw) return;
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 120 : 1;
      accumulator += raw * unit;
      window.clearTimeout(resetTimer);
      resetTimer = window.setTimeout(() => {
        accumulator = 0;
      }, 250);
      if (Math.abs(accumulator) < 40) return;
      const index = currentTabs.findIndex((tab) => tab.id === activeTabIdRef.current);
      const direction = accumulator > 0 ? 1 : -1;
      const nextIndex = Math.min(currentTabs.length - 1, Math.max(0, (index < 0 ? 0 : index) + direction));
      if (nextIndex !== index) setActiveTabId(currentTabs[nextIndex].id);
      accumulator = 0;
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      element.removeEventListener('wheel', onWheel);
      window.clearTimeout(resetTimer);
    };
  }, []);

  // 右键菜单：点击别处、再次右键或 Esc 都关掉
  useEffect(() => {
    if (!tabMenu) return;
    const onMouseDown = (event: MouseEvent) => {
      if (event.button !== 0) return; // 右键交给 contextmenu 处理，避免影响再次右键关闭
      if (!(event.target as HTMLElement)?.closest?.('.tab-context-menu')) setTabMenu(null);
    };
    const onContextMenu = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (!target?.closest?.('.request-tab, .tab-context-menu')) setTabMenu(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setTabMenu(null);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [tabMenu]);

  return {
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
  };
}
