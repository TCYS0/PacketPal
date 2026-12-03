/**
 * 标签页与请求的数据构造工厂。
 *
 * 标签页（EditorTab）在请求（HttpRequest）之上多带了未保存标记、所属集合等
 * 编辑态信息；这两个方向的转换集中放在这里，避免各处手写字段。
 */

import type { EditorTab, HttpRequest, KeyValue } from './types';
import { t } from './i18n';

/** 标签页上限的兜底值（真实值来自 settings.maxOpenTabs，0 = 不限制） */
export const DEFAULT_MAX_TABS = 10;

/** 「全局」：独立于环境的公共变量集，任何环境下都叠加生效（同名时以环境为准） */
export const CONFIG_ID = '__config__';

const emptyBody = (): EditorTab['body'] => ({
  mode: 'none',
  content: '',
  form: [],
  kind: 'none',
  rawFormat: 'JSON',
});

/** 只取「已启用且参数名非空」的条目，转成发送时用的键值表 */
export const enabledMap = (entries: KeyValue[] | undefined): Record<string, string> =>
  Object.fromEntries(
    (entries || []).filter((item) => item.enabled && item.key.trim()).map((item) => [item.key.trim(), item.value]),
  );

/** 新建一个空标签页（默认带上未保存标记） */
export const newTab = (): EditorTab => ({
  id: crypto.randomUUID(),
  name: t('新建请求'),
  method: 'GET',
  url: '',
  headers: [],
  query: [],
  path: [],
  cookies: [],
  body: emptyBody(),
  dirty: true,
});

/** 标签页 -> 可直接发送/落库的请求对象（去掉编辑态字段） */
export const toRequest = (tab: EditorTab): HttpRequest => ({
  name: tab.name,
  method: tab.method,
  url: tab.url,
  headers: tab.headers,
  query: tab.query,
  path: tab.path || [],
  cookies: tab.cookies || [],
  body: tab.body,
});
