import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import type { Collection, HistoryItem, HttpRequest, StoreData } from '../types';
import { METHOD_CLASS, buildTree, filterTree, nextSiblingId, requestIdOf, type TreeNode } from '../collectionTree';
import { DRAG_MIME, type DragItem, type DropLine } from '../sidebarDrag';
import { CollectionTree } from './CollectionTree';
import { ConfirmDialog, PromptDialog } from './Modal';
import {
  CaretGlyph,
  CollapseAllGlyph,
  ExpandAllGlyph,
  LocateGlyph,
  NewCollectionGlyph,
  NewRequestGlyph,
  TransferGlyph,
} from './glyphs';
import { SidebarContextMenu, type SidebarMenu } from './SidebarContextMenu';
import { t } from '../i18n';

type Props = {
  data: StoreData;
  width: number;
  variableLabel: string;
  historyHint: string;
  historyTtlLabel: string;
  /** 当前标签页对应的已保存请求（用于「定位」） */
  activeRequestId?: string;
  activeRequestCollectionId?: string;
  onToast: (message: string) => void;
  onOpenRequest: (request: HttpRequest, collectionId: string, savedId: string, name: string) => void;
  onOpenHistory: (item: HistoryItem) => void;
  onNewRequest: (collectionId?: string) => void;
  /** 新建请求后需要在集合树里就地命名的请求 id */
  inlineRenameRequestId?: string;
  onInlineRenameDone?: () => void;
  onNewCollection: () => void;
  onCreateCollection: (name: string, parentId?: string) => void;
  onRenameCollection: (id: string, name: string) => void;
  onSetCollectionColor: (id: string, color: string | null) => void;
  onDeleteCollection: (id: string) => void;
  onRenameRequest: (collectionId: string, requestId: string, name: string) => void;
  onDuplicateRequest: (request: HttpRequest, collectionId: string, name: string) => void;
  onMoveCollection: (id: string, parentId: string | null) => void;
  onReorderRequest: (
    fromCollectionId: string,
    requestId: string,
    toCollectionId: string,
    beforeRequestId: string | null,
  ) => void;
  onReorderCollection: (id: string, parentId: string | null, beforeCollectionId: string | null) => void;
  onDeleteRequest: (collectionId: string, requestId: string) => void;
  onClearHistory: () => void;
  onManageEnvironments: () => void;
};

type PromptState = {
  title: string;
  label?: string;
  defaultValue?: string;
  placeholder?: string;
  confirmText?: string;
  persistent?: boolean;
  onSubmit: (value: string) => void;
};

/**
 * 左侧栏：集合树 + 请求历史 + 环境入口。
 *
 * 集合的新增/重命名/删除/拖拽排序都通过回调交给 App 落库，
 * 这里只维护展开状态、搜索关键字、拖拽手势和右键菜单。
 */
export function Sidebar({
  data,
  width,
  variableLabel,
  historyHint,
  historyTtlLabel,
  activeRequestId,
  activeRequestCollectionId,
  onToast,
  onOpenRequest,
  onOpenHistory,
  onNewRequest,
  inlineRenameRequestId = '',
  onInlineRenameDone,
  onNewCollection,
  onCreateCollection,
  onRenameCollection,
  onSetCollectionColor,
  onDeleteCollection,
  onRenameRequest,
  onDuplicateRequest,
  onMoveCollection,
  onReorderRequest,
  onReorderCollection,
  onDeleteRequest,
  onClearHistory,
  onManageEnvironments,
}: Props) {
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [showHistory, setShowHistory] = useState(true);
  const [menu, setMenu] = useState<SidebarMenu | null>(null);
  const [drag, setDrag] = useState<DragItem | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [dropLine, setDropLine] = useState<DropLine | null>(null);
  const [prompt, setPrompt] = useState<PromptState | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; message: string; onConfirm: () => void } | null>(null);
  const [flashId, setFlashId] = useState('');
  const [pendingLocate, setPendingLocate] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);

  const tree = useMemo(() => {
    const built = buildTree(data.collections);
    return query.trim() ? filterTree(built, query.trim()) : built;
  }, [data.collections, query]);

  // 展开某个集合及其所有父集合，保证它在树里可见
  const revealCollection = (collectionId: string) => {
    const parents = new Map(data.collections.map((collection) => [collection.id, collection.parentId || null]));
    const ids = [collectionId];
    let cursor = parents.get(collectionId) || null;
    let guard = 0;
    while (cursor && guard < 64) {
      ids.push(cursor);
      cursor = parents.get(cursor) || null;
      guard += 1;
    }
    setExpanded((prev) => {
      const next = { ...prev };
      ids.forEach((id) => {
        next[id] = true;
      });
      return next;
    });
  };

  // 全部展开 / 收起：以完整集合列表为准（搜索过滤时也能一次改全部）。
  // 标题栏是一个切换按钮（全部展开时点=收起），空白区右键菜单仍保留两个独立入口
  const allCollectionIds = useMemo(() => data.collections.map((collection) => collection.id), [data.collections]);
  const collapseAll = () => {
    const next: Record<string, boolean> = {};
    allCollectionIds.forEach((id) => {
      next[id] = false;
    });
    setExpanded(next);
    onToast(t`已收起全部 ${allCollectionIds.length} 个集合`);
  };
  const expandAll = () => {
    if (allCollectionIds.length === 0) {
      onToast(t('还没有集合'));
      return;
    }
    // 默认就是展开状态，清空记录即可（不用逐个置 true）
    setExpanded({});
    onToast(t`已展开全部 ${allCollectionIds.length} 个集合`);
  };

  // 是否所有集合都已展开（expanded[id] === false 才表示收起）
  const allExpanded = useMemo(
    () => allCollectionIds.every((id) => expanded[id] !== false),
    [allCollectionIds, expanded],
  );
  // 一个按钮搞定：已全部展开就收起，否则展开
  const toggleAll = () => {
    if (allExpanded) collapseAll();
    else expandAll();
  };

  // 当前标签页请求所在的集合（「导出当前集合」用它的名字与 id）
  const activeCollection = activeRequestCollectionId
    ? data.collections.find((collection) => collection.id === activeRequestCollectionId) || null
    : null;
  const activeCollectionName = activeCollection ? activeCollection.name : '';

  // 定位：找到当前标签页那条请求所在的集合并滚过去高亮
  const locateActive = () => {
    if (!activeRequestId) {
      onToast(t('当前请求还没保存到集合，无法定位'));
      return;
    }
    const owner =
      data.collections.find((collection) =>
        collection.requests.some((request) => (request as { id?: string }).id === activeRequestId),
      ) || data.collections.find((collection) => collection.id === activeRequestCollectionId);
    if (!owner) {
      onToast(t('当前请求不在任何集合里'));
      return;
    }
    if (query.trim()) setQuery('');
    revealCollection(owner.id);
    setPendingLocate(true);
  };

  // 展开、清空搜索都需要等一次渲染，再滚动到目标行
  useEffect(() => {
    if (!pendingLocate || !activeRequestId) return;
    const frame = window.requestAnimationFrame(() => {
      const row = listRef.current?.querySelector<HTMLElement>(`[data-request-id="${activeRequestId}"]`);
      if (!row) return; // 还没渲染出来，等下一次 tree/query 变化重试
      row.scrollIntoView({ block: 'center', behavior: 'smooth' });
      setFlashId(activeRequestId);
      setPendingLocate(false);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pendingLocate, activeRequestId, tree, query]);

  useEffect(() => {
    if (!flashId) return;
    const timer = window.setTimeout(() => setFlashId(''), 1500);
    return () => window.clearTimeout(timer);
  }, [flashId]);

  // 新建请求后自动展开所属集合、清空搜索，并滚动到该行以便就地命名
  useEffect(() => {
    if (!inlineRenameRequestId) return;
    const owner = data.collections.find((collection) =>
      collection.requests.some((request) => requestIdOf(request) === inlineRenameRequestId),
    );
    if (query.trim()) setQuery('');
    if (owner) revealCollection(owner.id);
    const frame = window.requestAnimationFrame(() => {
      const row = listRef.current?.querySelector<HTMLElement>(`[data-request-id="${inlineRenameRequestId}"]`);
      row?.scrollIntoView({ block: 'center' });
    });
    return () => window.cancelAnimationFrame(frame);
    // revealCollection 依赖 data.collections，这里只关心新建 id 的变化
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inlineRenameRequestId]);

  useEffect(() => {
    if (!menu) return;
    const onMouseDown = (event: MouseEvent) => {
      if (event.button !== 0) return;
      if (!(event.target as HTMLElement)?.closest?.('.sidebar-context-menu')) setMenu(null);
    };
    const onContextMenu = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      // 集合区空白处也会打开菜单，这里别把它们当成「点外面」立刻关掉
      if (!target?.closest?.('.sidebar-context-menu, .collection-title, .request-node, .collections-section'))
        setMenu(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenu(null);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menu]);

  const openCollectionMenu = (event: ReactMouseEvent, collection: Collection) => {
    event.preventDefault();
    event.stopPropagation();
    setMenu({
      x: event.clientX,
      y: event.clientY,
      kind: 'collection',
      collectionId: collection.id,
      collectionName: collection.name,
      collectionColor: collection.color,
    });
  };

  const openRequestMenu = (event: ReactMouseEvent, collectionId: string, request: HttpRequest) => {
    event.preventDefault();
    event.stopPropagation();
    setMenu({
      x: event.clientX,
      y: event.clientY,
      kind: 'request',
      collectionId,
      requestId: (request as { id?: string }).id,
      request,
      requestName: request.name,
    });
  };

  const openBlankMenu = (event: ReactMouseEvent) => {
    event.preventDefault();
    setMenu({ x: event.clientX, y: event.clientY, kind: 'blank' });
  };

  // 导出集合（含子集合）到文件：别人用同一个「导入请求」就能拿到
  const exportCollection = async (collectionId: string, name: string) => {
    try {
      const result = await window.api.exportRequests({ collectionId });
      if (result.canceled) return;
      onToast(t`已导出「${name}」：${result.requests} 个请求`);
    } catch (error) {
      onToast(t`导出失败：${(error as Error).message}`);
    }
  };

  const exportAll = async () => {
    try {
      const result = await window.api.exportRequests();
      if (result.canceled) return;
      onToast(t`已导出 ${result.collections} 个集合、${result.requests} 个请求`);
    } catch (error) {
      onToast(t`导出失败：${(error as Error).message}`);
    }
  };

  const importRequests = async () => {
    try {
      const result = await window.api.importRequests();
      if (result.canceled) return;
      const summary = result.summary;
      onToast(summary ? t`已导入 ${summary.collections} 个集合、${summary.requests} 个请求` : t('导入完成'));
    } catch (error) {
      onToast(t`导入失败：${(error as Error).message}`);
    }
  };

  // ---- 拖拽排序 / 移动 ----
  const startDrag = (event: ReactDragEvent, item: DragItem, label: string) => {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData(DRAG_MIME, JSON.stringify(item));
    event.dataTransfer.setData('text/plain', label);
    setDrag(item);
  };

  const endDrag = () => {
    setDrag(null);
    setDropTarget(null);
    setDropLine(null);
  };

  const readDrag = (event: ReactDragEvent): DragItem | null => {
    if (drag) return drag;
    try {
      const raw = event.dataTransfer.getData(DRAG_MIME);
      return raw ? (JSON.parse(raw) as DragItem) : null;
    } catch {
      return null;
    }
  };

  // 拖到集合标题：请求 = 移动到该集合末尾；集合 = 插入到标题上/下边线或成为子集合
  const handleDropOnCollection = (event: ReactDragEvent, node: TreeNode) => {
    event.preventDefault();
    event.stopPropagation();
    const item = readDrag(event);
    const line = dropLine && dropLine.kind === 'collection' && dropLine.id === node.id ? dropLine : null;
    endDrag();
    if (!item) return;
    if (item.kind === 'request') {
      if (item.requestId) onReorderRequest(item.collectionId, item.requestId, node.id, null);
      return;
    }
    if (item.id === node.id) return;
    if (line) {
      const parentId = node.parentId || null;
      const beforeId = line.where === 'before' ? node.id : nextSiblingId(data.collections, node);
      onReorderCollection(item.id, parentId, beforeId);
    } else {
      onMoveCollection(item.id, node.id);
    }
  };

  // 拖到请求行：按上下半区插入到该请求之前/之后（可跨集合）
  const handleDropOnRequest = (event: ReactDragEvent, node: TreeNode, requestId: string) => {
    event.preventDefault();
    event.stopPropagation();
    const item = readDrag(event);
    const where = dropLine && dropLine.kind === 'request' && dropLine.id === requestId ? dropLine.where : 'before';
    endDrag();
    if (!item || item.kind !== 'request' || !item.requestId) return;
    const index = node.requests.findIndex((request) => (request as { id?: string }).id === requestId);
    const nextRequest = node.requests[index + 1] as { id?: string } | undefined;
    const beforeId = where === 'before' ? requestId : nextRequest ? (nextRequest.id ?? null) : null;
    onReorderRequest(item.collectionId, item.requestId, node.id, beforeId);
  };

  const handleDropOnRoot = (event: ReactDragEvent) => {
    event.preventDefault();
    const item = readDrag(event);
    endDrag();
    if (item?.kind === 'collection') onMoveCollection(item.id, null);
  };

  // ---- 删除确认与重命名弹窗 ----
  const askDeleteCollection = (collection: { id: string; name: string }) => {
    setConfirm({
      title: t('删除集合'),
      message: t`删除集合「${collection.name}」及其子集合和请求？`,
      onConfirm: () => {
        setConfirm(null);
        onDeleteCollection(collection.id);
      },
    });
  };

  const askDeleteRequest = (collectionId: string, requestId: string, name: string) => {
    setConfirm({
      title: t('删除请求'),
      message: t`删除请求「${name}」？`,
      onConfirm: () => {
        setConfirm(null);
        onDeleteRequest(collectionId, requestId);
      },
    });
  };

  const askRenameCollection = (collectionId: string, name: string) => {
    setPrompt({
      title: t('重命名集合'),
      label: t('集合名称'),
      defaultValue: name,
      confirmText: t('保存'),
      onSubmit: (next) => {
        setPrompt(null);
        if (collectionId) onRenameCollection(collectionId, next);
      },
    });
  };

  const askRenameRequest = (collectionId: string, requestId: string, name: string) => {
    setPrompt({
      title: t('重命名请求'),
      label: t('请求名称'),
      defaultValue: name,
      confirmText: t('保存'),
      onSubmit: (next) => {
        setPrompt(null);
        if (collectionId && requestId) onRenameRequest(collectionId, requestId, next);
      },
    });
  };

  const askNewChildCollection = (collectionId: string, collectionName: string) => {
    setPrompt({
      title: t('新建子集合'),
      label: t`父集合：${collectionName}`,
      placeholder: t('请输入子集合名称'),
      persistent: true,
      confirmText: t('创建'),
      onSubmit: (name) => {
        setPrompt(null);
        if (collectionId) onCreateCollection(name, collectionId);
      },
    });
  };

  return (
    <aside className="sidebar" style={{ width }}>
      <div className="sidebar-top">
        <input
          className="search-input"
          placeholder={t('搜索请求…')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      <div
        className="sidebar-section collections-section"
        onContextMenu={(event) => {
          const target = event.target as HTMLElement;
          if (target?.closest?.('.collection-title, .request-node, .section-header')) return;
          openBlankMenu(event);
        }}
      >
        <div className="section-header">
          <span>{t('集合')}</span>
          <span className="section-actions">
            <button
              className="icon-action"
              data-tip={t('定位当前打开的请求')}
              onClick={locateActive}
              aria-label={t('定位当前请求')}
            >
              <LocateGlyph />
            </button>
            <button
              className="icon-action"
              data-tip={allExpanded ? t('一键收起') : t('一键展开')}
              onClick={toggleAll}
              aria-label={allExpanded ? t('一键收起') : t('一键展开')}
            >
              {allExpanded ? <CollapseAllGlyph /> : <ExpandAllGlyph />}
            </button>
            <button
              className="icon-action"
              data-tip={t('新建请求')}
              onClick={() => onNewRequest()}
              aria-label={t('新建请求')}
            >
              <NewRequestGlyph />
            </button>
            <button
              className="icon-action"
              data-tip={t('新建集合')}
              onClick={onNewCollection}
              aria-label={t('新建集合')}
            >
              <NewCollectionGlyph />
            </button>
            <button
              className="icon-action"
              data-tip={t('导入 / 导出请求')}
              aria-label={t('导入导出')}
              onMouseDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                const rect = event.currentTarget.getBoundingClientRect();
                setMenu((current) =>
                  current?.kind === 'transfer' ? null : { x: rect.right - 196, y: rect.bottom + 6, kind: 'transfer' },
                );
              }}
            >
              <TransferGlyph />
            </button>
          </span>
        </div>

        <div
          ref={listRef}
          className={`collection-list${dropTarget === 'root' ? ' drop-root' : ''}`}
          onDragOver={(event) => {
            if (drag?.kind !== 'collection') return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
            if (dropTarget !== 'root') setDropTarget('root');
          }}
          onDragLeave={(event) => {
            const next = event.relatedTarget as Node | null;
            if (!next || !event.currentTarget.contains(next)) {
              setDropTarget((current) => (current === 'root' ? null : current));
            }
          }}
          onDrop={handleDropOnRoot}
        >
          {tree.length === 0 && <p className="side-empty">{t('暂无集合，点击“＋集合”创建')}</p>}
          <CollectionTree
            nodes={tree}
            query={query}
            expanded={expanded}
            flashId={flashId}
            drag={drag}
            dropTarget={dropTarget}
            dropLine={dropLine}
            setExpanded={setExpanded}
            setDropTarget={setDropTarget}
            setDropLine={setDropLine}
            onStartDrag={startDrag}
            onEndDrag={endDrag}
            onDropOnCollection={handleDropOnCollection}
            onDropOnRequest={handleDropOnRequest}
            onOpenCollectionMenu={openCollectionMenu}
            onOpenRequestMenu={openRequestMenu}
            onOpenRequest={onOpenRequest}
            onAskDeleteCollection={(collection) => askDeleteCollection(collection)}
            onAskDeleteRequest={askDeleteRequest}
            onRenameRequest={onRenameRequest}
            inlineRenameRequestId={inlineRenameRequestId}
            onInlineRenameDone={() => onInlineRenameDone?.()}
          />
        </div>
      </div>

      <div className="sidebar-section history-section">
        <div className="section-header">
          <button
            className={`collapse-btn${showHistory ? ' open' : ''}`}
            onClick={() => setShowHistory((value) => !value)}
            aria-expanded={showHistory}
            data-tip={showHistory ? t('收起历史记录') : t('展开历史记录')}
          >
            <CaretGlyph open={showHistory} />
            {t('历史记录')}
            <span className="section-count" aria-hidden>
              {data.history.length}
            </span>
          </button>
          <span className="section-note" data-tip={t`历史记录保留：${historyTtlLabel}`}>
            {historyTtlLabel}
          </span>
          {data.history.length > 0 && (
            <button className="text-btn" onClick={onClearHistory}>
              {t('清空')}
            </button>
          )}
        </div>
        {showHistory && (
          <div className="history-list">
            {data.history.length === 0 && <p className="side-empty">{historyHint}</p>}
            {data.history.map((item) => (
              <button
                key={item.id}
                className="history-item"
                data-tip={t`${item.name}\n状态 ${item.response.status || (item.response.error ? t('请求失败') : '—')} · 耗时 ${item.response.timeMs} ms`}
                onClick={() => onOpenHistory(item)}
              >
                <span className={METHOD_CLASS[item.request.method] || 'm-get'}>{item.request.method}</span>
                <span className="history-url">
                  {item.response.status || (item.response.error ? 'ERR' : '—')} {item.request.url}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      <button className="env-footer" onClick={onManageEnvironments}>
        <span className="env-dot" />
        <span>{variableLabel}</span>
        <span className="chevron">›</span>
      </button>

      {menu && (
        <SidebarContextMenu
          menu={menu}
          canExportCurrentCollection={!!activeCollectionName}
          onClose={() => setMenu(null)}
          actions={{
            newRequest: onNewRequest,
            newCollection: onNewCollection,
            newChildCollection: askNewChildCollection,
            exportCollection: (collectionId, name) => void exportCollection(collectionId, name),
            renameCollection: askRenameCollection,
            setCollectionColor: (collectionId, color) => onSetCollectionColor(collectionId, color),
            deleteCollection: (collectionId, name) => askDeleteCollection({ id: collectionId, name }),
            openRequest: (collectionId, request, requestId, name) =>
              onOpenRequest(request, collectionId, requestId, name),
            duplicateRequest: onDuplicateRequest,
            renameRequest: askRenameRequest,
            deleteRequest: askDeleteRequest,
            exportAll: () => void exportAll(),
            exportCurrentCollection: () =>
              void exportCollection(activeRequestCollectionId || '', activeCollectionName || t('集合')),
            importRequests: () => void importRequests(),
            expandAll,
            collapseAll,
          }}
        />
      )}

      {prompt && (
        <PromptDialog
          title={prompt.title}
          label={prompt.label}
          defaultValue={prompt.defaultValue}
          placeholder={prompt.placeholder}
          confirmText={prompt.confirmText}
          persistent={prompt.persistent}
          onConfirm={prompt.onSubmit}
          onCancel={() => setPrompt(null)}
        />
      )}
      {confirm && (
        <ConfirmDialog
          title={confirm.title}
          message={confirm.message}
          onConfirm={confirm.onConfirm}
          onCancel={() => setConfirm(null)}
        />
      )}
    </aside>
  );
}
