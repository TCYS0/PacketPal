import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ResponseData, ResponseRecord } from '../types';
import { formatRecordTime, relativeTime } from '../responseHistory';
import { Select } from './Select';
import { CodeMirrorView, CollapseAllIcon, ExpandAllIcon, type CodeMirrorHandle } from './CodeMirrorView';
import { t } from '../i18n';

type Props = {
  response: ResponseData | null;
  loading: boolean;
  /** 当前请求的响应历史（新的在前） */
  records: ResponseRecord[];
  /** 正在查看的历史记录 id；null 表示看最近一次 */
  activeRecordId: string | null;
  /** 当前请求是否已保存到集合（未保存不会落盘历史） */
  historyEnabled: boolean;
  onPickRecord: (id: string | null) => void;
  onClearHistory: () => void;
};

type TopTab = 'body' | 'headers' | 'cookies' | 'request' | 'console';
type ViewMode = 'pretty' | 'raw' | 'preview';

function formatXml(text: string) {
  const normalized = text.replace(/>\s+</g, '><').replace(/></g, '>\n<');
  let depth = 0;
  return normalized
    .split('\n')
    .map((line) => {
      if (line.startsWith('</')) depth = Math.max(0, depth - 1);
      const output = `${'  '.repeat(depth)}${line}`;
      if (/^<[^!?/][^>]*[^/]>$/.test(line)) depth += 1;
      return output;
    })
    .join('\n');
}

// “美化”= 格式化响应报文。按报文内容识别 JSON / XML，不依赖 Content-Type。
function prettyPrint(body: string, contentType: string) {
  if (!body) return '';
  const text = body.charCodeAt(0) === 0xfeff ? body.slice(1) : body;
  const trimmed = text.trim();
  if (!trimmed) return text;
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return JSON.stringify(JSON.parse(trimmed), null, 2);
    } catch {
      return text;
    }
  }
  if (contentType.includes('xml') || trimmed.startsWith('<')) return formatXml(trimmed);
  return text;
}

function parseCookies(response: ResponseData) {
  const raw = response.headers['set-cookie'] || '';
  return raw
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [pair] = line.split(';');
      const idx = pair.indexOf('=');
      return idx > 0
        ? { name: pair.slice(0, idx).trim(), value: pair.slice(idx + 1).trim() }
        : { name: line, value: '' };
    });
}

export function ResponseViewer({
  response,
  loading,
  records,
  activeRecordId,
  historyEnabled,
  onPickRecord,
  onClearHistory,
}: Props) {
  const [topTab, setTopTab] = useState<TopTab>('body');
  const [viewMode, setViewMode] = useState<ViewMode>('pretty');
  const [format, setFormat] = useState('JSON');
  const [encoding, setEncoding] = useState('UTF-8');
  const [copied, setCopied] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  // 下拉用 fixed 定位挂到 body 上：响应工具栏是 overflow 容器，内联渲染会被裁掉
  const [menuPos, setMenuPos] = useState<{ top: number; right: number } | null>(null);
  const historyRef = useRef<HTMLDivElement>(null);
  const codeRef = useRef<CodeMirrorHandle>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const copiedTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(copiedTimer.current), []);

  const toggleHistory = () => {
    if (historyOpen) {
      setHistoryOpen(false);
      return;
    }
    const rect = historyRef.current?.getBoundingClientRect();
    if (rect) {
      setMenuPos({
        top: Math.round(rect.bottom + 6),
        right: Math.round(Math.max(8, window.innerWidth - rect.right)),
      });
    }
    setHistoryOpen(true);
  };

  // 点外部 / Esc / 窗口尺寸变化时收起历史下拉
  useEffect(() => {
    if (!historyOpen) return;
    const onMouseDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (historyRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setHistoryOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setHistoryOpen(false);
    };
    const onResize = () => setHistoryOpen(false);
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    };
  }, [historyOpen]);

  const copy = async () => {
    // 未发送请求时 response 为 null；cookies 分支此前用非空断言会抛 TypeError
    if (!response) return;
    const text =
      topTab === 'headers'
        ? JSON.stringify(response.headers || {}, null, 2)
        : topTab === 'cookies'
          ? JSON.stringify(parseCookies(response), null, 2)
          : topTab === 'request'
            ? response.url || ''
            : viewMode === 'pretty'
              ? prettyBody
              : response.body || '';
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      return;
    }
    setCopied(true);
    window.clearTimeout(copiedTimer.current);
    copiedTimer.current = window.setTimeout(() => setCopied(false), 1500);
  };

  const statusClass = response?.status && response.status < 400 ? 'status-ok' : 'status-error';
  // 当前正在查看的历史记录（activeRecordId 为空表示看最近一次）
  const activeRecord = activeRecordId ? records.find((item) => item.id === activeRecordId) || null : null;
  const latestId = records[0]?.id;
  const highlightId = activeRecordId || latestId;
  // 大响应体的 JSON.parse + stringify 很重，缓存到内容变化时才重算
  const prettyBody = useMemo(
    () => prettyPrint(response?.body || '', response?.contentType || ''),
    [response?.body, response?.contentType],
  );
  const cookies = response ? parseCookies(response) : [];
  // Body 区是否用代码视图（美化 / 原生），决定能否折叠
  const prettyIsJson = /^\s*[[{]/.test(prettyBody);
  const rawIsJson = /^\s*[[{]/.test(response?.body || '');
  const bodyAsCode = !!response && !loading && !response.error && topTab === 'body' && viewMode !== 'preview';
  const codeIsJson = viewMode === 'pretty' ? prettyIsJson : rawIsJson;

  const topTabs: { key: TopTab; label: string }[] = [
    { key: 'body', label: t('实时响应') },
    { key: 'headers', label: t`响应头${response ? ` (${Object.keys(response.headers).length})` : ''}` },
    { key: 'cookies', label: `Cookie${cookies.length ? ` (${cookies.length})` : ''}` },
    { key: 'request', label: t('实际请求') },
    { key: 'console', label: t('控制台') },
  ];

  return (
    <div className="response-viewer">
      {/* 一级标签栏 */}
      <div className="response-toolbar">
        <div className="response-tabs">
          {topTabs.map((item) => (
            <button
              key={item.key}
              className={topTab === item.key ? 'resp-top-tab active' : 'resp-top-tab'}
              onClick={() => setTopTab(item.key)}
            >
              {item.label}
              {item.key === 'request' && response && <span className="top-dot" />}
            </button>
          ))}
        </div>
        <div className="response-meta">
          {loading ? (
            <span className="meta-chip loading">{t('请求中…')}</span>
          ) : response ? (
            <>
              <span className={`meta-chip ${statusClass}`}>{response.error ? t('错误') : response.status}</span>
              <span className="meta-detail">{response.timeMs} ms</span>
              <span className="meta-detail">{formatSize(response.size)}</span>
            </>
          ) : null}

          <div className="resp-history" ref={historyRef}>
            <button
              className={`resp-hist-trigger${historyOpen ? ' open' : ''}${activeRecord ? ' viewing' : ''}`}
              onClick={toggleHistory}
              data-tip={
                historyEnabled ? t('这个请求保存的最近几次响应，可点开查看') : t('保存到集合后才会记录响应历史')
              }
            >
              <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden>
                <circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" strokeWidth="1.3" />
                <path d="M8 4.6V8l2.4 1.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
              </svg>
              {t('历史')}
              {records.length > 0 && <span className="resp-hist-count">{records.length}</span>}
            </button>
          </div>
        </div>
      </div>

      {/* 二级工具栏 */}
      <div className="response-subtoolbar">
        <div className="subtool-left">
          {(['pretty', 'raw', 'preview'] as const).map((mode) => (
            <button
              key={mode}
              className={viewMode === mode ? 'subtab active' : 'subtab'}
              onClick={() => setViewMode(mode)}
            >
              {mode === 'pretty' ? t('美化') : mode === 'raw' ? t('原生') : t('预览')}
            </button>
          ))}
          <span className="subtool-divider" />
          <Select
            size="small"
            className="resp-select"
            tip={t('响应内容格式')}
            menuWidth={128}
            value={format}
            onChange={setFormat}
            options={[
              { value: 'JSON', label: 'JSON' },
              { value: 'Text', label: 'Text' },
              { value: 'HTML', label: 'HTML' },
              { value: 'XML', label: 'XML' },
            ]}
          />
          <Select
            size="small"
            className="resp-select"
            tip={t('响应内容编码')}
            menuWidth={128}
            value={encoding}
            onChange={setEncoding}
            options={[
              { value: 'UTF-8', label: 'UTF-8' },
              { value: 'GBK', label: 'GBK' },
            ]}
          />
          {bodyAsCode && codeIsJson && (
            <>
              <span className="subtool-divider" />
              <button className="icon-btn" data-tip={t('折叠全部')} onClick={() => codeRef.current?.foldAll()}>
                <CollapseAllIcon />
              </button>
              <button className="icon-btn" data-tip={t('展开全部')} onClick={() => codeRef.current?.unfoldAll()}>
                <ExpandAllIcon />
              </button>
            </>
          )}
          <button className="icon-btn" onClick={copy} data-tip={t('复制响应内容')}>
            {copied ? '✓' : '⧉'}
          </button>
        </div>
        <button className="save-example-btn" onClick={copy} data-tip={t('保存为响应示例')}>
          {t('保存为响应示例')}
        </button>
      </div>

      {activeRecord && (
        <div className="resp-history-banner">
          <span className="resp-hist-dot" />
          <span className="resp-hist-banner-text">
            {t('正在查看历史响应 ·')} {formatRecordTime(activeRecord.createdAt, true)}
            {t('（第')} {records.findIndex((item) => item.id === activeRecord.id) + 1} / {records.length} {t('次）')}
          </span>
          <button className="resp-hist-banner-action" onClick={() => onPickRecord(null)}>
            {t('回到最新')}
          </button>
        </div>
      )}
      {!activeRecord && response?.truncated && (
        <div className="resp-history-banner truncated">
          <span className="resp-hist-banner-text">
            {t('响应体过大，历史记录只保留了前面一段；需要完整内容请重新发送。')}
          </span>
        </div>
      )}

      {/* 内容区 */}
      <div className={`response-body${bodyAsCode ? ' code-mode' : ''}`}>
        {loading ? (
          <div className="empty-state">{t('正在等待响应…')}</div>
        ) : !response ? (
          <div className="empty-state">
            <div className="empty-icon">↗</div>
            <p>{t('填写请求 URL 后点击「发送」，响应会显示在这里')}</p>
          </div>
        ) : response.error ? (
          <div className="error-box">
            <strong>{t('请求失败')}</strong>
            <p>{response.error}</p>
            <p className="hint">{response.url}</p>
          </div>
        ) : topTab === 'headers' ? (
          <table className="kv-table">
            <thead>
              <tr>
                <th>{t('响应头')}</th>
                <th>{t('值')}</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(response.headers).map(([key, value]) => (
                <tr key={key}>
                  <td className="kv-key">{key}</td>
                  <td>{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : topTab === 'cookies' ? (
          cookies.length ? (
            <table className="kv-table">
              <thead>
                <tr>
                  <th>{t('名称')}</th>
                  <th>{t('值')}</th>
                </tr>
              </thead>
              <tbody>
                {cookies.map((c, i) => (
                  <tr key={i}>
                    <td className="kv-key">{c.name}</td>
                    <td>{c.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="empty-state">{t('响应中没有 Cookie')}</div>
          )
        ) : topTab === 'request' ? (
          <div className="request-info">
            <div className="req-line">
              <span className="req-label">{t('请求 URL')}</span>
              <code>{response.url}</code>
            </div>
            <div className="req-line">
              <span className="req-label">{t('响应类型')}</span>
              <code>{response.contentType || '—'}</code>
            </div>
            <div className="req-line">
              <span className="req-label">{t('响应状态')}</span>
              <code>
                {response.status} {response.statusText}
              </code>
            </div>
          </div>
        ) : topTab === 'console' ? (
          <div className="console-view">
            <div className="console-line">
              {t('[INFO] 请求完成，耗时')} {response.timeMs} {t('ms，响应大小')} {formatSize(response.size)}
            </div>
            <div className="console-line">
              {t('[INFO] HTTP 状态码：')}
              {response.status}
            </div>
            <div className="console-line">
              {t('[INFO] Content-Type：')}
              {response.contentType || 'unknown'}
            </div>
          </div>
        ) : viewMode === 'pretty' ? (
          <CodeMirrorView ref={codeRef} value={prettyBody} readOnly language={prettyIsJson ? 'json' : 'text'} />
        ) : viewMode === 'preview' ? (
          <div className="preview-frame">{prettyBody}</div>
        ) : (
          <CodeMirrorView ref={codeRef} value={response.body || ''} readOnly language={rawIsJson ? 'json' : 'text'} />
        )}
      </div>
      {historyOpen &&
        menuPos &&
        createPortal(
          <div className="resp-hist-menu" ref={menuRef} style={{ top: menuPos.top, right: menuPos.right }}>
            <div className="resp-hist-menu-head">
              <span>{t('响应历史')}</span>
              <span className="resp-hist-menu-hint">
                {records.length ? t`最近 ${records.length} 次` : t('暂无记录')}
              </span>
            </div>
            <div className="resp-hist-menu-list">
              {records.length === 0 && (
                <div className="resp-hist-menu-empty">
                  {historyEnabled
                    ? t('发送一次请求后，这里会保留最近几次的结果')
                    : t('保存到集合后，响应结果才会记录下来')}
                </div>
              )}
              {records.map((record, index) => (
                <button
                  key={record.id}
                  className={record.id === highlightId ? 'resp-hist-item active' : 'resp-hist-item'}
                  onClick={() => {
                    onPickRecord(record.id === latestId ? null : record.id);
                    setHistoryOpen(false);
                  }}
                >
                  <span className="resp-hist-item-index">{String(index + 1).padStart(2, '0')}</span>
                  <span className="resp-hist-item-main">
                    <span className="resp-hist-item-time">
                      {formatRecordTime(record.createdAt, true)}
                      {index === 0 && <em className="resp-hist-latest-tag">{t('最新')}</em>}
                    </span>
                    <span className="resp-hist-item-sub">
                      {record.method} · {relativeTime(record.createdAt)}
                    </span>
                  </span>
                  <span
                    className={`resp-hist-item-status ${
                      record.response.error ? 'bad' : (record.response.status || 0) < 400 ? 'ok' : 'bad'
                    }`}
                  >
                    {record.response.error ? t('错误') : record.response.status}
                  </span>
                  <span className="resp-hist-item-meta">{record.response.timeMs} ms</span>
                </button>
              ))}
            </div>
            {records.length > 0 && (
              <button
                className="resp-hist-clear"
                onClick={() => {
                  onClearHistory();
                  setHistoryOpen(false);
                }}
              >
                {t('清除该请求的响应历史')}
              </button>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
