<script lang="ts">
  import { monthMatrix, weekdayHeaders } from '../../../lib/date';
  import type { CalendarDayInfo, Task } from '../../../types';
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

  const weeks = $derived(
    monthMatrix(Number(anchor.slice(0, 4)), Number(anchor.slice(5, 7)) - 1, weekStart)
  );
  const monthIdx = $derived(Number(anchor.slice(5, 7)));
</script>

<div
  role="group"
  aria-label="{monthIdx} 月日历"
  class="overflow-hidden rounded-xl border-t border-l border-line"
>
  <div class="grid grid-cols-7">
    {#each weekdayHeaders(weekStart) as w (w)}
      <div
        class="border-r border-b border-line bg-surface-2 px-2 py-1.5 text-[0.71875rem] text-ink-3"
      >
        {w}
      </div>
    {/each}
    {#each weeks.flat() as day (day)}
      <DayCell
        {day}
        tasks={byDay.get(day) ?? []}
        {today}
        isCurrentMonth={Number(day.slice(5, 7)) === monthIdx}
        dayInfo={cal.get(day)}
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
</div>
