/** 习惯视图共享的常量与纯函数（React 版都在 HabitsView.tsx 里）。 */
import { todayStr, weekday } from '../../../lib/date';
import { enqueue } from '../../../lib/offline';
import type { Habit, HabitCadence } from '../../../types';

/** 可选的观察区间长度（周）。半年的跨度最能看出「积日成习」。 */
export const RANGES: { weeks: number; label: string }[] = [
  { weeks: 12, label: '近 12 周' },
  { weeks: 26, label: '近 26 周' }
];
export const DEFAULT_WEEKS = 26;

export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0]; // 周一 → 周日，表单与标签统一用这个顺序
export const WEEK_SHORT = ['日', '一', '二', '三', '四', '五', '六'];
export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
export const PALETTE = [
  '#6b7f6e',
  '#b4553d',
  '#8a6d3b',
  '#5c6b8a',
  '#7a5c7a',
  '#3f7a7a',
  '#8a7c66'
];
export const NAME_COL = 92; // 热力图左侧习惯名列宽（px）
export const CELL = 13; // 热力图格子边长（px）
export const CELL_GAP = 4; // 格子间距（px）

export const WEEKDAY_PRESETS: { label: string; days: number[] }[] = [
  { label: '每天', days: ALL_DAYS },
  { label: '工作日', days: [1, 2, 3, 4, 5] },
  { label: '周末', days: [0, 6] }
];

/** 弹出层用的表单草稿。 */
export interface HabitDraft {
  id?: number;
  name: string;
  icon: string;
  color: string;
  cadence: HabitCadence;
  weekdays: number[];
  target: number;
  startDate: string;
  note: string;
}

export function emptyDraft(): HabitDraft {
  return {
    name: '',
    icon: 'habit',
    color: PALETTE[0],
    cadence: 'daily',
    weekdays: ALL_DAYS,
    target: 1,
    startDate: todayStr(),
    note: ''
  };
}

export function draftOf(h: Habit): HabitDraft {
  const days = h.weekdays
    ? h.weekdays
        .split(',')
        .map(Number)
        .filter((n) => n >= 0 && n <= 6)
    : [];
  return {
    id: h.id,
    name: h.name,
    icon: h.icon,
    color: h.color,
    cadence: h.cadence,
    weekdays: days.length ? days : ALL_DAYS,
    target: h.target,
    startDate: h.startDate,
    note: h.note
  };
}

/** 某天是否属于该习惯的排期日（与后端 habitScheduled 口径一致）。 */
export function scheduled(h: Habit, day: string): boolean {
  if (day < h.startDate) return false;
  if (h.cadence !== 'weekly') return true;
  const days = h.weekdays ? h.weekdays.split(',').map(Number) : [];
  return days.length === 0 || days.includes(weekday(day));
}

export function weeklyLabel(weekdays: string): string {
  const days = (weekdays ? weekdays.split(',').map(Number) : [])
    .filter((n) => n >= 0 && n <= 6)
    .sort((a, b) => WEEK_ORDER.indexOf(a) - WEEK_ORDER.indexOf(b));
  if (days.length === 0 || days.length === 7) return '每天';
  if (days.length === 5 && days.every((d) => d >= 1 && d <= 5)) return '工作日';
  if (days.length === 2 && days.includes(0) && days.includes(6)) return '周末';
  return '每周' + days.map((d) => WEEK_SHORT[d]).join('');
}

/**
 * 离线打卡入队。taskId 填 0：打卡不挂在任何任务上，队列靠 seq 保序，
 * 这里的 taskId 只是为了满足 OutboxItem 的形状（与语义无关）。
 */
export function queueCheckIn(habitId: number, day: string, undo: boolean): Promise<void> {
  return enqueue({ kind: 'checkin', taskId: 0, checkin: { habitId, day, undo } });
}
