/**
 * 侧栏拖拽的类型与工具。
 *
 * 请求与集合共用一套拖拽协议：拖起时把标的写进 dataTransfer，
 * 落到目标条目时按上下半区（或集合的中段）决定「排序」还是「变成子集合」。
 */

import type { DragEvent as ReactDragEvent } from 'react';

/** 拖拽项的 MIME，带上应用前缀避免与其他拖拽源冲突 */
export const DRAG_MIME = 'application/x-ats-item';

export type DragItem =
  { kind: 'request'; collectionId: string; requestId: string } | { kind: 'collection'; id: string };

/** 拖拽时插入位置提示：显示在目标条目的上/下边线 */
export type DropLine = { kind: 'request' | 'collection'; id: string; where: 'before' | 'after' };

/** 指针落在条目上的纵向相对位置（0~1），用来判断插到前面还是后面 */
export function pointerRatio(event: ReactDragEvent): number {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
  return (event.clientY - rect.top) / Math.max(rect.height, 1);
}
