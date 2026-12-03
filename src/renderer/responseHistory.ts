import type { EditorTab } from './types';
import { t } from './i18n';

/**
 * 响应历史的归档键：
 * - 已保存到集合的请求按 savedId 归档（同名接口多次发送都进同一条历史线）；
 * - 未保存的请求返回空串，表示不落盘，只在当前标签页里保留最近一次响应。
 */
export function responseKeyOf(tab: EditorTab | undefined | null): string {
  return tab && tab.savedId ? `saved:${tab.savedId}` : '';
}

const pad = (value: number) => String(value).padStart(2, '0');

/** 历史记录的显示时间：今天只显示时分秒，跨天带上日期 */
export function formatRecordTime(iso: string, withDate = false): string {
  const time = Date.parse(iso || '');
  if (!Number.isFinite(time)) return '—';
  const date = new Date(time);
  const clock = `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  const sameDay = new Date().toDateString() === date.toDateString();
  if (withDate || !sameDay) return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${clock}`;
  return clock;
}

/** 相对时间：刚刚 / 3 分钟前 / 2 小时前 / 3 天前 */
export function relativeTime(iso: string): string {
  const time = Date.parse(iso || '');
  if (!Number.isFinite(time)) return '';
  const diff = Date.now() - time;
  if (diff < 60_000) return t('刚刚');
  if (diff < 3_600_000) return t`${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return t`${Math.floor(diff / 3_600_000)} 小时前`;
  return t`${Math.floor(diff / 86_400_000)} 天前`;
}
