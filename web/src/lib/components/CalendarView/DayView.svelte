<script lang="ts">
  /**
   * 日视图：24 小时时间轴，任务按时段成块排布，可拖动改时间、点空白处新建。
   */
  import { untrack } from 'svelte';

  import { minutesToHM, nowHM, pad2, toMinutes } from '../../../lib/date';
  import { createIMEGuard } from '../../../lib/ime';
  import type { CalendarDayInfo, Task } from '../../../types';
  import { IconClock, IconRepeat, IconX } from '../icons';
  import { DRAG_MIME, PriorityFlag } from '../TaskViews';
  import { IconButton, cx } from '../ui';
  import {
    BLOCK_MIN_H,
    DAY_MINUTES,
    HOURS,
    PX_PER_MIN,
    SNAP_MIN,
    DEFAULT_DURATION,
    isTimeStr,
    placeDay
  } from './shared';

  let {
    day,
    dayInfo,
    today,
    tasks,
    onOpen,
    onMoveToTime,
    onCreateAt,
    adding,
    setAdding,
    draft,
    setDraft
  }: {
    day: string;
    dayInfo?: CalendarDayInfo;
    today: string;
    tasks: Task[];
    onOpen: (t: Task) => void;
    onMoveToTime: (id: number, time: string | null) => void;
    onCreateAt: (time: string) => void;
    adding: string | null;
    setAdding: (v: string | null) => void;
    draft: string;
    setDraft: (v: string) => void;
    onDropDay: (e: DragEvent, day: string) => void;
  } = $props();

  const ime = createIMEGuard();
  let scrollerEl: HTMLDivElement | null = null;
  let dragTime = $state<string | null>(null);
  let nowMin = $state(toMinutes(nowHM()));
  // 就地点建输入框：挂载即聚焦（原 autofocus，改为编程式聚焦）
  let addInputEl = $state<HTMLInputElement | null>(null);
  $effect(() => {
    addInputEl?.focus();
  });

  $effect(() => {
    const id = window.setInterval(() => (nowMin = toMinutes(nowHM())), 60_000);
    return () => window.clearInterval(id);
  });

  // 分钟 → 时间轴 y 坐标；15 分钟一吸，避免出现 09:07 这种脏时刻。
  const yOf = (min: number) => min * PX_PER_MIN;
  const snap = (y: number) =>
    Math.min(DAY_MINUTES - SNAP_MIN, Math.max(0, Math.round(y / PX_PER_MIN / SNAP_MIN) * SNAP_MIN));

  // 进入某一天时定位到当前时刻（或 07:00），只定位一次，不随分钟刷新跳动
  // （nowMin 走 untrack：它是每分钟都在变的装饰数据，不是定位的触发条件）。
  $effect(() => {
    const el = scrollerEl;
    if (!el) return;
    const focus = day === today ? untrack(() => nowMin) : 7 * 60;
    el.scrollTop = Math.max(0, yOf(focus) - el.clientHeight / 2);
  });

  const placed = $derived.by(() => {
    const rows = tasks
      .filter((t) => t.dueTime)
      .map((t) => {
        const start = toMinutes(t.dueTime as string);
        // 块高优先用结束时间；没有则按预计时长，再退回默认 45 分。
        const dur = t.estimateMinutes > 0 ? t.estimateMinutes : DEFAULT_DURATION;
        const raw = t.endTime ? toMinutes(t.endTime) : start + dur;
        // endTime ≤ dueTime 是跨午夜（23:00~次日 01:00）：今天这段画到午夜为止，
        // 次日部分不归当天的轴管；不能回退成默认时长，那会把通宵任务画成 45 分钟。
        const end = !t.endTime ? start + dur : raw > start ? raw : DAY_MINUTES;
        return { task: t, start, end };
      })
      .sort((a, b) => a.start - b.start || a.end - b.end);
    return placeDay(rows);
  });

  const allDay = $derived(tasks.filter((t) => !t.dueTime));

  const timeOf = (e: DragEvent | MouseEvent) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return snap(e.clientY - rect.top);
  };

  const onSurfaceClick = (e: MouseEvent) => {
    // 「就地点建」表单浮在排布区上：点它内部不该又开一个新输入框
    //（原先靠表单上的 onclick stopPropagation，会触发 a11y 非交互元素鼠标监听告警）
    if (e.target instanceof HTMLElement && e.target.closest('[data-day-add]')) return;
    const min = timeOf(e);
    const next = minutesToHM(min);
    // 只在新开一个输入框时清空草稿：draft 由月/周网格共用，
    // 无条件清空会把别处已经敲了一半的内容抹掉。
    if (adding !== next) setDraft('');
    setAdding(next);
  };

  const onSurfaceDragOver = (e: DragEvent) => {
    if (!e.dataTransfer?.types.includes(DRAG_MIME)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    dragTime = minutesToHM(timeOf(e));
  };

  const onSurfaceDrop = (e: DragEvent) => {
    e.preventDefault();
    const min = timeOf(e);
    dragTime = null;
    const id = Number(e.dataTransfer?.getData(DRAG_MIME));
    if (id) void onMoveToTime(id, minutesToHM(min));
  };

  const empty = $derived(tasks.length === 0);
</script>

<div class="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-line">
  <!-- 农历与法定节假日：日视图只盯一天，信息铺开说清楚。 -->
  {#if dayInfo}
    <div
      class="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 border-b border-line bg-surface-2/40 px-3 py-1.5 text-[0.71875rem]"
    >
      <span class="whitespace-nowrap text-ink-2">{dayInfo.lunarFull}</span>
      {#if dayInfo.solarTerm && !dayInfo.holiday.startsWith(dayInfo.solarTerm)}
        <span class="whitespace-nowrap text-ink-3">{dayInfo.solarTerm}</span>
      {/if}
      {#if dayInfo.festival}
        <span class="whitespace-nowrap text-holiday">{dayInfo.festival}</span>
      {:else if dayInfo.holiday}
        <span class="whitespace-nowrap text-holiday">{dayInfo.holiday}</span>
      {/if}
      {#if dayInfo.kind === 'workday'}
        <span class="shrink-0 rounded-[3px] bg-surface-3 px-1 text-[0.625rem] text-ink-3">
          调休上班
        </span>
      {:else if dayInfo.isHoliday}
        <span class="shrink-0 rounded-[3px] bg-holiday/12 px-1 text-[0.625rem] text-holiday">
          放假
        </span>
      {:else if dayInfo.holidaySpan}
        <span class="whitespace-nowrap text-ink-3">{dayInfo.holidaySpan}假期</span>
      {/if}
      <span class="ml-auto whitespace-nowrap text-ink-3">
        {dayInfo.zodiac}年 · {dayInfo.ganZhi}{dayInfo.estimated ? ' · 调休安排待公布' : ''}
      </span>
    </div>
  {/if}

  <!-- 全天区：无时刻的任务；把时间轴上的块拖回这里可撤销时刻。 -->
  <!-- 全天区是拖放落点（把时间轴任务拖回来撤销时刻），仅指针可达 -->
  <div
    role="presentation"
    ondragover={(e) => {
      if (!e.dataTransfer?.types.includes(DRAG_MIME)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
    }}
    ondrop={(e) => {
      e.preventDefault();
      dragTime = null;
      const id = Number(e.dataTransfer?.getData(DRAG_MIME));
      // 落到「全天」区即撤销时刻，任务仍留在这一天。
      if (id) void onMoveToTime(id, null);
    }}
    class="flex items-start gap-2 border-b border-line bg-surface-2/60 px-3 py-1.5"
    data-day-allday
  >
    <span class="mt-0.5 shrink-0 text-[0.6875rem] text-ink-3">全天</span>
    <div class="flex flex-1 flex-wrap items-center gap-1.5">
      {#if allDay.length === 0}
        <span class="text-[0.71875rem] text-ink-3">
          无排定时刻的事项，拖到下方时间轴即可定下时刻
        </span>
      {:else}
        {#each allDay as t (t.id)}
          <button
            type="button"
            draggable="true"
            ondragstart={(e) => {
              e.dataTransfer?.setData(DRAG_MIME, String(t.id));
              if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
            }}
            onclick={() => onOpen(t)}
            class={cx(
              'max-w-[220px] cursor-grab truncate rounded-md border px-2 py-0.5 text-[0.71875rem] transition-colors',
              t.status === 'done'
                ? 'border-line bg-surface text-ink-3 line-through'
                : 'border-line bg-surface text-ink hover:border-seal/35 hover:text-seal'
            )}
            title={t.title}
          >
            {t.title}
          </button>
        {/each}
      {/if}
    </div>
  </div>

  <!-- 时间轴 -->
  <div bind:this={scrollerEl} class="relative flex-1 overflow-y-auto">
    {#if empty}
      <div
        class="pointer-events-none absolute inset-x-0 top-24 z-10 text-center text-[0.75rem] text-ink-3"
      >
        这一天还是空白 —— 点时间轴的任意位置即可落下一件事
      </div>
    {/if}

    <div class="relative" style="height: {yOf(DAY_MINUTES)}px">
      <!-- 左侧整点刻度 -->
      {#each HOURS as h (h)}
        <span
          class="absolute -mt-1.5 w-[52px] pr-2.5 text-right text-[0.6875rem] text-ink-3 tabular-nums"
          style="top: {yOf(h * 60)}px; left: 0"
        >
          {pad2(h)}:00
        </span>
      {/each}

      <!-- 排布区 -->
      <!-- 排布区：点击新建、拖放定时刻，都是指针手势表面 -->
      <div
        role="presentation"
        onclick={onSurfaceClick}
        ondragover={onSurfaceDragOver}
        ondragleave={(e) => {
          if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null))
            dragTime = null;
        }}
        ondrop={onSurfaceDrop}
        data-day-axis
        class="absolute inset-y-0 right-0 left-[52px] border-l border-line"
      >
        {#each HOURS as h (h)}
          <div class="absolute right-0 left-0 h-px bg-line/70" style="top: {yOf(h * 60)}px"></div>
        {/each}
        <!-- 半点浅线，便于对齐 -->
        {#each HOURS as h (h)}
          <div
            class="absolute right-0 left-0 h-px bg-line/35"
            style="top: {yOf(h * 60 + 30)}px"
          ></div>
        {/each}

        <!-- 当前时刻 -->
        {#if day === today}
          <!-- pointer-events-none：这是一条纯装饰线，但它 z-20 压在任务块之上，
               不关掉指针事件的话，拖到它所在那一小时的任务会怎么拖都拖不动 ——
               而「现在几点」这个时间每分钟都在变，用户说不清自己为什么有时能拖有时不能。
               同文件上方的空态提示就是关了的（见 pointer-events-none）。 -->
          <div
            class="pointer-events-none absolute right-0 left-0 z-20 flex items-center"
            style="top: {yOf(nowMin)}px"
          >
            <span class="h-1.5 w-1.5 shrink-0 rounded-full bg-seal"></span>
            <div class="h-px flex-1 bg-seal/70"></div>
            <span class="shrink-0 px-1 text-[0.625rem] text-seal tabular-nums">
              {minutesToHM(nowMin)}
            </span>
          </div>
        {/if}

        <!-- 拖拽落点指示 -->
        {#if dragTime}
          <div class="absolute right-0 left-0 z-30" style="top: {yOf(toMinutes(dragTime))}px">
            <div class="flex items-center gap-1">
              <span class="rounded-sm bg-seal px-1 text-[0.625rem] text-seal-contrast tabular-nums">
                {dragTime}
              </span>
              <div class="h-px flex-1 bg-seal"></div>
            </div>
          </div>
        {/if}

        <!-- 任务块 -->
        {#each placed as p (p.task.id)}
          <button
            type="button"
            draggable="true"
            data-day-block={p.task.id}
            ondragstart={(e) => {
              e.stopPropagation();
              e.dataTransfer?.setData(DRAG_MIME, String(p.task.id));
              if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
            }}
            onclick={(e) => {
              e.stopPropagation();
              onOpen(p.task);
            }}
            style="top: {yOf(p.start) + 1}px; height: {Math.max(BLOCK_MIN_H, yOf(p.end - p.start)) -
              2}px; left: calc({(p.lane / p.lanes) * 100}% + 4px); width: calc({100 /
              p.lanes}% - 8px)"
            class={cx(
              'absolute z-10 cursor-grab overflow-hidden rounded-lg border px-2 py-1 text-left transition-colors',
              p.task.status === 'done'
                ? 'border-line bg-surface-2/70 text-ink-3 line-through'
                : p.task.priority === 3
                  ? 'border-p-high/40 bg-p-high/10 text-ink hover:bg-p-high/16'
                  : p.task.priority === 2
                    ? 'border-p-mid/40 bg-p-mid/10 text-ink hover:bg-p-mid/16'
                    : 'border-seal/30 bg-seal/8 text-ink hover:bg-seal/14'
            )}
            title="{p.task.title} · {minutesToHM(p.start)}–{minutesToHM(p.end)}"
          >
            <span class="flex items-center gap-1">
              <PriorityFlag priority={p.task.priority} size={10} />
              <span class="truncate text-[0.75rem] font-medium">{p.task.title}</span>
              {#if p.task.repeatRule}
                <IconRepeat size={10} class="ml-auto shrink-0 text-ink-3" />
              {/if}
            </span>
            <span class="block truncate text-[0.65625rem] text-ink-3 tabular-nums">
              {minutesToHM(p.start)} – {minutesToHM(p.end)}{p.task.endTime
                ? ''
                : p.task.estimateMinutes > 0
                  ? `（预计 ${p.task.estimateMinutes} 分）`
                  : '（默认 45 分）'}
            </span>
          </button>
        {/each}

        <!-- 就地点建 -->
        {#if isTimeStr(adding)}
          <form
            onsubmit={(e) => {
              e.preventDefault();
              onCreateAt(adding);
            }}
            style="top: {yOf(toMinutes(adding)) + 1}px"
            data-day-add={adding}
            class="absolute right-2 left-1 z-40 flex items-center gap-1 rounded-lg border border-seal/50 bg-surface px-2 py-1 shadow-sm"
          >
            <span class="shrink-0 text-[0.6875rem] text-seal tabular-nums">{adding}</span>
            <input
              bind:this={addInputEl}
              oncompositionstart={ime.start}
              oncompositionend={ime.end}
              value={draft}
              oninput={(e) => setDraft((e.currentTarget as HTMLInputElement).value)}
              onkeydown={(e) => !ime.isComposing(e) && e.key === 'Escape' && setAdding(null)}
              onblur={() => !draft.trim() && setAdding(null)}
              placeholder="标题，回车即存"
              class="min-w-0 flex-1 bg-transparent text-[0.75rem] outline-none placeholder:text-ink-3"
            />
            <IconButton
              icon={IconX}
              label="取消新建"
              size={12}
              onclick={() => setAdding(null)}
              class="shrink-0"
            />
          </form>
        {/if}
      </div>
    </div>
  </div>

  <!-- 底部提示：拖回全天区可撤销时刻 -->
  <div
    class="flex items-center gap-2 border-t border-line bg-surface-2/40 px-3 py-1.5 text-[0.71875rem] text-ink-3"
  >
    <IconClock size={12} />共 {placed.length} 项排定时刻、{allDay.length}
    项全天；把块拖到顶部「全天」区可去掉时刻。
  </div>
</div>
