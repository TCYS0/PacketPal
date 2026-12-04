import { useEffect, useMemo, useRef, useState } from 'react';
import type { BodyKind, EditorTab, KeyValue } from '../types';
import { highlightJson, highlightVariables, renderTokens } from '../highlight';
import { Select } from './Select';
import { useVarSuggest, VAR_TOKEN, type VarSuggest } from './VarSuggest';
import { buildUrlWithQuery } from '../urlQuery';
import { t } from '../i18n';

type Section = 'headers' | 'query' | 'path' | 'body' | 'cookies';
const SECTIONS: { key: Section; label: string }[] = [
  { key: 'headers', label: 'Header' },
  { key: 'query', label: 'Query' },
  { key: 'path', label: 'Path' },
  { key: 'body', label: 'Body' },
  { key: 'cookies', label: 'Cookie' },
];

const emptyEntry = (): KeyValue => ({ key: '', value: '', enabled: true, desc: '' });

// 参数值输入框：上层透明 input 负责输入，下层高亮层把 ${变量} 显示成绿色
function ValueField({
  value,
  onChange,
  placeholder,
  suggest,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  suggest: VarSuggest;
}) {
  const highlightRef = useRef<HTMLDivElement>(null);
  return (
    <div className="value-field">
      <div className="value-highlight" ref={highlightRef} aria-hidden>
        {renderTokens(highlightVariables(value))}
        {'\u200b'}
      </div>
      <input
        className="value-input"
        value={value}
        placeholder={placeholder}
        onChange={(e) => {
          onChange(e.target.value);
          suggest.update(e.target);
        }}
        onKeyDown={(e) => {
          suggest.onKeyDown(e);
        }}
        onBlur={suggest.close}
        onScroll={(e) => {
          if (highlightRef.current) highlightRef.current.scrollLeft = (e.target as HTMLInputElement).scrollLeft;
        }}
        spellCheck={false}
      />
    </div>
  );
}

// 参数表格：参考图里的勾选 / 参数名 / string 类型 / 参数值 / 描述 / 行操作
function ParamTable({
  entries,
  onChange,
  groupLabel,
  showDesc,
  suggest,
}: {
  entries: KeyValue[];
  onChange: (entries: KeyValue[]) => void;
  groupLabel: string;
  showDesc: boolean;
  suggest: VarSuggest;
}) {
  const [collapsed, setCollapsed] = useState(true);
  const rows = useMemo(() => [...entries, emptyEntry()], [entries]);

  const update = (index: number, patch: Partial<KeyValue>) => {
    const next = entries.map((item, i) => (i === index ? { ...item, ...patch } : item));
    if (index === entries.length) next.push({ ...emptyEntry(), ...patch });
    onChange(next);
  };
  const remove = (index: number) => onChange(entries.filter((_, i) => i !== index));
  const copy = (item: KeyValue) => navigator.clipboard?.writeText(`${item.key}=${item.value}`);

  return (
    <div className="param-panel">
      <button className="param-group-toggle" onClick={() => setCollapsed((v) => !v)}>
        <span className={`group-chevron ${collapsed ? '' : 'open'}`}>›</span>
        {t('公共参数 (')}
        {groupLabel})
      </button>
      {!collapsed && <div className="public-params-empty">{t('当前没有公共参数，可在下方添加请求级参数。')}</div>}
      <div className={`param-table ${showDesc ? '' : 'no-desc'}`}>
        <div className="param-head">
          <span className="col-check" />
          <span>{t('参数名')}</span>
          <span>{t('参数值')}</span>
          <span className={`col-desc ${showDesc ? '' : 'hidden-col'}`}>{t('描述')}</span>
          <span className="col-actions" />
        </div>
        {rows.map((item, index) => (
          <div className={`param-row ${index === entries.length ? 'new-row' : ''}`} key={index}>
            <span className="col-check">
              <input
                type="checkbox"
                checked={item.enabled}
                onChange={(e) => update(index, { enabled: e.target.checked })}
                aria-label={t('启用该参数')}
              />
            </span>
            <span className="col-key">
              <input
                value={item.key}
                placeholder={t('参数名')}
                onChange={(e) => {
                  update(index, { key: e.target.value });
                  suggest.update(e.target);
                }}
                onKeyDown={(e) => {
                  suggest.onKeyDown(e);
                }}
                onBlur={suggest.close}
                spellCheck={false}
              />
            </span>
            <span className="col-value">
              <span className="type-tag">string</span>
              <ValueField
                value={item.value}
                onChange={(v) => update(index, { value: v })}
                placeholder={t('参数值')}
                suggest={suggest}
              />
            </span>
            <span className={`col-desc ${showDesc ? '' : 'hidden-col'}`}>
              <input
                value={item.desc || ''}
                placeholder={t('描述')}
                onChange={(e) => update(index, { desc: e.target.value })}
              />
            </span>
            <span className="col-actions">
              {index < entries.length && (
                <>
                  <button className="row-icon" data-tip={t('复制参数')} onClick={() => copy(item)}>
                    ⧉
                  </button>
                  <button className="row-icon" data-tip={t('删除参数')} onClick={() => remove(index)}>
                    ×
                  </button>
                </>
              )}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// Body 代码编辑区：行号 + 语法高亮，底层高亮层与上层透明 textarea 同步滚动
function CodeEditor({
  value,
  onChange,
  enabled,
  suggest,
}: {
  value: string;
  onChange: (v: string) => void;
  enabled: boolean;
  suggest: VarSuggest;
}) {
  const gutterRef = useRef<HTMLDivElement>(null);
  const highlightRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const lines = value.split('\n');
  const tokensByLine = useMemo(() => value.split('\n').map((line) => highlightJson(line)), [value]);

  // 把高亮层同步到 textarea 的滚动位置（横纵都要跟，否则长行横向滚动后错位）
  const syncScroll = () => {
    const el = inputRef.current;
    if (!el) return;
    if (gutterRef.current) gutterRef.current.style.transform = `translateY(${-el.scrollTop}px)`;
    if (highlightRef.current) {
      highlightRef.current.style.transform = `translate(${-el.scrollLeft}px, ${-el.scrollTop}px)`;
    }
  };

  // 切换上下/左右布局、改窗口尺寸会让编辑区宽度变化并重置滚动位置，但不会触发 scroll 事件
  useEffect(() => {
    const el = inputRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => syncScroll());
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="code-editor">
      <div className="code-gutter">
        <div className="code-gutter-inner" ref={gutterRef}>
          {lines.map((_, i) => (
            <div key={i}>{i + 1}</div>
          ))}
        </div>
      </div>
      <div className="code-area">
        <div className="code-highlight" aria-hidden>
          <div className="code-highlight-inner" ref={highlightRef}>
            {tokensByLine.map((tokens, i) => (
              <div key={i}>
                {renderTokens(tokens)}
                {'\u200b'}
              </div>
            ))}
          </div>
        </div>
        <textarea
          ref={inputRef}
          className="code-input"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            suggest.update(e.target);
          }}
          onKeyDown={(e) => {
            suggest.onKeyDown(e);
          }}
          onBlur={suggest.close}
          onScroll={syncScroll}
          wrap="off"
          spellCheck={false}
          disabled={!enabled}
          placeholder={enabled ? '' : t('该请求不发送请求体。')}
        />
      </div>
    </div>
  );
}

function deriveKind(mode: string, kind?: BodyKind): BodyKind {
  if (kind) return kind;
  if (mode === 'none') return 'none';
  if (mode === 'form') return 'urlencoded';
  if (mode === 'file') return 'binary';
  return 'raw';
}

type Props = {
  tab: EditorTab;
  onChange: (patch: Partial<EditorTab>) => void;
  variables?: Record<string, string>;
};

export function RequestEditor({ tab, onChange, variables = {} }: Props) {
  const [section, setSection] = useState<Section>('query');
  const [showDesc, setShowDesc] = useState(true);
  const [paramHelperOpen, setParamHelperOpen] = useState(false);
  const suggest = useVarSuggest(variables);
  const active: Section = section;
  const kind = deriveKind(tab.body.mode, tab.body.kind);
  const rawFormat = tab.body.rawFormat || 'JSON';

  const setBody = (patch: Partial<EditorTab['body']>) => onChange({ body: { ...tab.body, ...patch } });

  const setKind = (next: BodyKind) => {
    const modeMap: Record<BodyKind, EditorTab['body']['mode']> = {
      'none': 'none',
      'form-data': 'form',
      'urlencoded': 'form',
      'binary': 'file',
      'msgpack': 'text',
      'raw': rawFormat === 'JSON' ? 'json' : 'text',
    };
    setBody({ kind: next, mode: modeMap[next] });
  };

  const setRawFormat = (next: 'JSON' | 'Text' | 'HTML' | 'XML') => {
    setBody({ rawFormat: next, mode: next === 'JSON' ? 'json' : 'text', kind: 'raw' });
  };

  const formatJson = () => {
    try {
      setBody({ content: JSON.stringify(JSON.parse(tab.body.content || '{}'), null, 2) });
    } catch {
      // 非法 JSON 保持原样
    }
  };

  const generateFromParams = () => {
    const obj = Object.fromEntries(tab.query.filter((q) => q.enabled && q.key).map((q) => [q.key, q.value]));
    setBody({ content: JSON.stringify(obj, null, 2), mode: 'json', kind: 'raw', rawFormat: 'JSON' });
  };

  const insertVariable = (name: string) => {
    const token = VAR_TOKEN(name);
    const base = tab.body.content || '';
    setBody({ content: base ? `${base}${token}` : token, mode: rawFormat === 'JSON' ? 'json' : 'text', kind: 'raw' });
  };

  const count = (entries: KeyValue[] | undefined) => (entries || []).filter((e) => e.enabled && e.key).length;
  const bodyCount = tab.body.mode !== 'none' ? 1 : 0;

  const sectionLabel = (s: { key: Section; label: string }) => {
    if (s.key === 'body') return `${s.label}${bodyCount ? ` (${bodyCount})` : ''}`;
    const list =
      s.key === 'headers' ? tab.headers : s.key === 'query' ? tab.query : s.key === 'path' ? tab.path : tab.cookies;
    const n = count(list);
    return `${s.label}${n ? ` (${n})` : ''}`;
  };

  const bodyEditable = kind !== 'none';

  return (
    <div className="request-editor">
      <div className="req-tabs">
        {SECTIONS.map((s) => (
          <button
            key={s.key}
            className={active === s.key ? 'req-tab active' : 'req-tab'}
            onClick={() => setSection(s.key)}
          >
            {sectionLabel(s)}
          </button>
        ))}
      </div>

      <div className="editor-content">
        {active === 'headers' && (
          <ParamTable
            entries={tab.headers}
            onChange={(headers) => onChange({ headers, dirty: true })}
            groupLabel="Header"
            showDesc={showDesc}
            suggest={suggest}
          />
        )}
        {active === 'query' && (
          <ParamTable
            entries={tab.query}
            onChange={(query) => onChange({ query, url: buildUrlWithQuery(tab.url, query), dirty: true })}
            groupLabel="Query"
            showDesc={showDesc}
            suggest={suggest}
          />
        )}
        {active === 'path' && (
          <ParamTable
            entries={tab.path || []}
            onChange={(path) => onChange({ path, dirty: true })}
            groupLabel="Path"
            showDesc={showDesc}
            suggest={suggest}
          />
        )}
        {active === 'cookies' && (
          <ParamTable
            entries={tab.cookies || []}
            onChange={(cookies) => onChange({ cookies, dirty: true })}
            groupLabel="Cookie"
            showDesc={showDesc}
            suggest={suggest}
          />
        )}
        {active === 'body' && (
          <div className="body-editor">
            <div className="body-types">
              {(['none', 'form-data', 'urlencoded', 'binary', 'msgpack', 'raw'] as const).map((k) => (
                <label key={k} className="body-type">
                  <input type="radio" name={`body-kind-${tab.id}`} checked={kind === k} onChange={() => setKind(k)} />
                  <span>{k}</span>
                </label>
              ))}
              {kind === 'raw' && (
                <Select
                  size="small"
                  className="body-format-select"
                  tip={t('请求体格式')}
                  menuWidth={118}
                  value={rawFormat}
                  onChange={(value) => setRawFormat(value as 'JSON' | 'Text' | 'HTML' | 'XML')}
                  options={[
                    { value: 'JSON', label: 'JSON' },
                    { value: 'Text', label: 'Text' },
                    { value: 'HTML', label: 'HTML' },
                    { value: 'XML', label: 'XML' },
                  ]}
                />
              )}
            </div>
            <div className="body-actions">
              <button
                className="table-text-btn"
                onClick={generateFromParams}
                disabled={!tab.query.filter((q) => q.key).length}
              >
                <span className="generate-icon">⊕</span> {t('从设计请求参数生成')}
              </button>
              <span className="grow" />
              <button
                className={`table-text-btn ${showDesc ? 'active' : ''}`}
                onClick={() => setShowDesc((v) => !v)}
                data-tip={t('切换参数描述列')}
              >
                {t('字段描述')}
              </button>
              <button className="table-text-btn" onClick={formatJson} disabled={kind !== 'raw'}>
                {t('美化')}
              </button>
              <button
                className={`table-text-btn ${paramHelperOpen ? 'active' : ''}`}
                onClick={() => setParamHelperOpen((v) => !v)}
              >
                {t('可视化编辑')}
              </button>
            </div>
            <div className={`body-main ${paramHelperOpen ? 'with-helper' : ''}`}>
              {kind === 'form-data' || kind === 'urlencoded' ? (
                <ParamTable
                  entries={tab.body.form}
                  onChange={(form) => setBody({ form })}
                  groupLabel="Body"
                  showDesc={showDesc}
                  suggest={suggest}
                />
              ) : (
                <CodeEditor
                  value={tab.body.content}
                  onChange={(content) => setBody({ content })}
                  enabled={bodyEditable}
                  suggest={suggest}
                />
              )}
              {paramHelperOpen && (
                <aside className="param-helper">
                  <div className="helper-title">{t('参数助手')}</div>
                  <div className="helper-hint">{t('点击变量插入到请求体')}</div>
                  {Object.keys(variables).length ? (
                    Object.entries(variables).map(([name, value]) => (
                      <button key={name} className="helper-var" onClick={() => insertVariable(name)} data-tip={value}>
                        <span className="helper-var-name">{VAR_TOKEN(name)}</span>
                        <span className="helper-var-value">{value}</span>
                      </button>
                    ))
                  ) : (
                    <div className="helper-hint">{t('当前环境没有变量')}</div>
                  )}
                </aside>
              )}
            </div>
            {kind === 'raw' && tab.body.content && !tab.body.content.trim().startsWith('{') && (
              <div className="body-note">{t('提示：当前内容不是 JSON 对象，若需高亮请使用 JSON 格式。')}</div>
            )}
          </div>
        )}
      </div>
      {suggest.menu}
    </div>
  );
}
