import { useEffect, useState } from 'react';

// 复用一个 canvas 上下文量文本宽度，避免每次 hover 都分配/回收 canvas
const measureContext = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
if (measureContext) measureContext.font = '12px -apple-system, BlinkMacSystemFont, sans-serif';

type Tip = {
  text: string;
  x: number;
  y: number;
  placement: 'top' | 'bottom' | 'left';
  alignLeft: boolean;
  soft: boolean;
};

/**
 * 全局自绘 tooltip：任何元素加 data-tip="..." 即可，替代原生 title 提示框。
 * 命中后延迟 380ms 显示，鼠标移出/点击/滚动即隐藏。
 */
export function TooltipLayer() {
  const [tip, setTip] = useState<Tip | null>(null);

  useEffect(() => {
    let timer = 0;
    let active: HTMLElement | null = null;

    const hide = () => {
      window.clearTimeout(timer);
      active = null;
      setTip(null);
    };

    const show = () => {
      if (!active) return;
      const text = active.getAttribute('data-tip') || '';
      if (!text) return;
      const rect = active.getBoundingClientRect();
      const side = active.getAttribute('data-tip-side');
      const above = rect.top > 52;
      // 按实际文本宽度计算边界，避免用 360px 上限估算导致提示偏离按钮中心
      const tipWidth = Math.min(360, (measureContext?.measureText(text).width || text.length * 12) + 20);
      // 靠左侧（侧栏内容）时左对齐展开，避免提示框盖住列表
      const alignLeft = rect.left < 300;
      const x = alignLeft
        ? Math.min(Math.max(8, rect.left), window.innerWidth - tipWidth - 8)
        : Math.min(Math.max(rect.left + rect.width / 2, tipWidth / 2 + 8), window.innerWidth - tipWidth / 2 - 8);
      setTip({
        text,
        x: side === 'left' ? rect.left - 10 : x,
        y: side === 'left' ? rect.top + rect.height / 2 : above ? rect.top - 7 : rect.bottom + 7,
        placement: side === 'left' ? 'left' : above ? 'top' : 'bottom',
        alignLeft: side !== 'left' && alignLeft,
        soft: active.getAttribute('data-tip-soft') === 'true',
      });
    };

    const findTip = (target: EventTarget | null) =>
      (target as HTMLElement | null)?.closest?.('[data-tip]') as HTMLElement | null;

    const onOver = (event: MouseEvent) => {
      const element = findTip(event.target);
      if (!element || element === active) return;
      window.clearTimeout(timer);
      active = element;
      setTip(null);
      timer = window.setTimeout(show, 380);
    };

    const onOut = (event: MouseEvent) => {
      const element = findTip(event.target);
      if (!element || element !== active) return;
      const next = findTip(event.relatedTarget);
      if (next === active) return;
      hide();
    };

    document.addEventListener('mouseover', onOver);
    document.addEventListener('mouseout', onOut);
    document.addEventListener('mousedown', hide);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('blur', hide);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('mouseover', onOver);
      document.removeEventListener('mouseout', onOut);
      document.removeEventListener('mousedown', hide);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('blur', hide);
    };
  }, []);

  if (!tip) return null;
  return (
    <div
      className={`ui-tip ${tip.placement}${tip.alignLeft ? ' align-left' : ''}${tip.soft ? ' soft' : ''}`}
      style={{ left: tip.x, top: tip.y }}
      role="tooltip"
    >
      {tip.text}
    </div>
  );
}
