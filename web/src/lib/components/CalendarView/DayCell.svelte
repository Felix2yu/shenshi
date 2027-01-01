<script lang="ts">
  import { dayDiff } from '../../../lib/date';
  import { describeDay, labelClass, workMark } from '../../../lib/calendar.svelte';
  import { createIMEGuard } from '../../../lib/ime';
  import type { CalendarDayInfo, Task } from '../../../types';
  import { IconPlus, IconRepeat, IconX } from '../icons';
  import { PriorityFlag, DRAG_MIME } from '../TaskViews';
  import { IconButton, cx } from '../ui';

  let {
    day,
    tasks,
    today,
    isCurrentMonth,
    dayInfo,
    dropDay,
    setDropDay,
    onDrop,
    onOpen,
    adding,
    setAdding,
    draft,
    setDraft,
    onQuickCreate,
    compact
  }: {
    day: string;
    tasks: Task[];
    today: string;
    isCurrentMonth: boolean;
    dayInfo?: CalendarDayInfo;
    dropDay: string | null;
    setDropDay: (d: string | null) => void;
    onDrop: (e: DragEvent, day: string) => void;
    onOpen: (t: Task) => void;
    adding: string | null;
    setAdding: (d: string | null) => void;
    draft: string;
    setDraft: (v: string) => void;
    onQuickCreate: (day: string) => void;
    compact?: boolean;
  } = $props();

  const ime = createIMEGuard();
  const isToday = $derived(day === today);
  const overdue = $derived(dayDiff(day, today) < 0);
  // 展开后显示当天全部任务。此前「还有 N 项」点下去打开的是第一个**被折叠**的任务，
  // 文案承诺"展开"、行为却是打开某一项，属于文不对题。
  let showAll = $state(false);
  // 格内联新建输入：挂载即聚焦（原 autofocus，改为编程式聚焦）
  let addInputEl = $state<HTMLInputElement | null>(null);
  $effect(() => {
    addInputEl?.focus();
  });
  const cap = $derived(compact ? 6 : 3);
  const visible = $derived(showAll ? tasks : tasks.slice(0, cap));
  const rest = $derived(tasks.length - visible.length);
  const calText = $derived(describeDay(dayInfo));
</script>

<!-- 读屏浏览日期格时先报「几月几日、农历几何、有几件事」，否则一串裸数字无从辨识 -->
<div
  role="group"
  aria-label="{Number(day.slice(5, 7))} 月 {Number(day.slice(8, 10))} 日{calText
    ? `，${calText}`
    : ''}，{tasks.length} 项任务"
  title={calText || undefined}
  ondragover={(e) => {
    e.preventDefault();
    // dragover 高频触发，只在进入新的日期格时才更新高亮
    if (dropDay !== day) setDropDay(day);
  }}
  ondragleave={() => setDropDay(null)}
  ondrop={(e) => void onDrop(e, day)}
  class={cx(
    'group/day relative flex min-h-[92px] flex-col gap-1 border-r border-b border-line p-1 transition-colors md:p-1.5',
    isCurrentMonth ? 'bg-surface' : 'bg-surface-2/40',
    dropDay === day && 'drop-target'
  )}
>
  <!-- 日期数字 + 农历/节气/节假日同处一行：
       桌面档：日期数字 → 农历(flex-1 截断) → 休/班角标 → 逾期；
       窄屏档：隐藏休/班角标与逾期，日期数字染朱砂表达放假，农历常驻。 -->
  <div class="flex min-w-0 items-center gap-0 overflow-hidden md:gap-1">
    <span
      class={cx(
        'grid shrink-0 place-items-center rounded-full text-[0.6875rem] tabular-nums md:text-[0.71875rem]',
        // 日期数字盒：今天用正方圆形；窄屏圆标略小于常规盒（h-4 w-4），
        // 其余日期盒压到 min-w-[0.8125rem]、零内边距，把横向空间尽量让给农历
        isToday ? 'h-4 w-4 md:h-5 md:w-5' : 'h-5 min-w-[0.8125rem] px-0 md:min-w-5 md:px-1',
        // 配色优先级：今天（朱印底）> 逾期（红）> 放假（窄屏朱砂，桌面仍由角标表达）> 普通
        isToday
          ? 'bg-seal font-semibold text-seal-contrast'
          : overdue
            ? 'text-p-high'
            : workMark(dayInfo) === '休'
              ? isCurrentMonth
                ? 'text-holiday lg:text-ink-2'
                : 'text-holiday lg:text-ink-3'
              : isCurrentMonth
                ? 'text-ink-2'
                : 'text-ink-3'
      )}
    >
      {Number(day.slice(8, 10))}
    </span>
    <!-- 农历/节气/节假日：窄屏也常驻显示（约 2 汉字，更长截「中秋」），
         原「休/班」角标让出的横向空间腾给它；角标只在桌面档保留。 -->
    {#if dayInfo}
      <span
        class={cx(
          'min-w-0 flex-1 truncate text-[0.5rem] leading-tight md:text-[0.625rem]',
          labelClass(dayInfo),
          !isCurrentMonth && 'opacity-60'
        )}
      >
        {dayInfo.label}
      </span>
    {/if}
    <!-- 休/班：窄屏隐藏，放假信息改由日期数字朱砂配色表达；周末本就不挂。 -->
    {#if workMark(dayInfo) === '休'}
      <span
        class="hidden shrink-0 rounded-[3px] bg-holiday/12 px-[3px] text-[0.5625rem] leading-tight text-holiday lg:inline"
      >
        休
      </span>
    {:else if workMark(dayInfo) === '班'}
      <span
        class="hidden shrink-0 rounded-[3px] bg-surface-3 px-[3px] text-[0.5625rem] leading-tight text-ink-3 lg:inline"
      >
        班
      </span>
    {/if}
    <!-- 「逾期」在窄格子里最该让位：日期数字本身就是红色，文字是冗余的。
         桌面档格子够宽才补上这行说明。 -->
    {#if overdue && tasks.some((t) => t.status !== 'done')}
      <span class="hidden shrink-0 text-[0.59375rem] text-p-high lg:inline">逾期</span>
    {/if}
  </div>

  <!-- 新建按钮浮在格子右上角（absolute，不在流内）：
       它平时 opacity-0，移动端又点不出 hover，若占 36px 横向空间会把农历挤没。 -->
  <IconButton
    icon={IconPlus}
    label="在 {day} 添加任务"
    size={12}
    aria-expanded={adding === day}
    onclick={() => setAdding(adding === day ? null : day)}
    class="absolute top-1.5 right-1.5 opacity-0 transition-opacity group-hover/day:opacity-100"
  />

  {#each visible as t (t.id)}
    <button
      type="button"
      draggable="true"
      ondragstart={(e) => {
        e.dataTransfer?.setData(DRAG_MIME, String(t.id));
        if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
      }}
      onclick={() => onOpen(t)}
      class={cx(
        'flex w-full cursor-grab items-center gap-1 truncate rounded-md border px-1.5 py-0.5 text-left text-[0.71875rem] transition-colors',
        t.status === 'done'
          ? 'border-line bg-surface-2/60 text-ink-3 line-through'
          : t.priority === 3
            ? 'border-p-high/30 bg-p-high/8 text-ink hover:bg-p-high/14'
            : t.priority === 2
              ? 'border-p-mid/30 bg-p-mid/8 text-ink hover:bg-p-mid/14'
              : 'border-line bg-surface-2/70 text-ink hover:border-seal/35 hover:bg-seal/8'
      )}
      title="{t.title}{t.dueTime ? ` · ${t.dueTime}` : ''}"
    >
      {#if t.dueTime}
        <span class="shrink-0 text-ink-3 tabular-nums">{t.dueTime.slice(0, 5)}</span>
      {/if}
      <PriorityFlag priority={t.priority} size={10} />
      <span class="truncate">{t.title}</span>
      {#if t.repeatRule}<IconRepeat size={10} class="ml-auto shrink-0 text-ink-3" />{/if}
    </button>
  {/each}

  {#if rest > 0}
    <button
      type="button"
      onclick={() => (showAll = true)}
      title="展开当天全部任务"
      class="px-1 text-left text-[0.65625rem] text-ink-3 hover:text-seal"
    >
      还有 {rest} 项
    </button>
  {:else if showAll && tasks.length > cap}
    <button
      type="button"
      onclick={() => (showAll = false)}
      class="px-1 text-left text-[0.65625rem] text-ink-3 hover:text-seal"
    >
      收起
    </button>
  {/if}

  {#if adding === day}
    <form
      onsubmit={(e) => {
        e.preventDefault();
        onQuickCreate(day);
      }}
      class="mt-auto flex items-center gap-1 rounded-md border border-seal/40 bg-surface px-1 py-0.5"
    >
      <input
        bind:this={addInputEl}
        oncompositionstart={ime.start}
        oncompositionend={ime.end}
        value={draft}
        oninput={(e) => setDraft((e.currentTarget as HTMLInputElement).value)}
        onkeydown={(e) => {
          // 输入法选词的 Enter 属于组合过程，阻止默认提交，否则会提前建任务。
          if (ime.isComposing(e)) e.preventDefault();
        }}
        onblur={() => !draft.trim() && setAdding(null)}
        placeholder="标题，回车即存"
        class="min-w-0 flex-1 bg-transparent text-[0.71875rem] outline-none placeholder:text-ink-3"
      />
      <IconButton
        icon={IconX}
        label="取消新建"
        size={11}
        onclick={() => setAdding(null)}
        class="shrink-0"
      />
    </form>
  {/if}
</div>
