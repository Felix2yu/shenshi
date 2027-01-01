/**
 * 任务列表相关的纯函数与常量（无组件逻辑）。
 * React 版与组件同在 TaskViews.tsx；Svelte 一文件一组件，纯逻辑集中放这里。
 */
import type { Component } from 'svelte';

import type { Folder, List, Tag, Task } from '../../../types';
import { dayDiff, todayStr } from '../../../lib/date';
import type { IconProps } from '../icons';

export const DRAG_MIME = 'application/x-shenshi-task';

/** 手动排序专用：与跨清单拖拽区分开，避免拖动行时误触发移动语义。 */
export const SORT_MIME = 'application/x-shenshi-sort';

/** 图标组件入参形状（Svelte 用 Component 而非函数类型）。 */
export type IconCmp = Component<IconProps>;

export interface Bucket {
  key: string;
  label: string;
  tone?: 'danger' | 'accent' | 'normal';
  tasks: Task[];
}

const BUCKET_DEFS: { key: string; label: string; tone?: Bucket['tone'] }[] = [
  { key: 'overdue', label: '逾期', tone: 'danger' },
  { key: 'today', label: '今天', tone: 'accent' },
  { key: 'tomorrow', label: '明天' },
  { key: 'soon', label: '本周内' },
  { key: 'later', label: '更远' },
  { key: 'nodate', label: '无日期' }
];

export function bucketize(tasks: Task[]): Bucket[] {
  const today = todayStr();
  const map = new Map<string, Task[]>();
  for (const t of tasks) {
    let key: string;
    if (t.status === 'done') key = 'done';
    else if (!t.dueDate) key = 'nodate';
    else {
      const diff = dayDiff(t.dueDate, today);
      if (diff < 0) key = 'overdue';
      else if (diff === 0) key = 'today';
      else if (diff === 1) key = 'tomorrow';
      else if (diff <= 7) key = 'soon';
      else key = 'later';
    }
    const arr = map.get(key);
    if (arr) arr.push(t);
    else map.set(key, [t]);
  }

  const order = [...BUCKET_DEFS, { key: 'done', label: '已完成' }];
  const out: Bucket[] = [];
  for (const def of order) {
    const list = map.get(def.key);
    if (list?.length) out.push({ key: def.key, label: def.label, tone: def.tone, tasks: list });
  }
  return out;
}

/* ---------------- 快速添加的符号补全 ---------------- */

export type Sug =
  | { kind: 'tag'; key: string; value: string; label: string; color: string }
  | { kind: 'newTag'; key: string; value: string; label: string }
  | { kind: 'priority'; key: string; value: string; label: string; priority: number; desc: string }
  | { kind: 'list'; key: string; value: string; label: string; color: string; folderName?: string };

/** 全角触发符归一化：中文输入法下 # ! / 常被输入成 ＃ ！ ／，两者等价。 */
const FULLWIDTH_TRIGGER: Record<string, string> = { '＃': '#', '！': '!', '／': '/' };

/** 检测光标是否正处于某个符号触发的补全语境里，返回触发符与已输入的查询串。 */
export function detectToken(
  text: string,
  caret: number
): { trigger: string; query: string; start: number; end: number } | null {
  if (!text) return null;
  let i = Math.min(caret, text.length) - 1;
  let query = '';
  while (i >= 0) {
    const ch = text[i];
    const trigger = ch === '#' || ch === '!' || ch === '/' ? ch : FULLWIDTH_TRIGGER[ch];
    if (trigger) {
      const prev = i > 0 ? text[i - 1] : '';
      // 触发符前必须是行首或空白，避免误伤「C#」「http://」这类正文。
      if (i === 0 || /\s/.test(prev))
        return { trigger, query, start: i, end: Math.min(caret, text.length) };
      return null;
    }
    if (/\s/.test(ch)) return null; // 空白终止当前 token
    query = ch + query;
    i--;
  }
  return null;
}

const PRIORITY_SUGS = [
  { value: '高', priority: 3, desc: '最高优先级' },
  { value: '中', priority: 2, desc: '中优先级' },
  { value: '低', priority: 1, desc: '低优先级' }
];

export function buildSuggestions(
  token: { trigger: string; query: string } | null,
  tags: Tag[],
  lists: List[],
  folders: Folder[]
): Sug[] {
  if (!token) return [];
  const q = token.query.toLowerCase();
  if (token.trigger === '#') {
    const out: Sug[] = tags
      .filter((t) => t.name.toLowerCase().includes(q))
      .slice(0, 8)
      .map((t) => ({
        kind: 'tag',
        key: `tag-${t.id}`,
        value: t.name,
        label: t.name,
        color: t.color
      }));
    const exact = tags.some((t) => t.name.toLowerCase() === q);
    if (token.query && !exact)
      out.push({ kind: 'newTag', key: 'newtag', value: token.query, label: token.query });
    return out;
  }
  if (token.trigger === '!') {
    return PRIORITY_SUGS.filter((p) => p.value.toLowerCase().includes(q) || q === '').map((p) => ({
      kind: 'priority',
      key: `pri-${p.priority}`,
      value: p.value,
      label: p.value,
      priority: p.priority,
      desc: p.desc
    }));
  }
  if (token.trigger === '/') {
    const folderName = (l: List) =>
      l.folderId == null ? undefined : folders.find((f) => f.id === l.folderId)?.name;
    return lists
      .filter((l) => l.name.toLowerCase().includes(q))
      .slice(0, 8)
      .map((l) => ({
        kind: 'list',
        key: `list-${l.id}`,
        value: l.name,
        label: l.name,
        color: l.color,
        folderName: folderName(l)
      }));
  }
  return [];
}
