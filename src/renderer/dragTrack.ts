/**
 * 鼠标拖拽跟踪。
 *
 * 分隔条（请求/响应、侧栏宽度）的拖动逻辑一致：按住时换光标并屏蔽文本选中，
 * 松开、失焦或移出窗口时收尾。集中在这里，避免每个分隔条各写一遍。
 */
export function trackDrag(options: {
  /** 拖动期间的光标样式，例如 'col-resize' / 'row-resize' */
  cursor: string;
  /** 每次鼠标移动时回调，坐标已由浏览器换算好 */
  onMove: (event: MouseEvent) => void;
  /** 拖动结束（任何原因）后回调，用于复位 dragging 状态 */
  onEnd?: () => void;
}): () => void {
  const { cursor, onMove, onEnd } = options;

  document.body.style.cursor = cursor;
  document.body.style.userSelect = 'none';

  const finish = () => {
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', finish);
    window.removeEventListener('blur', finish);
    document.removeEventListener('mouseleave', onLeave);
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
    onEnd?.();
  };

  // 鼠标移出整个窗口时浏览器不会再派发 mouseup，这里补一次收尾
  const onLeave = (event: MouseEvent) => {
    if (!event.relatedTarget) finish();
  };

  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', finish);
  window.addEventListener('blur', finish);
  document.addEventListener('mouseleave', onLeave);

  return finish;
}
