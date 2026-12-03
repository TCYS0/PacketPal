import type {
  Dispatch,
  DragEvent as ReactDragEvent,
  MouseEvent as ReactMouseEvent,
  ReactNode,
  SetStateAction,
} from 'react';
import type { Collection, HttpRequest } from '../types';
import { METHOD_CLASS, shortUrl, type TreeNode } from '../collectionTree';
import { pointerRatio, type DragItem, type DropLine } from '../sidebarDrag';
import { FolderGlyph } from './glyphs';
import { t } from '../i18n';

type Props = {
  nodes: TreeNode[];
  /** 搜索关键字；非空时强制展开，保证命中项可见 */
  query: string;
  expanded: Record<string, boolean>;
  /** 定位后高亮的请求 id */
  flashId: string;
  drag: DragItem | null;
  dropTarget: string | null;
  dropLine: DropLine | null;
  setExpanded: Dispatch<SetStateAction<Record<string, boolean>>>;
  setDropTarget: Dispatch<SetStateAction<string | null>>;
  setDropLine: Dispatch<SetStateAction<DropLine | null>>;
  onStartDrag: (event: ReactDragEvent, item: DragItem, label: string) => void;
  onEndDrag: () => void;
  onDropOnCollection: (event: ReactDragEvent, node: TreeNode) => void;
  onDropOnRequest: (event: ReactDragEvent, node: TreeNode, requestId: string) => void;
  onOpenCollectionMenu: (event: ReactMouseEvent, collection: Collection) => void;
  onOpenRequestMenu: (event: ReactMouseEvent, collectionId: string, request: HttpRequest) => void;
  onOpenRequest: (request: HttpRequest, collectionId: string, savedId: string, name: string) => void;
  onAskDeleteCollection: (collection: Collection) => void;
  onAskDeleteRequest: (collectionId: string, requestId: string, name: string) => void;
};

/**
 * 集合树。
 *
 * 只负责渲染与拖拽手势判定，所有写操作都通过回调交给上层，
 * 这样排序/删除逻辑与视图保持分离。
 */
export function CollectionTree({
  nodes,
  query,
  expanded,
  flashId,
  drag,
  dropTarget,
  dropLine,
  setExpanded,
  setDropTarget,
  setDropLine,
  onStartDrag,
  onEndDrag,
  onDropOnCollection,
  onDropOnRequest,
  onOpenCollectionMenu,
  onOpenRequestMenu,
  onOpenRequest,
  onAskDeleteCollection,
  onAskDeleteRequest,
}: Props) {
  const renderNode = (node: TreeNode): ReactNode => {
    const isExpanded = query ? true : expanded[node.id] !== false;
    const isDropTarget = dropTarget === node.id;
    const isDragging = drag?.kind === 'collection' && drag.id === node.id;
    const lineClass = dropLine?.kind === 'collection' && dropLine.id === node.id ? ` drop-line-${dropLine.where}` : '';

    return (
      <div key={node.id} className="collection-node">
        <div
          className={`collection-title${isDropTarget ? ' drop-target' : ''}${isDragging ? ' dragging' : ''}${lineClass}`}
          onClick={() => setExpanded((prev) => ({ ...prev, [node.id]: prev[node.id] === false }))}
          onContextMenu={(event) => onOpenCollectionMenu(event, node)}
          data-tip={t`${node.name}\n拖动可调整顺序，拖到集合中间可变成子集合`}
          draggable
          onDragStart={(event) => onStartDrag(event, { kind: 'collection', id: node.id }, node.name)}
          onDragEnd={onEndDrag}
          onDragOver={(event) => {
            if (!drag) return;
            if (drag.kind === 'collection' && drag.id === node.id) return;
            event.preventDefault();
            event.stopPropagation();
            event.dataTransfer.dropEffect = 'move';
            const ratio = pointerRatio(event);
            // 集合拖到上下边缘 = 同级排序；拖到中间 = 成为子集合
            if (drag.kind === 'collection' && (ratio < 0.32 || ratio > 0.68)) {
              const where: 'before' | 'after' = ratio < 0.32 ? 'before' : 'after';
              if (dropLine?.kind !== 'collection' || dropLine.id !== node.id || dropLine.where !== where) {
                setDropLine({ kind: 'collection', id: node.id, where });
                setDropTarget(null);
              }
            } else {
              if (dropLine) setDropLine(null);
              if (dropTarget !== node.id) setDropTarget(node.id);
            }
          }}
          onDragLeave={(event) => {
            const next = event.relatedTarget as Node | null;
            if (!next || !event.currentTarget.contains(next)) {
              setDropTarget((current) => (current === node.id ? null : current));
              setDropLine((current) => (current?.kind === 'collection' && current.id === node.id ? null : current));
            }
          }}
          onDrop={(event) => onDropOnCollection(event, node)}
        >
          <span className="chevron">{isExpanded ? '▾' : '▸'}</span>
          <FolderGlyph open={isExpanded} />
          <span className="collection-name">{node.name}</span>
          <button
            className="icon-btn delete-collection"
            data-tip={t('删除集合')}
            onClick={(event) => {
              event.stopPropagation();
              onAskDeleteCollection(node);
            }}
          >
            ×
          </button>
        </div>

        {isExpanded && (
          <div
            className="request-list"
            onDragOver={(event) => {
              if (drag?.kind !== 'request') return;
              event.preventDefault();
              event.stopPropagation();
              event.dataTransfer.dropEffect = 'move';
            }}
            onDrop={(event) => onDropOnCollection(event, node)}
          >
            {node.children.map((child) => renderNode(child))}
            {node.requests.map((request) => {
              const savedId = (request as { id?: string }).id || '';
              const isRequestDragging = drag?.kind === 'request' && drag.requestId === savedId;
              const requestLineClass =
                dropLine?.kind === 'request' && dropLine.id === savedId ? ` drop-line-${dropLine.where}` : '';
              return (
                <div
                  key={savedId || request.name}
                  data-request-id={savedId || undefined}
                  className={`request-node${isRequestDragging ? ' dragging' : ''}${requestLineClass}${
                    flashId && flashId === savedId ? ' flash' : ''
                  }`}
                  onContextMenu={(event) => onOpenRequestMenu(event, node.id, request)}
                  draggable
                  onDragStart={(event) =>
                    onStartDrag(event, { kind: 'request', collectionId: node.id, requestId: savedId }, request.name)
                  }
                  onDragEnd={onEndDrag}
                  onDragOver={(event) => {
                    if (drag?.kind !== 'request') return;
                    if (drag.requestId === savedId && drag.collectionId === node.id) return;
                    event.preventDefault();
                    event.stopPropagation();
                    event.dataTransfer.dropEffect = 'move';
                    const where: 'before' | 'after' = pointerRatio(event) < 0.5 ? 'before' : 'after';
                    if (dropLine?.kind !== 'request' || dropLine.id !== savedId || dropLine.where !== where) {
                      setDropLine({ kind: 'request', id: savedId, where });
                      setDropTarget(null);
                    }
                  }}
                  onDragLeave={(event) => {
                    const next = event.relatedTarget as Node | null;
                    if (!next || !event.currentTarget.contains(next)) {
                      setDropLine((current) =>
                        current?.kind === 'request' && current.id === savedId ? null : current,
                      );
                    }
                  }}
                  onDrop={(event) => onDropOnRequest(event, node, savedId)}
                  data-tip={t('拖动可调整顺序，或移动到其他集合')}
                >
                  <button
                    className="request-link"
                    data-tip={`${request.name}${request.url ? `\n${shortUrl(request.url)}` : ''}`}
                    onClick={() => onOpenRequest(request, node.id, savedId, request.name)}
                  >
                    <span className={METHOD_CLASS[request.method] || 'm-get'}>{request.method}</span>
                    <span>{request.name}</span>
                  </button>
                  <button
                    className="icon-btn"
                    data-tip={t('删除请求')}
                    onClick={() => onAskDeleteRequest(node.id, savedId, request.name)}
                  >
                    ×
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  // 每层都从同一份 nodes 递归渲染，父级由调用方拼好
  return <>{nodes.map((node) => renderNode(node))}</>;
}
