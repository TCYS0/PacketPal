import type { ReactNode } from 'react';

export type Token = { value: string; cls: string };

// JSON 语法高亮：把一行文本拆成 token，按类型着色
export function highlightJson(text: string): Token[] {
  const tokens: Token[] = [];
  const regex =
    /("(?:\\.|[^"\\])*"(?:\s*:)?)|(\$\{[^{}]*\}|\{\{[^{}]*\}\})|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > last) tokens.push({ value: text.slice(last, match.index), cls: 'tok-punct' });
    const value = match[0];
    if (value.startsWith('"')) {
      if (value.trimEnd().endsWith(':')) {
        const colonIndex = value.lastIndexOf(':');
        tokens.push({ value: value.slice(0, colonIndex), cls: 'tok-key' });
        tokens.push({ value: value.slice(colonIndex), cls: 'tok-punct' });
      } else {
        tokens.push({ value, cls: 'tok-string' });
      }
    } else if (value.startsWith('${') || value.startsWith('{{')) {
      tokens.push({ value, cls: 'tok-var' });
    } else if (value === 'true' || value === 'false') {
      tokens.push({ value, cls: 'tok-bool' });
    } else if (value === 'null') {
      tokens.push({ value, cls: 'tok-null' });
    } else {
      tokens.push({ value, cls: 'tok-number' });
    }
    last = regex.lastIndex;
  }
  if (last < text.length) tokens.push({ value: text.slice(last), cls: 'tok-punct' });
  return tokens;
}

// 参数值里的变量 ${xxx}（兼容旧的 {{xxx}}）高亮为绿色，其余保持原样
export function highlightVariables(text: string): Token[] {
  const tokens: Token[] = [];
  const regex = /(\$\{[^{}]*\}|\{\{[^{}]*\}\})/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > last) tokens.push({ value: text.slice(last, match.index), cls: '' });
    tokens.push({ value: match[0], cls: 'tok-var' });
    last = regex.lastIndex;
  }
  if (last < text.length) tokens.push({ value: text.slice(last), cls: '' });
  return tokens;
}

// URL 语法高亮：协议 / 主机 / 端口 / 路径 / 查询串 / 片段分别着色，变量 ${xxx} 单独突出
const VAR_SPLIT = /\$\{[^{}]*\}|\{\{[^{}]*\}\}/g;

function pushWithVars(tokens: Token[], text: string, baseCls: string) {
  if (!text) return;
  VAR_SPLIT.lastIndex = 0;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = VAR_SPLIT.exec(text)) !== null) {
    if (match.index > last) tokens.push({ value: text.slice(last, match.index), cls: baseCls });
    tokens.push({ value: match[0], cls: 'url-var' });
    last = VAR_SPLIT.lastIndex;
  }
  if (last < text.length) tokens.push({ value: text.slice(last), cls: baseCls });
}

export function highlightUrl(input: string): Token[] {
  const tokens: Token[] = [];
  let rest = input || '';
  if (!rest) return tokens;

  const proto = /^([a-zA-Z][a-zA-Z\d+.-]*)(:\/\/)/.exec(rest);
  if (proto) {
    tokens.push({ value: proto[1], cls: 'url-proto' });
    tokens.push({ value: '://', cls: 'url-punct' });
    rest = rest.slice(proto[0].length);
  }

  // 切成「授权 + 路径」「查询串」「片段」三段
  const qIdx = rest.indexOf('?');
  const hIdx = rest.indexOf('#');
  const headEnd = Math.min(qIdx === -1 ? rest.length : qIdx, hIdx === -1 ? rest.length : hIdx);
  const head = rest.slice(0, headEnd);
  rest = rest.slice(headEnd);

  const slashIdx = head.indexOf('/');
  const authority = slashIdx === -1 ? head : head.slice(0, slashIdx);
  const path = slashIdx === -1 ? '' : head.slice(slashIdx);

  if (authority) {
    const atIdx = authority.lastIndexOf('@');
    const user = atIdx === -1 ? '' : authority.slice(0, atIdx + 1);
    const hostPort = atIdx === -1 ? authority : authority.slice(atIdx + 1);
    const portMatch = /:([^:/]*)$/.exec(hostPort);
    if (user) tokens.push({ value: user, cls: 'url-user' });
    if (portMatch) {
      pushWithVars(tokens, hostPort.slice(0, portMatch.index), 'url-host');
      tokens.push({ value: ':', cls: 'url-punct' });
      pushWithVars(tokens, portMatch[1], 'url-port');
    } else {
      pushWithVars(tokens, hostPort, 'url-host');
    }
  }

  // 路径：斜杠弱化，各段用蓝色
  if (path) {
    path.split(/(?=\/)/).forEach((segment) => {
      if (segment.startsWith('/')) {
        tokens.push({ value: '/', cls: 'url-slash' });
        pushWithVars(tokens, segment.slice(1), 'url-path');
      } else {
        pushWithVars(tokens, segment, 'url-path');
      }
    });
  }

  const qEnd = rest.indexOf('#');
  const query = qEnd === -1 ? rest : rest.slice(0, qEnd);
  const hash = qEnd === -1 ? '' : rest.slice(qEnd);

  if (query) {
    tokens.push({ value: '?', cls: 'url-punct' });
    query
      .slice(1)
      .split('&')
      .forEach((pair, index) => {
        if (index > 0) tokens.push({ value: '&', cls: 'url-punct' });
        const eq = pair.indexOf('=');
        if (eq === -1) {
          pushWithVars(tokens, pair, 'url-query-key');
        } else {
          pushWithVars(tokens, pair.slice(0, eq), 'url-query-key');
          tokens.push({ value: '=', cls: 'url-punct' });
          pushWithVars(tokens, pair.slice(eq + 1), 'url-query-value');
        }
      });
  }

  if (hash) {
    tokens.push({ value: '#', cls: 'url-punct' });
    pushWithVars(tokens, hash.slice(1), 'url-hash');
  }

  return tokens;
}

export function renderTokens(tokens: Token[]): ReactNode {
  return tokens.map((token, i) =>
    token.cls ? (
      <span key={i} className={token.cls}>
        {token.value}
      </span>
    ) : (
      <span key={i}>{token.value}</span>
    ),
  );
}
