import type { MouseEvent as ReactMouseEvent, RefObject } from 'react';
import type { EditorTab } from '../types';
import type { LayoutMode } from '../prefs';
import { t } from '../i18n';

type Props = {
  tabs: EditorTab[];
  activeTabId: string;
  layoutMode: LayoutMode;
  /** 正在重命名的标签 id，非空时该标签名变成输入框 */
  renamingTabId: string;
  renameValue: string;
  /** 挂在标签栏容器上，用于注册滚轮切换标签 */
  barRef: RefObject<HTMLDivElement | null>;
  onActivate: (id: string) => void;
  onStartRename: (id: string) => void;
  onCommitRename: () => void;
  onRenameChange: (value: string) => void;
  onCancelRename: () => void;
  onOpenMenu: (event: ReactMouseEvent<HTMLDivElement>, tabId: string) => void;
  onClose: (id: string) => void;
  onNewTab: () => void;
  onToggleLayout: () => void;
};

export function TabBar({
  tabs,
  activeTabId,
  layoutMode,
  renamingTabId,
  renameValue,
  barRef,
  onActivate,
  onStartRename,
  onCommitRename,
  onRenameChange,
  onCancelRename,
  onOpenMenu,
  onClose,
  onNewTab,
  onToggleLayout,
}: Props) {
  return (
    <div className="tab-bar" ref={barRef} data-tip={t('鼠标滚轮切换标签，右键查看更多操作')}>
      {tabs.map((tab) => (
        <div
          key={tab.id}
          className={tab.id === activeTabId ? 'request-tab active' : 'request-tab'}
          onClick={() => onActivate(tab.id)}
          onDoubleClick={() => onStartRename(tab.id)}
          data-tip={t`${tab.method} ${tab.name}${tab.dirty ? t('（未保存）') : ''}`}
          onContextMenu={(event) => onOpenMenu(event, tab.id)}
        >
          <span className={`method-tag ${tab.method}`}>{tab.method}</span>
          {renamingTabId === tab.id ? (
            <input
              className="tab-name-input"
              value={renameValue}
              autoFocus
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) => onRenameChange(event.target.value)}
              onClick={(event) => event.stopPropagation()}
              onDoubleClick={(event) => event.stopPropagation()}
              onBlur={onCommitRename}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.key === 'Enter') onCommitRename();
                if (event.key === 'Escape') onCancelRename();
              }}
            />
          ) : (
            <span className="tab-name">{tab.name}</span>
          )}
          {tab.dirty && (
            <span className="dirty-dot" data-tip={t('有未保存的修改')}>
              •
            </span>
          )}
          <button
            className="tab-close"
            data-tip={t('关闭标签')}
            onClick={(event) => {
              event.stopPropagation();
              onClose(tab.id);
            }}
          >
            ×
          </button>
        </div>
      ))}
      <button className="add-tab" data-tip={t('新建请求')} onClick={onNewTab}>
        ＋
      </button>
      <button
        className="layout-toggle"
        data-tip={layoutMode === 'vertical' ? t('切换为左右布局') : t('切换为上下布局')}
        onClick={onToggleLayout}
      >
        <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden>
          <rect x="1.5" y="2" width="13" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth="1.2" />
          {layoutMode === 'vertical' ? (
            <line x1="1.5" y1="8" x2="14.5" y2="8" stroke="currentColor" strokeWidth="1.2" />
          ) : (
            <line x1="8" y1="2" x2="8" y2="14" stroke="currentColor" strokeWidth="1.2" />
          )}
        </svg>
      </button>
    </div>
  );
}
