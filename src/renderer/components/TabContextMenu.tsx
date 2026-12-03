import type { MouseEvent as ReactMouseEvent } from 'react';
import { t } from '../i18n';

export type TabMenuState = { x: number; y: number; tabId: string };

type Props = {
  menu: TabMenuState;
  onNewTab: () => void;
  onDuplicate: (tabId: string) => void;
  onRename: (tabId: string) => void;
  onClose: (tabId: string) => void;
  onCloseOthers: (tabId: string) => void;
  onCloseRight: (tabId: string) => void;
  onCloseAll: () => void;
};

/** 标签栏右键菜单：位置按视口夹取，避免贴边时被裁掉 */
export function TabContextMenu({
  menu,
  onNewTab,
  onDuplicate,
  onRename,
  onClose,
  onCloseOthers,
  onCloseRight,
  onCloseAll,
}: Props) {
  return (
    <div
      className="tab-context-menu"
      style={{
        left: Math.max(4, Math.min(menu.x, window.innerWidth - 190)),
        top: Math.max(4, Math.min(menu.y, window.innerHeight - 240)),
      }}
      onMouseDown={(event: ReactMouseEvent) => event.stopPropagation()}
    >
      <button className="tab-menu-item" onClick={onNewTab}>
        {t('新建请求')}
      </button>
      <button className="tab-menu-item" onClick={() => onDuplicate(menu.tabId)}>
        {t('复制请求')}
      </button>
      <button className="tab-menu-item" onClick={() => onRename(menu.tabId)}>
        {t('重命名')}
      </button>
      <div className="tab-menu-sep" />
      <button className="tab-menu-item danger" onClick={() => onClose(menu.tabId)}>
        {t('关闭')}
      </button>
      <button className="tab-menu-item" onClick={() => onCloseOthers(menu.tabId)}>
        {t('关闭其他')}
      </button>
      <button className="tab-menu-item" onClick={() => onCloseRight(menu.tabId)}>
        {t('关闭右侧')}
      </button>
      <div className="tab-menu-sep" />
      <button className="tab-menu-item danger" onClick={onCloseAll}>
        {t('关闭全部')}
      </button>
    </div>
  );
}
