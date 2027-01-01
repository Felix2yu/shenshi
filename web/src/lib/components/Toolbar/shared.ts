/** 顶栏内部共享的常量与纯函数（React 版都在 Toolbar.tsx 里）。 */
import type { TaskSort } from '../../../api/client';
import type { Folder, SmartKey, ViewKind } from '../../../types';
import { todayStr } from '../../../lib/date';
import {
  IconChart,
  IconColumns,
  IconGrid,
  IconList,
  IconSeedling,
  IconSparkle,
  IconTable,
  IconTimer
} from '../icons';

export const VIEW_TABS: { key: ViewKind; label: string; icon: typeof IconList }[] = [
  { key: 'list', label: '列表', icon: IconList },
  { key: 'board', label: '看板', icon: IconColumns },
  { key: 'table', label: '表格', icon: IconTable },
  { key: 'calendar', label: '日历', icon: IconGrid },
  { key: 'quadrant', label: '四象限', icon: IconSparkle },
  { key: 'focus', label: '专注', icon: IconTimer },
  { key: 'habits', label: '习惯', icon: IconSeedling },
  { key: 'stats', label: '统计', icon: IconChart }
];

export const SORT_OPTIONS: { value: TaskSort; label: string; hint: string }[] = [
  { value: 'smart', label: '智能', hint: '到期与优先级优先' },
  { value: 'manual', label: '手动', hint: '拖动任务行调整' },
  { value: 'priority', label: '优先级', hint: '高在前' },
  { value: 'due', label: '到期时间', hint: '近在前' },
  { value: 'updated', label: '最近修改', hint: '刚动过的在前' },
  { value: 'completed', label: '最近完成', hint: '刚完成的在前' },
  { value: 'created', label: '创建时间', hint: '新在前' },
  { value: 'title', label: '标题', hint: '按字序' }
];

export const SMART_SUBTITLE: Record<SmartKey, string> = {
  inbox: '未定归属的想法，先放在这里',
  today: '今日事，今日毕',
  tomorrow: '明天到期的事，今天先看一眼',
  week: '到本周日为止的安排',
  next7: '未来七天的安排',
  overdue: '慎终如始，则无败事',
  nodate: '尚未安排时间的事项',
  high: '要紧的事，先摆到眼前',
  starred: '自己圈出来的，需要常看几眼',
  updated: '最近动过的，回想一下改到哪了',
  recentdone: '近期收束的事项',
  all: '全部未完成与已完成的任务',
  done: '完成即是敬终'
};

export const SMART_TITLE: Record<SmartKey, string> = {
  inbox: '收集箱',
  today: '今天',
  tomorrow: '明天',
  week: '本周',
  next7: '未来 7 天',
  overdue: '逾期',
  nodate: '无日期',
  high: '高优先级',
  starred: '收藏',
  updated: '最近修改',
  recentdone: '最近完成',
  all: '全部任务',
  done: '已完成'
};

export const STATUS_OPTIONS = [
  { v: 'all', l: '全部' },
  { v: 'todo', l: '未完成' },
  { v: 'done', l: '已完成' }
] as const;

/** 这些视图直接消费「按当前选择过滤后」的任务，所以顶部要标出作用域。 */
export const SCOPED_VIEWS: ViewKind[] = ['board', 'table', 'calendar', 'quadrant'];

/** 分组是树，按 id 取名必须递归 —— 只查根级会漏掉子分组里的清单。 */
export function folderNameById(tree: Folder[], id: number): string | null {
  for (const f of tree) {
    if (f.id === id) return f.name;
    const hit = folderNameById(f.children ?? [], id);
    if (hit) return hit;
  }
  return null;
}

/** 日期区间的快捷段落，省得每次去点两个日历控件。 */
export function rangePreset(kind: 'today' | 'week' | 'month'): { from: string; to: string } {
  const base = new Date(`${todayStr()}T00:00:00`);
  const iso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (kind === 'today') return { from: todayStr(), to: todayStr() };
  if (kind === 'week') {
    // 与设置里的周起始保持一致：默认周一。
    const dow = (base.getDay() + 6) % 7;
    const start = new Date(base);
    start.setDate(base.getDate() - dow);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    return { from: iso(start), to: iso(end) };
  }
  const start = new Date(base.getFullYear(), base.getMonth(), 1);
  const end = new Date(base.getFullYear(), base.getMonth() + 1, 0);
  return { from: iso(start), to: iso(end) };
}
