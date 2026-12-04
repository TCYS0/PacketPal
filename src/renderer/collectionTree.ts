/**
 * 集合树的构建与搜索。
 *
 * 数据文件里的集合是扁平数组，用 parentId 表示层级；这里负责转成树、
 * 按关键字过滤，以及列表展示所需的少量格式化。
 */

import type { Collection, HttpRequest, SavedRequest } from './types';

export type TreeNode = Collection & { children: TreeNode[] };

/** 不同 HTTP 方法对应的标签配色类名 */
export const METHOD_CLASS: Record<string, string> = {
  GET: 'm-get',
  POST: 'm-post',
  PUT: 'm-put',
  PATCH: 'm-patch',
  DELETE: 'm-delete',
};

/** 提示里只显示去掉参数串的短地址，避免长 query 把提示框撑得很高 */
export function shortUrl(url: string): string {
  if (!url) return '';
  const base = url.split('?')[0];
  return base.length > 68 ? `${base.slice(0, 68)}…` : base;
}

/** 已保存请求在类型上是 SavedRequest，但集合数据里 id 可能是可选的 */
export const requestIdOf = (request: HttpRequest): string => (request as SavedRequest).id || '';

/** 扁平集合数组 -> 树；不修改原始数据，根节点保持原有顺序 */
export function buildTree(collections: Collection[]): TreeNode[] {
  const nodes = new Map<string, TreeNode>();
  collections.forEach((collection) => nodes.set(collection.id, { ...collection, children: [] }));
  const roots: TreeNode[] = [];
  // 沿 parentId 向上追溯，判断把 child 挂到 parent 下是否会形成环
  const wouldCycle = (child: TreeNode, parent: TreeNode): boolean => {
    let cursor: TreeNode | undefined = parent;
    const seen = new Set<string>();
    while (cursor && !seen.has(cursor.id)) {
      if (cursor.id === child.id) return true;
      seen.add(cursor.id);
      cursor = cursor.parentId ? nodes.get(cursor.parentId) : undefined;
    }
    return false;
  };
  nodes.forEach((node) => {
    const parent = node.parentId ? nodes.get(node.parentId) : null;
    // parentId 指向自身或构成环时，断开并提升为根，既避免节点丢失也避免循环引用导致递归栈溢出
    if (parent && parent !== node && !wouldCycle(node, parent)) parent.children.push(node);
    else roots.push(node);
  });
  return roots;
}

/** 搜索：命中集合名或请求名时保留该集合；子集合命中时保留父链路 */
export function filterTree(nodes: TreeNode[], keyword: string): TreeNode[] {
  const lower = keyword.toLowerCase();
  const hitRequest = (request: HttpRequest) => `${request.name}${request.url}`.toLowerCase().includes(lower);
  const result: TreeNode[] = [];
  for (const node of nodes) {
    const children = filterTree(node.children, keyword);
    const selfHit = node.name.toLowerCase().includes(lower) || node.requests.some(hitRequest);
    if (!keyword || selfHit || children.length) {
      result.push({
        ...node,
        children,
        requests: selfHit ? node.requests : node.requests.filter(hitRequest),
      });
    }
  }
  return result;
}

/** 取同一层级里的下一个兄弟，用于「插到某条之后」时定位插入点 */
export function nextSiblingId(collections: Collection[], node: TreeNode): string | null {
  const siblings = collections.filter((collection) => (collection.parentId || null) === (node.parentId || null));
  const index = siblings.findIndex((collection) => collection.id === node.id);
  return siblings[index + 1]?.id ?? null;
}
