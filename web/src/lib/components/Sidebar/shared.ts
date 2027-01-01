/** 侧栏共享的常量、类型与纯函数（React 版都在 Sidebar.tsx 里）。 */
import type { Component } from 'svelte';

import type { Folder, List, SmartKey } from '../../../types';
import type { IconProps } from '../icons';
import {
  IconBell,
  IconCalendar,
  IconCalendarRange,
  IconCheckCircle,
  IconCircle,
  IconFlag,
  IconGrid,
  IconInbox,
  IconList,
  IconPencil,
  IconStar,
  IconSun,
  IconSunrise
} from '../icons';

export type IconCmp = Component<IconProps>;

/**
 * 跨层级拖拽时广播「当前正被拖的是什么」：kind + id + 当前归属。
 * FolderNode 递归很深，靠 props 一层层传太笨；模块级 $state（见 dragstate.svelte.ts）
 * 让任意深度的节点都能立刻知道被拖实体的归属，从而判断「能否拖入自己」（自引用 / 环路拦截）。
 */
export type DragItem = { kind: 'folder' | 'list'; id: number; parentId: number | null };

/** 拖拽中的行给一点视觉反馈，让落点可预期。 */
export function dragClass(active: boolean) {
  return active ? 'ring-1 ring-seal/40 ring-inset' : '';
}

/** 触发浏览器下载。文件名由响应头的 Content-Disposition 决定。 */
export function downloadExport(url: string) {
  const a = document.createElement('a');
  a.href = url;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/* ---------------- 智能清单定义 ---------------- */

export const SMARTS: {
  key: SmartKey;
  label: string;
  icon: IconCmp;
  countKey: string;
  ember?: boolean;
}[] = [
  { key: 'inbox', label: '收集箱', icon: IconInbox, countKey: 'inbox' },
  { key: 'today', label: '今天', icon: IconSun, countKey: 'today' },
  { key: 'tomorrow', label: '明天', icon: IconSunrise, countKey: 'tomorrow' },
  { key: 'week', label: '本周', icon: IconCalendarRange, countKey: 'week' },
  { key: 'next7', label: '未来 7 天', icon: IconCalendar, countKey: 'next7' },
  { key: 'overdue', label: '逾期', icon: IconBell, countKey: 'overdue', ember: true },
  { key: 'high', label: '高优先级', icon: IconFlag, countKey: 'high' },
  { key: 'nodate', label: '无日期', icon: IconCircle, countKey: 'nodate' },
  { key: 'starred', label: '收藏', icon: IconStar, countKey: 'starred' },
  // 「最近修改 / 最近完成」不设角标：它们不是待办量，标上数字反而误导。
  { key: 'updated', label: '最近修改', icon: IconPencil, countKey: '' },
  { key: 'recentdone', label: '最近完成', icon: IconCheckCircle, countKey: '' },
  { key: 'all', label: '全部任务', icon: IconList, countKey: 'all' },
  { key: 'done', label: '已完成', icon: IconGrid, countKey: 'done' }
];

/* ---------------- 新建 / 编辑弹窗 ---------------- */

export type EntityKind = 'folder' | 'list' | 'tag';

export interface EntityDraft {
  kind: EntityKind;
  id?: number;
  name: string;
  color: string;
  folderId?: number | null;
  /** 新建子分组、或改写分组归属时使用 */
  parentId?: number | null;
}

/**
 * 把分组树拍平成带层级信息的列表。
 * 「放入分组」候选、归档区都要看到全部层级——后端返回的是树，
 * 直接拿根级数组会把子分组漏掉，这正是分组一度只能当一级元素的原因。
 */
export function flattenFolders(
  tree: Folder[],
  depth = 0,
  path: string[] = []
): { folder: Folder; depth: number; path: string[] }[] {
  const out: { folder: Folder; depth: number; path: string[] }[] = [];
  for (const f of tree) {
    out.push({ folder: f, depth, path });
    out.push(...flattenFolders(f.children ?? [], depth + 1, [...path, f.name]));
  }
  return out;
}

/**
 * 分组在选择框里的显示名，写成完整路径（`生活 / 学习`）。
 *
 * 原先用的是「学习 · 在 生活 下」这种补语式说法，读起来不像中文；
 * 层级还依赖前导全角空格，缩进一旦不生效就分不出父子。改写成路径后，
 * 每个选项自身即为完整的名词短语，不依赖缩进渲染。
 */
export function folderPathLabel(folder: Folder, ancestors: string[]): string {
  return [...ancestors, folder.name].join(' / ');
}

/**
 * 侧栏归档区一次拉取的任务条数。
 * 列表接口只返回本页数据、不带总数，所以「取满」只能推断为「可能还有更多」，
 * 界面上照实提示条数上限，而不是假装归档里就这么多。
 */
export const ARCHIVED_TASK_LIMIT = 50;

/** 递归剔除归档分组：整枝隐藏，子分组跟着父一起归档。 */
export function pruneArchived(tree: Folder[]): Folder[] {
  const out: Folder[] = [];
  for (const f of tree) {
    if (f.archived) continue;
    out.push({ ...f, children: pruneArchived(f.children ?? []) });
  }
  return out;
}

/**
 * 一个分组子树下挂的清单总数（直属 + 所有子分组里的）。
 * 侧栏分组行的角标用它——只数直属清单会把子分组里的漏掉，
 * 于是「工作」显示的数字和树上看到的清单对不上。
 */
export function countListsInTree(folder: Folder, lists: List[]): number {
  const own = lists.reduce((n, l) => (l.folderId === folder.id ? n + 1 : n), 0);
  return (folder.children ?? []).reduce((n, c) => n + countListsInTree(c, lists), own);
}

/** 收集一个分组的全部后代 id。移动分组时用它挡住「把父分组塞进自己孙子」的环路。 */
export function descendantIds(f: Folder): number[] {
  const out: number[] = [];
  const walk = (n: Folder) => {
    for (const c of n.children ?? []) {
      out.push(c.id);
      walk(c);
    }
  };
  walk(f);
  return out;
}

/**
 * 被拖实体 item 能否拖入 folder：
 * - 不能拖到自身；
 * - 分组不能拖进自己的子树（否则成环）：用 flattenFolders 在根树里找到被拖分组，再取其后代 id；
 * - 已经挂在 folder 下（parentId 相同）再「拖入」是空操作，放行高亮反而误导，故拦掉。
 */
export function canNestInto(item: DragItem, folder: Folder, rootFolders: Folder[]): boolean {
  if (item.id === folder.id) return false;
  if (item.kind === 'folder') {
    const dragged = flattenFolders(rootFolders).find((x) => x.folder.id === item.id)?.folder;
    if (dragged && descendantIds(dragged).includes(folder.id)) return false;
  }
  if (item.parentId === folder.id) return false;
  return true;
}

/** 把多行文本拆成地址列表：去空行与 # 注释行。与服务端 LoadConfig 同口径。 */
export function splitPushUrls(raw: string): string[] {
  return raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '' && !l.startsWith('#'));
}

export const THEME_CHOICES: { value: 'light' | 'dark' | 'auto'; label: string }[] = [
  { value: 'light', label: '素笺 · 浅色' },
  { value: 'dark', label: '夜砚 · 深色' },
  { value: 'auto', label: '随系统 · 自动' }
];

/** 通知状态的口语说法，和后台的真实 Permission 值一一对应。 */
export const NOTIFY_LABEL: Record<string, string> = {
  granted: '已允许',
  denied: '已被拒绝',
  default: '未授权',
  unsupported: '不支持',
  insecure: '非安全上下文',
  framed: '被框架限制'
};
