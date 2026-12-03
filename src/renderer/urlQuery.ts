import type { EditorTab, KeyValue } from './types';

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '));
  } catch {
    return value;
  }
}

// 从 URL 中解析出 query 参数，自动填入 Params
export function parseQueryFromUrl(url: string): KeyValue[] {
  const hashIndex = url.indexOf('#');
  const withoutHash = hashIndex >= 0 ? url.slice(0, hashIndex) : url;
  const qIndex = withoutHash.indexOf('?');
  const query = qIndex >= 0 ? withoutHash.slice(qIndex + 1) : '';
  if (!query) return [];
  return query
    .split('&')
    .filter(Boolean)
    .map((pair) => {
      const idx = pair.indexOf('=');
      return {
        key: safeDecode(idx >= 0 ? pair.slice(0, idx) : pair),
        value: safeDecode(idx >= 0 ? pair.slice(idx + 1) : ''),
        enabled: true,
      };
    })
    .filter((item) => item.key);
}

// 保留 ${变量} 占位符不做编码，确保发送时能正常插值
function encodeValue(value: string): string {
  return encodeURIComponent(value).replace(/%24/gi, '$').replace(/%7B/gi, '{').replace(/%7D/gi, '}');
}

// 把 Params 表格同步回 URL
export function buildUrlWithQuery(url: string, query: KeyValue[]): string {
  const hashIndex = url.indexOf('#');
  const hash = hashIndex >= 0 ? url.slice(hashIndex) : '';
  const withoutHash = hashIndex >= 0 ? url.slice(0, hashIndex) : url;
  const qIndex = withoutHash.indexOf('?');
  const base = qIndex >= 0 ? withoutHash.slice(0, qIndex) : withoutHash;
  const parts = query
    .filter((item) => item.enabled && item.key)
    .map((item) => `${encodeValue(item.key)}=${encodeValue(item.value)}`);
  return base + (parts.length ? `?${parts.join('&')}` : '') + hash;
}

const hasQueryRows = (entries: KeyValue[] | undefined) => (entries || []).some((item) => item.key && item.key.trim());

/**
 * 打开标签页时让 URL 与 Query 表格保持一致：
 * - URL 带 ?a=1 但表格是空的（早期保存的请求、MCP 写入的请求）→ 从 URL 解析出参数
 * - 表格里有参数但 URL 没带 → 把参数补回 URL
 * 已经一致时原样返回，不做任何改动。
 */
export function hydrateTabQuery(tab: EditorTab): EditorTab {
  const url = tab.url || '';
  const rows = tab.query || [];
  const urlHasQuery = url.includes('?');
  if (urlHasQuery && !hasQueryRows(rows)) {
    const parsed = parseQueryFromUrl(url);
    if (parsed.length) return { ...tab, query: parsed };
    return tab;
  }
  if (!urlHasQuery && hasQueryRows(rows)) {
    return { ...tab, url: buildUrlWithQuery(url, rows) };
  }
  return tab;
}
