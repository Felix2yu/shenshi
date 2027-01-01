/** 日历视图共享的常量与纯函数（React 版都在 CalendarView.tsx 里）。 */
import { addDays } from '../../../lib/date';
import type { Task } from '../../../types';

export type Mode = 'month' | 'week' | 'day';

/** 日视图时间轴：每小时的高度。52px 在 24 小时下约 1250px，滚动浏览正合适。 */
export const HOUR_H = 52;
export const DAY_MINUTES = 24 * 60;
/** 时间轴上的最小吸附粒度（分钟）与无结束时间时的默认时长。 */
export const SNAP_MIN = 15;
export const DEFAULT_DURATION = 45;
export const PX_PER_MIN = HOUR_H / 60;
export const HOURS = Array.from({ length: 24 }, (_, i) => i);
export const BLOCK_MIN_H = 26;

export const isTimeStr = (v: string | null): v is string => !!v && /^\d{2}:\d{2}$/.test(v);

/** 把 [from, to] 摊成日期数组，交给农历缓存层一次性取回。 */
export function dateRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** 时间轴上的任务块布局：重叠的任务并排，互不重叠的各自占满整行。 */
export function placeDay(rows: { task: Task; start: number; end: number }[]) {
  type Item = { task: Task; start: number; end: number; lane: number };
  const out: (Item & { lanes: number })[] = [];
  let cluster: Item[] = [];
  let clusterEnd = -1;
  const flush = () => {
    const lanes = cluster.reduce((m, x) => Math.max(m, x.lane + 1), 0);
    for (const x of cluster) out.push({ ...x, lanes });
    cluster = [];
    clusterEnd = -1;
  };
  for (const r of rows) {
    if (cluster.length && r.start >= clusterEnd) flush();
    const taken = new Set(cluster.filter((c) => c.end > r.start).map((c) => c.lane));
    let lane = 0;
    while (taken.has(lane)) lane++;
    cluster.push({ ...r, lane });
    clusterEnd = Math.max(clusterEnd, r.end);
  }
  flush();
  return out;
}
