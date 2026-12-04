import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { t } from '../i18n';

export type SelectOption = {
  value: string;
  label: string;
  hint?: string;
};

type Props = {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  className?: string;
  placeholder?: string;
  menuWidth?: number;
  size?: 'default' | 'small';
  block?: boolean;
  tip?: string;
  disabled?: boolean;
};

type MenuPos = { left: number; top: number; minWidth: number; maxHeight: number; openUp: boolean };

// 同一个界面里只允许一个下拉展开
const OPEN_EVENT = 'ui-select:open';

// 自绘下拉：不使用原生 <select>，避免 macOS 系统弹层；菜单挂到 body 上，避免被滚动容器裁切
export function Select({
  value,
  options,
  onChange,
  className = '',
  placeholder = t('请选择'),
  menuWidth,
  size = 'default',
  block = false,
  tip,
  disabled = false,
}: Props) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<MenuPos | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const idRef = useRef(`sel-${Math.random().toString(36).slice(2)}`);
  const current = options.find((option) => option.value === value);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 14;
    const spaceAbove = rect.top - 14;
    const openUp = spaceBelow < 150 && spaceAbove > spaceBelow;
    const width = menuWidth ? Math.max(menuWidth, rect.width) : rect.width;
    const left = Math.min(rect.left, window.innerWidth - width - 10);
    setPos({
      left: Math.max(10, left),
      top: openUp ? rect.top - 5 : rect.bottom + 5,
      minWidth: width,
      maxHeight: Math.min(280, Math.max(openUp ? spaceAbove : spaceBelow, 110)),
      openUp,
    });
  }, [open, menuWidth]);

  useEffect(() => {
    if (!open) return;
    window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: idRef.current }));
    const onOtherOpen = (event: Event) => {
      if ((event as CustomEvent).detail !== idRef.current) setOpen(false);
    };
    window.addEventListener(OPEN_EVENT, onOtherOpen);
    const onMouseDown = (event: MouseEvent) => {
      if (!(event.target as HTMLElement)?.closest?.('.ui-select, .ui-select-menu')) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        return;
      }
      // 键盘导航：↑↓ 移动高亮，Enter 采纳；高亮项与当前值保持同步
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (!options.length) return;
        setActiveIndex((index) => {
          const base =
            index < 0
              ? Math.max(
                  0,
                  options.findIndex((o) => o.value === value),
                )
              : index;
          const step = event.key === 'ArrowDown' ? 1 : -1;
          return (base + step + options.length) % options.length;
        });
      } else if (event.key === 'Enter' && activeIndex >= 0 && options[activeIndex]) {
        event.preventDefault();
        onChange(options[activeIndex].value);
        setOpen(false);
      }
    };
    const onReflow = (event: Event) => {
      // 菜单自身滚动时不要关闭
      if (event.type === 'scroll' && (event.target as HTMLElement)?.closest?.('.ui-select-menu')) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onReflow);
    window.addEventListener('scroll', onReflow, true);
    return () => {
      window.removeEventListener(OPEN_EVENT, onOtherOpen);
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onReflow);
      window.removeEventListener('scroll', onReflow, true);
    };
  }, [open, options, value, activeIndex, onChange]);

  const classes = ['ui-select', size === 'small' ? 'small' : '', block ? 'block' : '', open ? 'open' : '', className]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes}>
      <button
        ref={triggerRef}
        type="button"
        className="ui-select-trigger"
        data-tip={tip}
        disabled={disabled}
        onClick={() => {
          setActiveIndex(
            Math.max(
              0,
              options.findIndex((option) => option.value === value),
            ),
          );
          setOpen((state) => !state);
        }}
      >
        <span className="ui-select-value">{current ? current.label : placeholder}</span>
        <span className="ui-select-caret">⌄</span>
      </button>
      {open &&
        pos &&
        createPortal(
          <div
            className={`ui-select-menu portal${pos.openUp ? ' up' : ''}`}
            style={{ left: pos.left, top: pos.top, minWidth: pos.minWidth, maxHeight: pos.maxHeight }}
          >
            {options.length === 0 && <div className="ui-select-empty">{t('暂无可选项')}</div>}
            {options.map((option, index) => (
              <button
                type="button"
                key={option.value}
                className={`ui-select-option${option.value === value ? ' active' : ''}${index === activeIndex ? ' keyboard-active' : ''}`}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
              >
                <span className="ui-select-check">{option.value === value ? '✓' : ''}</span>
                <span className="ui-select-label">{option.label}</span>
                {option.hint && <span className="ui-select-hint">{option.hint}</span>}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
