import type { HttpRequest } from '../types';
import { t } from '../i18n';

/** 集合标记色候选：偏柔和，避免侧栏文字看不清 */
const COLLECTION_COLORS = [
  { value: '#d95a1f', label: '橙' },
  { value: '#e0483d', label: '红' },
  { value: '#d99a10', label: '黄' },
  { value: '#3fa45a', label: '绿' },
  { value: '#1f9fc4', label: '青' },
  { value: '#3b74d9', label: '蓝' },
  { value: '#8a5bd6', label: '紫' },
  { value: '#c55b9e', label: '粉' },
];

export type SidebarMenu = {
  x: number;
  y: number;
  kind: 'collection' | 'request' | 'blank' | 'transfer';
  collectionId?: string;
  collectionName?: string;
  /** 集合当前标记色，用于二级菜单高亮已选中的颜色 */
  collectionColor?: string;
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
  /** 直接应用颜色（二级菜单点色块即生效），传 null 表示清除 */
  setCollectionColor: (collectionId: string, color: string | null) => void;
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
  // 二级菜单默认向右展开；靠近屏幕右缘时翻转到左侧，避免被窗口裁掉
  const submenuFlip = menu.x > window.innerWidth - 340;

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
          {/* 悬停展开二级菜单，直接点色块即生效，不再弹设置窗口 */}
          <div className={`sidebar-submenu-wrap${submenuFlip ? ' flip' : ''}`}>
            <div className="tab-menu-item has-submenu" tabIndex={0}>
              {t('设置颜色')}
              <span className="submenu-arrow">›</span>
            </div>
            <div className="sidebar-submenu">
              <div className="sidebar-submenu-head">{t('设置集合颜色')}</div>
              <div className="sidebar-submenu-colors">
                {COLLECTION_COLORS.map((color) => (
                  <button
                    key={color.value}
                    className={`sidebar-color-item${menu.collectionColor === color.value ? ' active' : ''}`}
                    onClick={() => run(() => actions.setCollectionColor(collectionId, color.value))}
                  >
                    <span className="sidebar-color-dot" style={{ backgroundColor: color.value }} />
                    <span>{t(color.label)}</span>
                    {menu.collectionColor === color.value && <span className="sidebar-color-check">✓</span>}
                  </button>
                ))}
              </div>
              <div className="tab-menu-sep" />
              <button
                className={`tab-menu-item${!menu.collectionColor ? ' active' : ''}`}
                onClick={() => run(() => actions.setCollectionColor(collectionId, null))}
              >
                {t('无颜色')}
                {!menu.collectionColor && <span className="sidebar-color-check">✓</span>}
              </button>
            </div>
          </div>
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
