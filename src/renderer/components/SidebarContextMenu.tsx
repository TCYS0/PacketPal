import type { HttpRequest } from '../types';
import { t } from '../i18n';

export type SidebarMenu = {
  x: number;
  y: number;
  kind: 'collection' | 'request' | 'blank' | 'transfer';
  collectionId?: string;
  collectionName?: string;
  requestId?: string;
  request?: HttpRequest;
  requestName?: string;
};

type Actions = {
  newRequest: (collectionId?: string) => void;
  newCollection: () => void;
  newChildCollection: (collectionId: string, collectionName: string) => void;
  exportCollection: (collectionId: string, name: string) => void;
  renameCollection: (collectionId: string, name: string) => void;
  deleteCollection: (collectionId: string, name: string) => void;
  openRequest: (collectionId: string, request: HttpRequest, requestId: string, name: string) => void;
  duplicateRequest: (request: HttpRequest, collectionId: string, name: string) => void;
  renameRequest: (collectionId: string, requestId: string, name: string) => void;
  deleteRequest: (collectionId: string, requestId: string, name: string) => void;
  exportAll: () => void;
  exportCurrentCollection: () => void;
  importRequests: () => void;
  expandAll: () => void;
  collapseAll: () => void;
};

type Props = {
  menu: SidebarMenu;
  actions: Actions;
  /** 没有打开任何集合里的请求时，「导出当前集合」置灰 */
  canExportCurrentCollection: boolean;
  onClose: () => void;
};

/**
 * 侧栏右键菜单。
 *
 * 集合 / 请求 / 空白区 / 导入导出 四种来源共用一个浮层，
 * 菜单项本身只负责「先关菜单，再执行回调」。
 */
export function SidebarContextMenu({ menu, actions, canExportCurrentCollection, onClose }: Props) {
  const run = (action: () => void) => {
    onClose();
    action();
  };

  const collectionId = menu.collectionId || '';
  const collectionName = menu.collectionName || '';
  const requestId = menu.requestId || '';
  const request = menu.request;
  const requestName = menu.requestName || request?.name || '';

  return (
    <div
      className="sidebar-context-menu"
      style={{
        left: Math.max(4, Math.min(menu.x, window.innerWidth - 200)),
        top: Math.max(4, Math.min(menu.y, window.innerHeight - 268)),
      }}
      onMouseDown={(event) => event.stopPropagation()}
    >
      {menu.kind === 'collection' && (
        <>
          <button className="tab-menu-item" onClick={() => run(() => actions.newRequest(collectionId))}>
            {t('在此新建请求')}
          </button>
          <button
            className="tab-menu-item"
            onClick={() => run(() => actions.newChildCollection(collectionId, collectionName))}
          >
            {t('新建子集合')}
          </button>
          <button
            className="tab-menu-item"
            onClick={() => run(() => actions.exportCollection(collectionId, collectionName || t('集合')))}
          >
            {t('导出该集合…')}
          </button>
          <div className="tab-menu-sep" />
          <button
            className="tab-menu-item"
            onClick={() => run(() => actions.renameCollection(collectionId, collectionName))}
          >
            {t('重命名')}
          </button>
          <button
            className="tab-menu-item danger"
            onClick={() => run(() => actions.deleteCollection(collectionId, collectionName))}
          >
            {t('删除集合')}
          </button>
        </>
      )}

      {menu.kind === 'request' && (
        <>
          <button
            className="tab-menu-item"
            onClick={() =>
              run(() => {
                if (request && collectionId) actions.openRequest(collectionId, request, requestId, requestName);
              })
            }
          >
            {t('打开请求')}
          </button>
          <button
            className="tab-menu-item"
            onClick={() =>
              run(() => {
                if (request && collectionId) actions.duplicateRequest(request, collectionId, requestName);
              })
            }
          >
            {t('复制请求')}
          </button>
          <div className="tab-menu-sep" />
          <button
            className="tab-menu-item"
            onClick={() => run(() => actions.renameRequest(collectionId, requestId, requestName))}
          >
            {t('重命名')}
          </button>
          <button
            className="tab-menu-item danger"
            onClick={() => run(() => actions.deleteRequest(collectionId, requestId, requestName))}
          >
            {t('删除请求')}
          </button>
        </>
      )}

      {menu.kind === 'transfer' && (
        <>
          <button className="tab-menu-item" onClick={() => run(actions.exportAll)}>
            {t('导出全部请求…')}
          </button>
          <button
            className="tab-menu-item"
            disabled={!canExportCurrentCollection}
            onClick={() => run(actions.exportCurrentCollection)}
          >
            {t('导出当前集合…')}
          </button>
          <div className="tab-menu-sep" />
          <button className="tab-menu-item" onClick={() => run(actions.importRequests)}>
            {t('导入请求文件…')}
          </button>
        </>
      )}

      {menu.kind === 'blank' && (
        <>
          <button className="tab-menu-item" onClick={() => run(() => actions.newRequest())}>
            {t('新建请求')}
          </button>
          <button className="tab-menu-item" onClick={() => run(actions.newCollection)}>
            {t('新建集合')}
          </button>
          <div className="tab-menu-sep" />
          <button className="tab-menu-item" onClick={() => run(actions.expandAll)}>
            {t('全部展开')}
          </button>
          <button className="tab-menu-item" onClick={() => run(actions.collapseAll)}>
            {t('全部收起')}
          </button>
          <button className="tab-menu-item" onClick={() => run(actions.importRequests)}>
            {t('导入请求文件…')}
          </button>
        </>
      )}
    </div>
  );
}
