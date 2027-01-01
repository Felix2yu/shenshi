/** 任务详情面板共享的常量与纯函数（React 版都在 TaskDetail.tsx 里）。 */
import { addDays, todayStr, weekday } from '../../../lib/date';
import type { RepeatPreset, Subtask } from '../../../types';

/** 原生 date/time 的弹性版（与 inputClass 同外观，但去掉 w-full）：以自身固有宽度作 flex 基准，
 *  并排放得下就并排、放不下随容器 flex-wrap 换行，避免大字号（fontScale）下被压窄裁切或溢出。 */
export const flexDateInputClass =
  'grow shrink basis-auto rounded-lg border border-control-line bg-surface px-2.5 py-1.5 text-[0.8125rem] text-ink outline-none transition-colors focus:border-seal';

export const REMINDER_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: '准点' },
  { value: 5, label: '提前 5 分钟' },
  { value: 15, label: '提前 15 分钟' },
  { value: 30, label: '提前 30 分钟' },
  { value: 60, label: '提前 1 小时' },
  { value: 120, label: '提前 2 小时' },
  { value: 1440, label: '提前 1 天' }
];

export const PRIORITY_OPTIONS: { value: 0 | 1 | 2 | 3; label: string; color: string }[] = [
  { value: 0, label: '无', color: 'var(--ink-3)' },
  { value: 1, label: '低', color: 'var(--p-low)' },
  { value: 2, label: '中', color: 'var(--p-mid)' },
  { value: 3, label: '高', color: 'var(--p-high)' }
];

// repeatMeta 未就绪（接口失败、首帧）时的兜底：至少保留「不重复」，
// 否则下拉全空，已设规则的任务连清除入口都没有。
// 必须是模块级常量——写成 `?? []` 每次渲染都是新数组，分组每次重建等于没缓存。
export const FALLBACK_REPEAT_OPTIONS: RepeatPreset[] = [
  { value: '', label: '不重复', group: '基础' }
];

export function formatSize(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export const SUBTASK_MAX_DEPTH = 8;

/** 数一棵子树里共有多少条（含自己），用于删除前的确认文案。 */
export function countSubtasks(sub: Subtask): number {
  let n = 1;
  for (const c of sub.children) n += countSubtasks(c);
  return n;
}

export function nextWeekday(target: number): string {
  const today = todayStr();
  const curIdx = (weekday(today) - 1 + 7) % 7;
  const targetIdx = (target - 1 + 7) % 7;
  const delta = (targetIdx - curIdx + 7) % 7 || 7;
  return addDays(today, delta);
}
