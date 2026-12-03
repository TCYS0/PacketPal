/**
 * 界面偏好读写。
 *
 * 布局方向、侧栏宽度、主题这类纯界面偏好只存 localStorage，不写进共享的
 * data.json，避免把「本机使用习惯」同步给其他打开同一份数据的人。
 */

export type LayoutMode = 'vertical' | 'horizontal';

export const DEFAULT_SIDEBAR_WIDTH = 262;
export const SIDEBAR_MIN_WIDTH = 200;
export const SIDEBAR_MAX_WIDTH = 480;

/** 读取偏好；兼容旧版本（API Test Studio）的键名，升级后不丢布局 */
export function readPref(key: string): string | null {
  try {
    return window.localStorage.getItem(`packetpal:${key}`) ?? window.localStorage.getItem(`api-test-studio:${key}`);
  } catch {
    return null;
  }
}

export function writePref(key: string, value: string): void {
  try {
    window.localStorage.setItem(`packetpal:${key}`, value);
  } catch {
    /* 忽略隐私模式下的写入失败 */
  }
}

export function loadLayoutMode(): LayoutMode {
  // 0.2.1 起默认左右分栏；使用新键让旧版上下布局偏好只迁移一次，
  // 之后用户仍可通过标签栏按钮切换并持久化自己的选择。
  return readPref('layout-v2') === 'vertical' ? 'vertical' : 'horizontal';
}

export function loadSidebarWidth(): number {
  const value = Number(readPref('sidebar-width'));
  const inRange = Number.isFinite(value) && value >= SIDEBAR_MIN_WIDTH && value <= SIDEBAR_MAX_WIDTH;
  return inRange ? value : DEFAULT_SIDEBAR_WIDTH;
}
