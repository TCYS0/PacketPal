import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { EditorTab } from '../types';
import { highlightUrl, renderTokens } from '../highlight';
import { useVarSuggest, type VarSuggest } from './VarSuggest';
import { parseQueryFromUrl } from '../urlQuery';
import { t } from '../i18n';

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

// 地址栏：上层透明输入框负责输入，下层做 URL 语法高亮；聚焦时在下方展开完整地址
function UrlField({
  value,
  onChange,
  placeholder,
  suggest,
  onSend,
  variables,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  suggest: VarSuggest;
  onSend: () => void;
  variables: Record<string, string>;
}) {
  const highlightRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fullRef = useRef<HTMLTextAreaElement>(null);
  const fullBodyRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  // 在编辑区里操作期间保持面板不收起（即使地址被删空），关闭后自动复位
  const [pinned, setPinned] = useState(false);
  // 从编辑区按 Esc 会把焦点还给地址栏，需吞掉那一次 focus 以免面板立刻又弹开
  const skipFocusOpen = useRef(false);
  // 内容超出宽度时，两端做渐隐，避免文字被硬切在边框上
  const [edges, setEdges] = useState({ left: false, right: false });
  // 复制反馈：记录刚复制的是哪一种，1.5 秒后恢复
  const [copied, setCopied] = useState<'raw' | 'value' | null>(null);
  const copyTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(copyTimer.current), []);

  const copyAddress = async (withValues: boolean) => {
    let text = value;
    if (withValues) {
      try {
        text = await window.api.resolveUrl(value, variables);
      } catch {
        text = value;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      /* 剪贴板不可用时仍给出反馈，避免看起来没反应 */
    }
    setCopied(withValues ? 'value' : 'raw');
    window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopied(null), 1500);
  };

  const syncEdges = useCallback(() => {
    const input = inputRef.current;
    if (!input) return;
    const max = input.scrollWidth - input.clientWidth;
    const next = {
      left: input.scrollLeft > 1,
      right: max > 1 && input.scrollLeft < max - 1,
    };
    setEdges((prev) => (prev.left === next.left && prev.right === next.right ? prev : next));
  }, []);

  // 值变化 / 容器宽度变化后重新计算
  useLayoutEffect(() => {
    syncEdges();
  }, [value, syncEdges]);

  useEffect(() => {
    const el = fieldRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => syncEdges());
    observer.observe(el);
    return () => observer.disconnect();
  }, [syncEdges]);

  // 面板里的编辑区按内容撑高，滚动交给外层容器，避免 textarea 自带滚动条造成折行错位
  // 先压到 0 再读 scrollHeight：否则 scrollHeight 会被上一轮的 clientHeight 兜住，越改越胖
  const syncFullHeight = useCallback(() => {
    const area = fullRef.current;
    if (!area) return;
    area.style.height = '0px';
    area.style.height = `${area.scrollHeight}px`;
  }, []);

  useLayoutEffect(() => {
    syncFullHeight();
  }, [value, expanded, syncFullHeight]);

  // 面板宽度变化（窗口缩放 / 出现滚动条）后重新折行，否则高度会停在旧值
  useEffect(() => {
    const body = fullBodyRef.current;
    if (!expanded || !body || typeof ResizeObserver === 'undefined') return;
    let lastWidth = body.clientWidth;
    const observer = new ResizeObserver(() => {
      if (body.clientWidth === lastWidth) return;
      lastWidth = body.clientWidth;
      syncFullHeight();
    });
    observer.observe(body);
    return () => observer.disconnect();
  }, [expanded, syncFullHeight]);

  // 点击地址栏以外的任何地方才收起，便于在面板里选中 / 复制文本
  useEffect(() => {
    if (!expanded) return;
    const onMouseDown = (event: MouseEvent) => {
      if (!fieldRef.current?.contains(event.target as Node)) setExpanded(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [expanded]);

  // 收起后复位「编辑中」标记
  useEffect(() => {
    if (!expanded) setPinned(false);
  }, [expanded]);

  return (
    <div className="url-field" ref={fieldRef}>
      <input
        className="url-input"
        ref={inputRef}
        value={value}
        placeholder={placeholder}
        onFocus={() => {
          if (skipFocusOpen.current) {
            skipFocusOpen.current = false;
            return;
          }
          setExpanded(true);
        }}
        // 已聚焦时再点回来也要展开（点面板外关闭后 input 可能仍保持焦点）
        onMouseDown={() => setExpanded(true)}
        onChange={(e) => {
          onChange(e.target.value);
          suggest.update(e.target);
        }}
        onKeyDown={(e) => {
          if (suggest.onKeyDown(e)) return;
          if (e.key === 'Escape') {
            setExpanded(false);
            return;
          }
          if (e.key === 'Enter') {
            setExpanded(false);
            onSend();
          }
        }}
        onBlur={suggest.close}
        onScroll={(e) => {
          if (highlightRef.current) highlightRef.current.scrollLeft = (e.target as HTMLInputElement).scrollLeft;
          syncEdges();
        }}
        spellCheck={false}
      />
      <div className="url-highlight" ref={highlightRef} aria-hidden>
        {renderTokens(highlightUrl(value))}
        {'\u200b'}
      </div>
      {/* 溢出时两端渐隐：右侧尤其需要，否则超长地址会硬切在边框上 */}
      <span className={`url-fade left${edges.left ? ' on' : ''}`} aria-hidden />
      <span className={`url-fade right${edges.right ? ' on' : ''}`} aria-hidden />

      {expanded && !suggest.open && (value.trim() !== '' || pinned) && (
        <div className="url-full">
          <div className="url-full-head">
            <span>{t('完整地址')}</span>
            <span className="url-full-tag">{t('可直接编辑')}</span>
            <span className="url-full-count">
              {value.length} {t('字符 · 发送时替换 $&#123;变量&#125;')}
            </span>
            <button
              className="url-full-copy"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => void copyAddress(false)}
            >
              {copied === 'raw' ? t('已复制') : t('复制')}
            </button>
            <button
              className="url-full-copy"
              data-tip={t('把 ${变量} 与 ${$内置变量} 换成实际值后再复制')}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => void copyAddress(true)}
            >
              {copied === 'value' ? t('已复制') : t('带值复制')}
            </button>
          </div>
          {/* 编辑区：上层透明 textarea 负责输入，下层同一套高亮跟着走 */}
          <div className="url-full-body" ref={fullBodyRef}>
            <div className="url-full-highlight" aria-hidden>
              {renderTokens(highlightUrl(value))}
              {'\u200b'}
            </div>
            <textarea
              className="url-full-input"
              ref={fullRef}
              value={value}
              spellCheck={false}
              onFocus={() => setPinned(true)}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setExpanded(false);
                  skipFocusOpen.current = true;
                  inputRef.current?.focus();
                  return;
                }
                // 地址里不会有换行，Enter 与地址栏一致：收起面板并发送
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  setExpanded(false);
                  onSend();
                }
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

type Props = {
  tab: EditorTab;
  onChange: (patch: Partial<EditorTab>) => void;
  onSend: () => void;
  onSave: () => void;
  onToggleAutoSave: () => void;
  autoSave: boolean;
  loading: boolean;
  variables?: Record<string, string>;
};

export function RequestBar({
  tab,
  onChange,
  onSend,
  onSave,
  onToggleAutoSave,
  autoSave,
  loading,
  variables = {},
}: Props) {
  const suggest = useVarSuggest(variables);
  const [methodMenuOpen, setMethodMenuOpen] = useState(false);
  const methodPickerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!methodMenuOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement)?.closest?.('.method-picker')) setMethodMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMethodMenuOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [methodMenuOpen]);

  return (
    <div className="request-bar">
      <div className="url-bar">
        <div className={`method-picker${methodMenuOpen ? ' open' : ''}`} ref={methodPickerRef}>
          <button
            className={`method-trigger method-${tab.method.toLowerCase()}`}
            onClick={() => setMethodMenuOpen((open) => !open)}
            data-tip={t('选择请求方法')}
          >
            {tab.method}
            <span className="method-caret">⌄</span>
          </button>
          {methodMenuOpen && (
            <div className="method-menu">
              {METHODS.map((method) => (
                <button
                  key={method}
                  className={`method-option method-${method.toLowerCase()}${tab.method === method ? ' active' : ''}`}
                  onClick={() => {
                    onChange({ method, dirty: true });
                    setMethodMenuOpen(false);
                  }}
                >
                  <span className="method-option-check">{tab.method === method ? '✓' : ''}</span>
                  {method}
                </button>
              ))}
            </div>
          )}
        </div>
        <UrlField
          value={tab.url}
          placeholder={t('输入请求 URL，例如 https://httpbin.org/get 或 ${baseUrl}/users')}
          onChange={(nextUrl) => onChange({ url: nextUrl, query: parseQueryFromUrl(nextUrl), dirty: true })}
          onSend={onSend}
          suggest={suggest}
          variables={variables}
        />
        <button className="primary-btn send-btn" onClick={onSend} disabled={loading || !tab.url.trim()}>
          {loading ? t('发送中…') : t('发送')}
        </button>
        <button
          className="ghost-btn save-btn"
          onClick={onSave}
          disabled={!tab.url.trim()}
          data-tip={t('保存请求 (⌘S / Ctrl+S)')}
        >
          {t('保存')}
        </button>
        <button
          type="button"
          role="switch"
          aria-checked={autoSave}
          aria-label={t('自动保存')}
          className={`auto-save-btn${autoSave ? ' on' : ''}`}
          onClick={onToggleAutoSave}
          data-tip={autoSave ? t('自动保存已开启') : t('自动保存已关闭')}
        >
          <span className="auto-save-dot" />
        </button>
      </div>
    </div>
  );
}
