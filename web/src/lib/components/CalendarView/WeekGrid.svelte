<script lang="ts">
  import { weekDays, weekdayHeaders } from '../../../lib/date';
  import { describeDay, labelClass, workMark } from '../../../lib/calendar.svelte';
  import type { CalendarDayInfo, Task } from '../../../types';
  import { IconClock } from '../icons';
  import { cx } from '../ui';
  import DayCell from './DayCell.svelte';

  let {
    anchor,
    weekStart,
    byDay,
    cal,
    today,
    dropDay,
    setDropDay,
    onDrop,
    onOpen,
    adding,
    setAdding,
    draft,
    setDraft,
    onQuickCreate
  }: {
    anchor: string;
    weekStart: 0 | 1;
    byDay: Map<string, Task[]>;
    /** 农历与节假日信息，按日期索引；缺哪天就退化为只显示公历。 */
    cal: Map<string, CalendarDayInfo>;
    today: string;
    dropDay: string | null;
    setDropDay: (d: string | null) => void;
    onDrop: (e: DragEvent, day: string) => void;
    onOpen: (t: Task) => void;
    adding: string | null;
    setAdding: (d: string | null) => void;
    draft: string;
    setDraft: (v: string) => void;
    onQuickCreate: (day: string) => void;
  } = $props();

  const days = $derived(weekDays(anchor, weekStart));
</script>

<div
  role="group"
  aria-label="{days[0]} 至 {days[days.length - 1]} 的周历"
  class="overflow-hidden rounded-xl border-t border-l border-line"
>
  <div class="grid grid-cols-7">
    {#each days as day (day)}
      {const info = $derived(cal.get(day))}
      <div
        title={describeDay(info) || undefined}
        class={cx(
          'flex min-w-0 items-center justify-center gap-1.5 overflow-hidden border-r border-b border-line bg-surface-2 px-2 py-1.5 text-[0.71875rem]',
          day === today ? 'text-seal' : 'text-ink-3'
        )}
      >
        <span class="shrink-0">{weekdayHeaders(weekStart)[days.indexOf(day)]}</span>
        <span
          class={cx(
            'shrink-0 tabular-nums',
            day === today
              ? 'font-semibold'
              : workMark(info) === '休'
                ? 'text-holiday lg:text-ink-3'
                : ''
          )}
        >
          {Number(day.slice(8, 10))}
        </span>
        <!-- 同月视图：窄屏表头也塞不下，只在桌面档显示农历。 -->
        {#if info}
          <span
            class={cx(
              'hidden min-w-0 truncate text-[0.625rem] leading-tight lg:block',
              labelClass(info)
            )}
          >
            {info.label}
          </span>
        {/if}
      </div>
    {/each}
    {#each days as day (day)}
      <DayCell
        {day}
        tasks={byDay.get(day) ?? []}
        {today}
        isCurrentMonth
        dayInfo={cal.get(day)}
        compact
        {dropDay}
        {setDropDay}
        {onDrop}
        {onOpen}
        {adding}
        {setAdding}
        {draft}
        {setDraft}
        {onQuickCreate}
      />
    {/each}
  </div>
  <div
    class="flex items-center gap-2 border-r border-b border-line bg-surface-2/40 px-3 py-2 text-[0.71875rem] text-ink-3"
  >
    <IconClock size={12} />
    周视图按时间顺序列出当天事项；点击日期右上角的 + 可快速添加。
  </div>
</div>
