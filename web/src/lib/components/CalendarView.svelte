<script lang="ts">
  /**
   * 日历视图自持数据：它需要的是「一段时间范围内的全部任务」，与侧边栏选择无关。
   */
  import { api } from '../../api/client';
  import { addDays, addMonths, fullDate, monthMatrix, todayStr, weekDays } from '../../lib/date';
  import { calendarInfo, officialYearsLoaded } from '../../lib/calendar.svelte';
  import { applyFilter, type TaskFilter } from '../../lib/filter';
  import { parseQuickAdd } from '../../lib/nlp';
  import { useStore } from '../../store/AppStore.svelte';
  import { SvelteMap } from 'svelte/reactivity';
  import type { Task } from '../../types';
  import { IconChevronLeft, IconChevronRight } from './icons';
  import { DRAG_MIME } from './TaskViews';
  import { IconButton, cx } from './ui';
  import DayView from './CalendarView/DayView.svelte';
  import MonthGrid from './CalendarView/MonthGrid.svelte';
  import WeekGrid from './CalendarView/WeekGrid.svelte';
  import { dateRange, type Mode } from './CalendarView/shared';

  let {
    onOpen,
    filter
  }: {
    onOpen: (t: Task) => void;
    filter: TaskFilter;
  } = $props();

  const store = useStore();
  let mode = $state<Mode>('month');
  let anchor = $state(todayStr());
  let items = $state<Task[]>([]);
  let loading = $state(false);
  let dropDay = $state<string | null>(null);
  let adding = $state<string | null>(null);
  let draft = $state('');
  let weekStart = $state<0 | 1>(1);

  const range = $derived.by(() => {
    // 日视图只关心当天，范围收窄到一天能显著减少拉取量。
    if (mode === 'day') return { from: anchor, to: anchor };
    if (mode === 'week') {
      const days = weekDays(anchor, weekStart);
      return { from: days[0], to: days[6] };
    }
    const weeks = monthMatrix(
      Number(anchor.slice(0, 4)),
      Number(anchor.slice(5, 7)) - 1,
      weekStart
    );
    return { from: weeks[0][0], to: weeks[5][6] };
  });

  $effect(() => {
    const from = range.from;
    const to = range.to;
    void store.version;
    let alive = true;
    loading = true;
    api
      .listTasks({ from, to })
      .then((r) => {
        if (alive) items = r.tasks;
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) loading = false;
      });
    return () => {
      alive = false;
    };
  });

  const visible = $derived(applyFilter(items, filter));

  // 农历与法定节假日：按当前可见区间整段取回，翻月时只多打一个接口。
  const calDays = $derived(dateRange(range.from, range.to));
  const cal = $derived(calendarInfo(calDays));

  const byDay = $derived.by(() => {
    const map = new SvelteMap<string, Task[]>();
    for (const t of visible) {
      if (!t.dueDate) continue;
      const arr = map.get(t.dueDate);
      if (arr) arr.push(t);
      else map.set(t.dueDate, [t]);
    }
    for (const arr of map.values()) {
      arr.sort(
        (a, b) =>
          (a.dueTime ?? '99:99').localeCompare(b.dueTime ?? '99:99') || b.priority - a.priority
      );
    }
    return map;
  });

  const noDate = $derived(visible.filter((t) => !t.dueDate && t.status !== 'done'));

  const onDrop = async (e: DragEvent, day: string) => {
    e.preventDefault();
    dropDay = null;
    const raw = e.dataTransfer?.getData(DRAG_MIME);
    const id = Number(raw);
    if (!id) return;
    await store.moveTask(id, { dueDate: day });
  };

  /**
   * 就地新建任务。
   *
   * 复用列表视图的快速添加解析：此前这里直接把输入当标题，
   * `#标签` / `!高` / `@9:00` 会原样写进标题，与顶部输入框的行为不一致。
   * 日期以格子（或时间轴）为准，标题里写的日期不覆盖它。
   */
  const submitDraft = async (base: { dueDate: string; dueTime?: string }) => {
    const raw = draft.trim();
    if (!raw) {
      draft = '';
      adding = null;
      return;
    }
    const parsed = parseQuickAdd(raw, {
      lists: store.lists.map((l) => ({ id: l.id, name: l.name }))
    });
    const title = parsed.title.trim();
    if (!title) {
      draft = '';
      adding = null;
      return;
    }
    let tagIds: number[] | undefined;
    if (parsed.tagNames.length) {
      const created = await store.ensureTags(parsed.tagNames);
      if (created === null) return; // 标签没建成：保留输入，错误已 toast
      tagIds = created.map((t) => t.id);
    }
    // 走 store 而不是直调 api：version 依赖会自动重拉本视图，
    // 清单/智能视图的对账也一并生效；失败时保留输入（store 已 toast）。
    const t = await store.createTask({
      title,
      dueDate: base.dueDate,
      ...(base.dueTime ? { dueTime: base.dueTime } : {}),
      ...(!base.dueTime && parsed.dueTime ? { dueTime: parsed.dueTime } : {}),
      ...(parsed.repeatRule ? { repeatRule: parsed.repeatRule } : {}),
      ...(parsed.priority !== null ? { priority: parsed.priority } : {}),
      ...(parsed.important !== null ? { important: parsed.important } : {}),
      ...(parsed.urgent !== null ? { urgent: parsed.urgent } : {}),
      ...(parsed.listId !== null ? { listId: parsed.listId } : {}),
      ...(tagIds ? { tagIds } : {})
    });
    if (!t) return;
    draft = '';
    adding = null;
  };

  const quickCreate = (day: string) => submitDraft({ dueDate: day });

  /** 日视图：在某时刻落一件新任务。 */
  const createAt = (time: string) => submitDraft({ dueDate: anchor, dueTime: time });

  /** 日视图：把任务拖到某个时刻，只改时间不动日期；传 null 表示退回「全天」。 */
  const moveToTime = async (id: number, time: string | null) => {
    await store.moveTask(id, { dueDate: anchor, dueTime: time });
  };

  const label = $derived(
    mode === 'month'
      ? `${anchor.slice(0, 4)} 年 ${Number(anchor.slice(5, 7))} 月`
      : mode === 'day'
        ? fullDate(anchor)
        : `${range.from} ~ ${range.to}`
  );

  const shift = (dir: number) => {
    if (mode === 'month') anchor = addMonths(anchor, dir);
    else if (mode === 'day') anchor = addDays(anchor, dir);
    else anchor = addDays(anchor, dir * 7);
  };

  const today = todayStr();
</script>

<div class="flex h-full flex-col">
  <!-- 工具条：窄屏允许折行（粒度切换/周起始落到第二行），各段禁止内部逐字折行 -->
  <div class="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5 md:px-5">
    <div class="flex shrink-0 items-center gap-0.5">
      <IconButton icon={IconChevronLeft} label="上一段" onclick={() => shift(-1)} />
      <button
        type="button"
        onclick={() => (anchor = todayStr())}
        class="rounded-lg border border-line px-2.5 py-1 text-[0.78125rem] whitespace-nowrap text-ink-2 transition-colors hover:bg-surface-2"
      >
        回到今天
      </button>
      <IconButton icon={IconChevronRight} label="下一段" onclick={() => shift(1)} />
    </div>
    <h2 class="brand-serif ml-1 text-[0.9375rem] font-semibold whitespace-nowrap text-ink">
      {label}
    </h2>
    {#if loading}<span class="text-[0.71875rem] text-ink-3">载入中…</span>{/if}
    <div class="ml-auto flex items-center gap-2">
      <span
        class="hidden text-[0.71875rem] whitespace-nowrap text-ink-3 sm:block"
        title="日历加载的是全部清单的任务，不跟随侧栏的清单/标签选择；顶部搜索与筛选器仍然生效"
      >
        · 全部任务
      </span>
      <span class="hidden text-[0.71875rem] text-ink-3 lg:block">
        {mode === 'day' ? '拖动任务到时间轴即可改时间，点空白处新建' : '拖动任务卡片可直接改期'}
      </span>
      {#if [...cal.values()].some((d) => d.estimated)}
        <span
          class="hidden text-[0.71875rem] whitespace-nowrap text-ink-3 lg:block"
          title="该年的放假调休安排国务院尚未公布，日历只标注《放假办法》规定的法定假日（已确定：{officialYearsLoaded().join(
            '、'
          ) || '暂无'}）"
        >
          · 含推算节假日（调休待公布）
        </span>
      {/if}
      <div
        role="group"
        aria-label="日历粒度"
        class="flex shrink-0 rounded-lg border border-line p-0.5"
      >
        {#each ['day', 'week', 'month'] as m (m)}
          <button
            type="button"
            data-cal-mode={m}
            aria-pressed={mode === m}
            onclick={() => {
              mode = m as Mode;
              // adding 在月/周视图存的是日期，在日视图存的是时刻，切模式必须清掉。
              adding = null;
              draft = '';
            }}
            class={cx(
              'shrink-0 rounded-md px-2.5 py-1 text-[0.78125rem] whitespace-nowrap transition-colors',
              mode === m ? 'bg-seal/12 font-medium text-seal' : 'text-ink-2 hover:text-ink'
            )}
          >
            {m === 'month' ? '月' : m === 'week' ? '周' : '日'}
          </button>
        {/each}
      </div>
      {#if mode !== 'day'}
        <button
          type="button"
          onclick={() => (weekStart = weekStart === 1 ? 0 : 1)}
          class="rounded-lg border border-line px-2.5 py-1 text-[0.75rem] whitespace-nowrap text-ink-2 transition-colors hover:bg-surface-2"
          title="切换每周起始日"
        >
          周始：{weekStart === 1 ? '周一' : '周日'}
        </button>
      {/if}
    </div>
  </div>

  <!-- 无日期抽屉 -->
  {#if noDate.length > 0}
    <div
      class="flex items-center gap-2 overflow-x-auto border-b border-line bg-surface-2/50 px-5 py-2"
    >
      <span class="shrink-0 text-[0.71875rem] text-ink-3">
        <!-- 只列前 12 项，从前不说明，用户会以为未排期只有这些 -->
        未排期 {noDate.length} 项{noDate.length > 12 ? '（此处只列前 12 项）' : ''}
        ，可直接拖到日历上：
      </span>
      {#each noDate.slice(0, 12) as t (t.id)}
        <button
          type="button"
          draggable="true"
          ondragstart={(e) => {
            e.dataTransfer?.setData(DRAG_MIME, String(t.id));
            if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
          }}
          onclick={() => onOpen(t)}
          class="shrink-0 cursor-grab rounded-lg border border-line bg-surface px-2 py-0.5 text-[0.75rem] text-ink-2 transition-colors hover:border-seal/40 hover:text-seal"
        >
          {t.title}
        </button>
      {/each}
    </div>
  {/if}

  <!-- 主体：窄屏压缩左右留白，把横向空间让给 7 列格子里的农历标签 -->
  <div class="flex-1 overflow-auto px-2 py-3 md:px-5">
    {#if mode === 'month'}
      <MonthGrid
        {anchor}
        {weekStart}
        {byDay}
        {cal}
        {today}
        {dropDay}
        setDropDay={(d) => (dropDay = d)}
        {onDrop}
        {onOpen}
        {adding}
        setAdding={(d) => (adding = d)}
        {draft}
        setDraft={(v) => (draft = v)}
        onQuickCreate={quickCreate}
      />
    {:else if mode === 'week'}
      <WeekGrid
        {anchor}
        {weekStart}
        {byDay}
        {cal}
        {today}
        {dropDay}
        setDropDay={(d) => (dropDay = d)}
        {onDrop}
        {onOpen}
        {adding}
        setAdding={(d) => (adding = d)}
        {draft}
        setDraft={(v) => (draft = v)}
        onQuickCreate={quickCreate}
      />
    {:else}
      <DayView
        day={anchor}
        dayInfo={cal.get(anchor)}
        {today}
        tasks={byDay.get(anchor) ?? []}
        {onOpen}
        onMoveToTime={moveToTime}
        onCreateAt={createAt}
        {adding}
        setAdding={(v) => (adding = v)}
        {draft}
        setDraft={(v) => (draft = v)}
        onDropDay={onDrop}
      />
    {/if}
  </div>
</div>
