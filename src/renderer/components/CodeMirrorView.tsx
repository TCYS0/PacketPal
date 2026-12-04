import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { Compartment, EditorState } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  ViewPlugin,
  crosshairCursor,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
  placeholder as placeholderExt,
  rectangularSelection,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';
import {
  HighlightStyle,
  bracketMatching,
  foldAll,
  foldGutter,
  foldKeymap,
  indentOnInput,
  syntaxHighlighting,
  unfoldAll,
} from '@codemirror/language';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete';
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search';
import { json } from '@codemirror/lang-json';
import { tags } from '@lezer/highlight';
import { BUILTIN_VARS } from '../builtins';
import { t } from '../i18n';
import { VAR_TOKEN } from './VarSuggest';

export type CodeMirrorHandle = {
  foldAll: () => void;
  unfoldAll: () => void;
};

// 折叠 / 展开全部按钮图标，请求体与响应区共用
export function CollapseAllIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
      <path
        d="M4 6.6 8 3l4 3.6M4 9.4 8 13l4-3.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ExpandAllIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
      <path
        d="M4 3.4 8 7l4-3.6M4 12.6 8 9l4 3.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

type Props = {
  value: string;
  onChange?: (value: string) => void;
  readOnly?: boolean;
  /** JSON 时启用语法高亮与折叠；text 为纯文本 */
  language?: 'json' | 'text';
  /** 传入变量表即启用 ${变量} 高亮与输入补全（响应视图不传） */
  variables?: Record<string, string>;
  placeholder?: string;
  className?: string;
};

const VAR_RE = /\$\{[^{}]*\}|\{\{[^{}]*\}\}/g;
const variableMark = Decoration.mark({ class: 'tok-var' });

function buildVarDecorations(view: EditorView): DecorationSet {
  const ranges = [];
  for (const { from, to } of view.visibleRanges) {
    const text = view.state.doc.sliceString(from, to);
    VAR_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = VAR_RE.exec(text)) !== null) {
      ranges.push(variableMark.range(from + match.index, from + match.index + match[0].length));
    }
  }
  return Decoration.set(ranges, true);
}

const variableHighlight = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildVarDecorations(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged) this.decorations = buildVarDecorations(update.view);
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

// 变量候选：环境变量在前，内置变量在后，与参数表格里的补全保持一致
function buildVarItems(variables: Record<string, string>) {
  const envItems = Object.entries(variables).map(([name, value]) => ({
    name,
    value: value ?? '',
    builtin: false,
  }));
  const builtinItems = BUILTIN_VARS.map((item) => ({
    name: item.name + (item.args ? `(${item.args})` : ''),
    value: t(item.desc),
    builtin: true,
  }));
  return [...envItems, ...builtinItems];
}

function makeVarCompletion(variablesRef: { current: Record<string, string> }) {
  return (context: CompletionContext): CompletionResult | null => {
    const match = context.matchBefore(/\$\{[A-Za-z0-9_.$()-]*$/);
    if (!match) return null;
    const query = match.text.slice(2).toLowerCase();
    const items = buildVarItems(variablesRef.current)
      .filter((item) => !query || item.name.toLowerCase().includes(query) || item.value.toLowerCase().includes(query))
      .sort((a, b) => {
        const ap = a.name.toLowerCase().startsWith(query) ? 0 : 1;
        const bp = b.name.toLowerCase().startsWith(query) ? 0 : 1;
        return ap - bp || a.name.localeCompare(b.name);
      })
      .slice(0, 50)
      .map((item) => ({
        label: VAR_TOKEN(item.name),
        detail: item.value,
        type: item.builtin ? 'keyword' : 'variable',
        apply: (view: EditorView, _completion: unknown, from: number, to: number) => {
          const token = VAR_TOKEN(item.name);
          view.dispatch({
            changes: { from, to, insert: token },
            selection: { anchor: from + token.length },
          });
          view.focus();
        },
      }));
    if (!items.length) return null;
    return { from: match.from, options: items, filter: false };
  };
}

// 复用现有配色变量，明暗主题自动跟随
const packetPalHighlight = HighlightStyle.define([
  { tag: tags.propertyName, color: 'var(--tok-key)' },
  { tag: tags.string, color: 'var(--tok-string-c)' },
  { tag: tags.number, color: 'var(--tok-number-c)' },
  { tag: [tags.bool, tags.null], color: 'var(--tok-bool)' },
  {
    tag: [tags.separator, tags.brace, tags.squareBracket, tags.bracket, tags.punctuation],
    color: 'var(--tok-punct)',
  },
]);

const packetPalTheme = EditorView.theme({
  '&': {
    height: '100%',
    fontSize: '12.5px',
    backgroundColor: 'var(--surface)',
    color: 'var(--text-secondary)',
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': {
    fontFamily: "'SFMono-Regular', Consolas, 'Liberation Mono', monospace",
    lineHeight: '19px',
  },
  '.cm-content': { padding: '8px 0', caretColor: 'var(--text)' },
  '.cm-line': { padding: '0 12px' },
  '.cm-gutters': {
    backgroundColor: 'var(--surface-sunken)',
    color: 'var(--text-placeholder)',
    border: 'none',
    borderRight: '1px solid var(--border)',
  },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 10px 0 12px', minWidth: '38px' },
  // 活动行（光标所在行）浅橙底，与选区区分但同样看得见
  '.cm-activeLine': { backgroundColor: 'rgba(232, 93, 42, 0.07)' },
  '.cm-activeLineGutter': { backgroundColor: 'rgba(232, 93, 42, 0.07)', color: 'var(--text-muted)' },
  '.cm-cursor': { borderLeftColor: 'var(--text)' },
  '.cm-selectionBackground, .cm-content ::selection': {
    backgroundColor: 'rgba(232, 93, 42, 0.38) !important',
  },
  '&.cm-focused .cm-selectionBackground': {
    backgroundColor: 'rgba(232, 93, 42, 0.5) !important',
  },
  '.cm-foldGutter .cm-gutterElement': {
    color: 'var(--text-faint)',
    cursor: 'pointer',
    padding: '0 2px 0 4px',
    fontSize: '11px',
    lineHeight: '19px',
  },
  '.cm-foldGutter .cm-gutterElement:hover': { color: 'var(--accent)' },
  '.cm-foldPlaceholder': {
    backgroundColor: 'var(--surface-muted)',
    border: '1px solid var(--border)',
    borderRadius: '3px',
    color: 'var(--text-muted)',
    padding: '0 4px',
    margin: '0 2px',
  },
  '.cm-tooltip': {
    border: '1px solid var(--border)',
    borderRadius: '6px',
    backgroundColor: 'var(--surface)',
    boxShadow: 'var(--shadow-menu)',
  },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': {
    backgroundColor: 'var(--accent-soft)',
    color: 'var(--text)',
  },
});

function readOnlyExtensions(readOnly: boolean) {
  return readOnly ? [EditorState.readOnly.of(true), EditorView.editable.of(false)] : [];
}

// 只在可编辑时启用的扩展（活动行高亮、变量补全），随 readOnly 切换重新配置
function editableExtensions(variablesRef: { current: Record<string, string> }, variablesEnabled: boolean) {
  return [
    highlightActiveLine(),
    highlightActiveLineGutter(),
    ...(variablesEnabled ? [autocompletion({ override: [makeVarCompletion(variablesRef)] })] : []),
  ];
}

export const CodeMirrorView = forwardRef<CodeMirrorHandle, Props>(function CodeMirrorView(
  { value, onChange, readOnly = false, language = 'text', variables, placeholder = '', className },
  ref,
) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);

  // 把最新 props 镜像到 ref，供只创建一次的 EditorView 读取
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  const variablesRef = useRef<Record<string, string>>(variables || {});
  const placeholderRef = useRef(placeholder);
  const readOnlyRef = useRef(readOnly);
  const languageRef = useRef(language);
  const variablesEnabledRef = useRef(variables !== undefined);
  // 外部改 value 触发的 dispatch 不应再回调 onChange
  const externalUpdateRef = useRef(false);

  valueRef.current = value;
  onChangeRef.current = onChange;
  variablesRef.current = variables || {};
  placeholderRef.current = placeholder;
  readOnlyRef.current = readOnly;
  languageRef.current = language;

  const readOnlyCompartment = useRef(new Compartment());
  const languageCompartment = useRef(new Compartment());
  const editableCompartment = useRef(new Compartment());
  const placeholderCompartment = useRef(new Compartment());

  useEffect(() => {
    if (!hostRef.current) return;
    const editable = !readOnlyRef.current;
    const state = EditorState.create({
      doc: valueRef.current,
      extensions: [
        // 折叠箭头放在行号左侧，和常见编辑器一致
        foldGutter({ openText: '▾', closedText: '▸' }),
        lineNumbers(),
        highlightSpecialChars(),
        history(),
        drawSelection(),
        dropCursor(),
        EditorState.allowMultipleSelections.of(true),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        rectangularSelection(),
        crosshairCursor(),
        highlightSelectionMatches(),
        placeholderCompartment.current.of(placeholderExt(placeholderRef.current)),
        keymap.of([
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...searchKeymap,
          ...historyKeymap,
          ...foldKeymap,
          ...completionKeymap,
        ]),
        syntaxHighlighting(packetPalHighlight),
        variableHighlight,
        languageCompartment.current.of(languageRef.current === 'json' ? json() : []),
        readOnlyCompartment.current.of(readOnlyExtensions(!editable)),
        editableCompartment.current.of(editable ? editableExtensions(variablesRef, variablesEnabledRef.current) : []),
        packetPalTheme,
        EditorView.updateListener.of((update) => {
          if (!update.docChanged) return;
          if (externalUpdateRef.current) {
            externalUpdateRef.current = false;
            return;
          }
          onChangeRef.current?.(update.state.doc.toString());
        }),
      ],
    });
    viewRef.current = new EditorView({ state, parent: hostRef.current });
    return () => {
      viewRef.current?.destroy();
      viewRef.current = null;
    };
  }, []);

  // 外部 value 变化（美化、切换记录、从模板载入等）时同步进编辑器
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current === value) return;
    externalUpdateRef.current = true;
    view.dispatch({ changes: { from: 0, to: current.length, insert: value } });
  }, [value]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: [
        readOnlyCompartment.current.reconfigure(readOnlyExtensions(readOnly)),
        editableCompartment.current.reconfigure(
          readOnly ? [] : editableExtensions(variablesRef, variablesEnabledRef.current),
        ),
      ],
    });
  }, [readOnly]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: languageCompartment.current.reconfigure(language === 'json' ? json() : []),
    });
  }, [language]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: placeholderCompartment.current.reconfigure(placeholderExt(placeholder)),
    });
  }, [placeholder]);

  useImperativeHandle(
    ref,
    () => ({
      foldAll: () => {
        const view = viewRef.current;
        if (view) foldAll(view);
      },
      unfoldAll: () => {
        const view = viewRef.current;
        if (view) unfoldAll(view);
      },
    }),
    [],
  );

  return <div className={`cm-host ${className || ''}`.trim()} ref={hostRef} />;
});
