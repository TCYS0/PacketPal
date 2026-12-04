import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { BUILTIN_VARS } from '../builtins';
import { t, useLocale } from '../i18n';

/** 变量占位符：${VAR} / ${$内置变量(参数)} */
export const VAR_TOKEN = (name: string) => '${' + name + '}';
// 只有光标前以 ${ 开头才算触发补全（允许内置变量的 $ 前缀与括号参数）
const TRIGGER_RE = /\$\{([A-Za-z0-9_.$()-]*)$/;

type SuggestItem = { name: string; value: string; kind: 'env' | 'builtin' };

type MenuState = {
  el: HTMLInputElement | HTMLTextAreaElement;
  start: number;
  caret: number;
  query: string;
  left: number;
  top: number;
  index: number;
};

const canvasRef: { ctx?: CanvasRenderingContext2D } = {};

function measureText(text: string, font: string): number {
  if (!canvasRef.ctx) canvasRef.ctx = document.createElement('canvas').getContext('2d') || undefined;
  const ctx = canvasRef.ctx;
  if (!ctx) return text.length * 7;
  ctx.font = font;
  return ctx.measureText(text).width;
}

// 计算光标在页面中的坐标，用于把候选框贴在光标下方
function caretPosition(el: HTMLInputElement | HTMLTextAreaElement, caret: number): { left: number; top: number } {
  const rect = el.getBoundingClientRect();
  const style = window.getComputedStyle(el);
  const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5;
  const padLeft = parseFloat(style.paddingLeft) || 0;
  const padTop = parseFloat(style.paddingTop) || 0;
  const before = el.value.slice(0, caret);
  if (el.tagName === 'TEXTAREA') {
    const lines = before.split('\n');
    const lastLine = lines[lines.length - 1];
    return {
      left: rect.left + padLeft + measureText(lastLine, font) - el.scrollLeft,
      top: rect.top + padTop + (lines.length - 1) * lineHeight - el.scrollTop + lineHeight + 4,
    };
  }
  return {
    left: rect.left + padLeft + measureText(before, font) - el.scrollLeft,
    top: rect.bottom + 4,
  };
}

// 直接改原生 value 并派发 input 事件，让 React 的受控组件收到变更
function setNativeValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

export type VarSuggest = ReturnType<typeof useVarSuggest>;

/** 输入 ${ 时弹出变量候选，↑↓ 选择、Enter/Tab 插入、Esc 关闭 */
export function useVarSuggest(variables: Record<string, string>) {
  // 语言切换后要让变量说明重新翻译
  const locale = useLocale();
  const [state, setState] = useState<MenuState | null>(null);
  const stateRef = useRef<MenuState | null>(null);
  stateRef.current = state;

  const items: SuggestItem[] = useMemo(() => {
    const envItems: SuggestItem[] = Object.entries(variables || {}).map(([name, value]) => ({
      name,
      value: value ?? '',
      kind: 'env',
    }));
    // 内置变量排在环境变量之后，值一栏显示用途说明
    const builtinItems: SuggestItem[] = BUILTIN_VARS.map((item) => ({
      name: item.name + (item.args ? `(${item.args})` : ''),
      value: t(item.desc),
      kind: 'builtin',
    }));
    return [...envItems, ...builtinItems];
    // locale 作为依赖是有意的：语言切换后重新翻译内置变量说明
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variables, locale]);

  const matches = useMemo(() => {
    const query = (state?.query || '').toLowerCase();
    if (!query) return items;
    const hit = items.filter(
      (item) => item.name.toLowerCase().includes(query) || item.value.toLowerCase().includes(query),
    );
    // 前缀命中的排在前面
    return hit.sort((a, b) => {
      const ap = a.name.toLowerCase().startsWith(query) ? 0 : 1;
      const bp = b.name.toLowerCase().startsWith(query) ? 0 : 1;
      return ap - bp || a.name.localeCompare(b.name);
    });
  }, [items, state?.query]);

  const close = useCallback(() => setState(null), []);

  // 输入变化时更新候选状态（读取真实 DOM 值与光标位置）
  const update = useCallback((el: HTMLInputElement | HTMLTextAreaElement | null) => {
    if (!el) return;
    const caret = el.selectionStart ?? el.value.length;
    const before = el.value.slice(0, caret);
    const match = TRIGGER_RE.exec(before);
    if (!match) {
      setState(null);
      return;
    }
    const pos = caretPosition(el, caret);
    setState({ el, start: caret - match[0].length, caret, query: match[1], left: pos.left, top: pos.top, index: 0 });
  }, []);

  const accept = useCallback((name: string) => {
    const current = stateRef.current;
    if (!current) return;
    const { el, start, caret } = current;
    const token = VAR_TOKEN(name);
    const next = el.value.slice(0, start) + token + el.value.slice(caret);
    const nextCaret = start + token.length;
    setState(null);
    setNativeValue(el, next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextCaret, nextCaret);
    });
  }, []);

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>): boolean => {
      const current = stateRef.current;
      if (!current || !matches.length) return false;
      // 菜单只渲染前 50 条，导航范围必须一致，否则键盘会选中看不见的选项
      const visible = Math.min(matches.length, 50);
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setState({ ...current, index: (current.index + 1) % visible });
        return true;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        setState({ ...current, index: (current.index - 1 + visible) % visible });
        return true;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        accept(matches[Math.min(current.index, visible - 1)].name);
        return true;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        setState(null);
        return true;
      }
      return false;
    },
    [accept, matches],
  );

  // 滚动或窗口尺寸变化时收起，避免候选框飘在错误位置
  useEffect(() => {
    if (!state) return;
    const onScroll = (event: Event) => {
      const target = event.target as Node | null;
      if (target && state.el.contains(target as Node)) return;
      setState(null);
    };
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', close);
    };
  }, [state, close]);

  const menu =
    state && matches.length
      ? createPortal(
          <div
            className="var-menu"
            style={{ left: Math.min(state.left, window.innerWidth - 288), top: state.top }}
            onMouseDown={(event) => event.preventDefault()}
          >
            <div className="var-menu-head">
              {t('变量 · 共')} {matches.length} {t('个')}
            </div>
            {matches.slice(0, 50).map((item, i) => (
              <button
                key={`${item.kind}-${item.name}`}
                className={`var-option${i === state.index ? ' active' : ''}${item.kind === 'builtin' ? ' builtin' : ''}`}
                onMouseEnter={() => setState((current) => (current ? { ...current, index: i } : current))}
                onClick={() => accept(item.name)}
              >
                <span className="var-option-name">{VAR_TOKEN(item.name)}</span>
                <span className="var-option-value">{item.value || t('（空值）')}</span>
              </button>
            ))}
          </div>,
          document.body,
        )
      : null;

  const wrapChange =
    (after: (value: string) => void) => (event: { target: HTMLInputElement | HTMLTextAreaElement }) => {
      after(event.target.value);
      update(event.target);
    };

  return { update, onKeyDown, close, menu, wrapChange, open: !!state };
}
