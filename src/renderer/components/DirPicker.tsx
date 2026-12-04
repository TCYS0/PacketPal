import { useCallback, useEffect, useRef, useState } from 'react';
import type { DirListing } from '../types';
import { Modal } from './Modal';
import { t } from '../i18n';

type Props = {
  title?: string;
  initialPath?: string;
  confirmText?: string;
  onSelect: (path: string) => void;
  onClose: () => void;
};

// 应用内目录浏览器：替代系统原生 showOpenDialog，风格与软件一致
export function DirPicker({
  title = t('选择目录'),
  initialPath,
  confirmText = t('选择此目录'),
  onSelect,
  onClose,
}: Props) {
  const [listing, setListing] = useState<DirListing | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef(0);

  const load = useCallback(async (target?: string) => {
    const id = ++requestId.current;
    setLoading(true);
    try {
      const result = await window.api.listDir(target);
      // 快速连续切换目录时，只接受最后一次请求的结果，避免旧响应覆盖新目录
      if (id !== requestId.current) return;
      setListing(result);
      setError(result.error ? t`无法读取该目录：${result.error}` : '');
    } catch (err) {
      if (id !== requestId.current) return;
      setError(t`无法读取目录：${(err as Error).message}`);
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(initialPath);
  }, [load, initialPath]);

  const crumbs = (() => {
    if (!listing) return [] as { label: string; path: string }[];
    const parts = listing.path.split('/').filter(Boolean);
    const items: { label: string; path: string }[] = [{ label: t('磁盘根目录'), path: '/' }];
    let cursor = '';
    parts.forEach((part) => {
      cursor += `/${part}`;
      items.push({ label: part, path: cursor });
    });
    return items;
  })();

  return (
    <Modal title={title} onClose={onClose} wide>
      <div className="dir-picker">
        <div className="dir-shortcuts">
          {(listing?.shortcuts || []).map((item) => (
            <button
              key={item.path}
              className={`dir-chip${listing?.path === item.path ? ' active' : ''}`}
              onClick={() => void load(item.path)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="dir-location">
          <button
            className="dir-up"
            disabled={!listing?.parent}
            onClick={() => listing?.parent && void load(listing.parent)}
            data-tip={t('回到上一级目录')}
          >
            <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden>
              <path
                d="M8 12.5V3.5M8 3.5 4 7.5M8 3.5l4 4"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <div className="dir-crumbs">
            {crumbs.map((crumb, index) => (
              <span key={crumb.path} className="dir-crumb-wrap">
                {index > 0 && <span className="dir-crumb-sep">/</span>}
                <button className="dir-crumb" onClick={() => void load(crumb.path)}>
                  {crumb.label}
                </button>
              </span>
            ))}
          </div>
        </div>

        <div className="dir-list">
          {loading && <div className="dir-empty">{t('读取中…')}</div>}
          {!loading && error && <div className="dir-empty error">{error}</div>}
          {!loading && !error && listing?.dirs.length === 0 && (
            <div className="dir-empty">{t('此目录下没有子文件夹')}</div>
          )}
          {!loading &&
            listing?.dirs.map((dir) => (
              <button key={dir.path} className="dir-row" onClick={() => void load(dir.path)}>
                <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden className="dir-row-icon">
                  <path
                    d="M1.6 4.1c0-.7.6-1.3 1.3-1.3h2.9l1.5 1.7h6.2c.7 0 1.3.6 1.3 1.3v5.9c0 .7-.6 1.3-1.3 1.3H2.9c-.7 0-1.3-.6-1.3-1.3V4.1Z"
                    fill="currentColor"
                    opacity="0.14"
                  />
                  <path
                    d="M1.6 4.1c0-.7.6-1.3 1.3-1.3h2.9l1.5 1.7h6.2c.7 0 1.3.6 1.3 1.3v5.9c0 .7-.6 1.3-1.3 1.3H2.9c-.7 0-1.3-.6-1.3-1.3V4.1Z"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.2"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="dir-name">{dir.name}</span>
                <span className="dir-enter">›</span>
              </button>
            ))}
        </div>

        <div className="dir-current">
          <span className="dir-current-label">{t('当前目录')}</span>
          <code>{listing?.path || initialPath || '…'}</code>
        </div>

        <div className="modal-actions">
          <button className="ghost-btn" onClick={onClose}>
            {t('取消')}
          </button>
          <button className="primary-btn" disabled={!listing} onClick={() => listing && onSelect(listing.path)}>
            {confirmText}
          </button>
        </div>
      </div>
    </Modal>
  );
}
