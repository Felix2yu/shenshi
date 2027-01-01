<script lang="ts">
  /**
   * 习惯打卡：以「日」为单位的长期坚持。
   * 上半是今日待办，下半是 12/26 周的热力图——点格子即可补记或撤销某一天。
   */
  import { api } from '../../api/client';
  import { addDays, todayStr, weekday, weekdayName } from '../../lib/date';
  import { useStore } from '../../store/AppStore.svelte';
  import { SvelteMap, SvelteSet } from 'svelte/reactivity';
  import type { Habit, HabitBoard, HabitLog, HabitStat } from '../../types';
  import { IconPlus } from './icons';
  import { Button, EmptyState, Modal, cx } from './ui';
  import HabitForm from './HabitsView/HabitForm.svelte';
  import HabitRow from './HabitsView/HabitRow.svelte';
  import HeatCell from './HabitsView/HeatCell.svelte';
  import {
    CELL,
    CELL_GAP,
    DEFAULT_WEEKS,
    NAME_COL,
    RANGES,
    draftOf,
    emptyDraft,
    queueCheckIn,
    type HabitDraft
  } from './HabitsView/shared';

  const store = useStore();
  let weeks = $state(DEFAULT_WEEKS);
  let board = $state<HabitBoard | null>(null);
  let loading = $state(true);
  let reload = $state(0);
  let draft = $state<HabitDraft | null>(null);
  let menuFor = $state<number | null>(null);
  let busy = $state<number | null>(null);
  let showArchived = $state(false);

  const weekStart = $derived((store.settings.weekStart === '0' ? 0 : 1) as 0 | 1);

  // 热力图按周对齐：最后一列是本周，往前推 weeks 列。
  const grid = $derived.by(() => {
    const t = todayStr();
    const end = addDays(t, 6 - ((weekday(t) - weekStart + 7) % 7));
    const start = addDays(end, -(weeks * 7 - 1));
    const cells: string[] = [];
    for (let i = 0; i < weeks * 7; i++) cells.push(addDays(start, i));
    // 每列的最后一天，用来判断该列的月份（月份只在换月那一列标一次）
    const labels = Array.from({ length: weeks }, (_, w) => cells[w * 7 + 6]);
    return { start, end, cells, labels };
  });

  $effect(() => {
    const from = grid.start;
    const to = grid.end;
    const show = showArchived;
    void reload;
    let alive = true;
    loading = true;
    api
      .listHabits({
        from,
        to,
        includeArchived: show ? '1' : undefined
      })
      .then((b) => {
        if (alive) board = b;
      })
      .catch(() => undefined)
      .finally(() => {
        if (alive) loading = false;
      });
    return () => {
      alive = false;
    };
  });

  const today = $derived(board?.today ?? todayStr());
  const habits = $derived(board?.habits ?? []);
  const stats = $derived.by(() => {
    const m = new SvelteMap<number, HabitStat>();
    for (const s of board?.stats ?? []) m.set(s.habitId, s);
    return m;
  });

  /** habitId|day → 打卡记录，供热力图渲染。 */
  const logIndex = $derived.by(() => {
    const m = new SvelteMap<string, HabitLog>();
    for (const l of board?.logs ?? []) m.set(`${l.habitId}|${l.day}`, l);
    return m;
  });

  const summary = $derived.by(() => {
    // 汇总只算未归档：归档是「收起来」，不该再占用今日分母与达标率。
    const active = new Set((board?.habits ?? []).filter((h) => !h.archived).map((h) => h.id));
    const list = (board?.stats ?? []).filter((s) => active.has(s.habitId));
    const done = list.reduce((n, s) => n + s.done, 0);
    const due = list.reduce((n, s) => n + s.due, 0);
    return {
      done,
      due,
      rate: due ? done / due : 0,
      hit: list.filter((s) => s.today).length,
      active: active.size
    };
  });

  const refresh = () => {
    reload += 1;
  };

  /**
   * 离线时先把打卡结果落到本地 board，再入队。
   *
   * 打卡是移动端最高频的动作之一，也最常发生在没信号的地方（出门、路上一格）。
   * 之前这里直连服务端，离线就是一次「打卡失败」——用户只好先记在脑子里，
   * 而「事后凭记忆补打卡」几乎等于不补，习惯一旦断掉就很难接回来。
   */
  const applyLocalCheck = (habitId: number, day: string, count: number | null) => {
    const prev = board;
    if (!prev) return;
    const logs = prev.logs.filter((l) => !(l.habitId === habitId && l.day === day));
    if (count !== null && count > 0) {
      logs.push({
        id: -(Date.now() % 1e9),
        habitId,
        day,
        count,
        note: '',
        createdAt: new Date().toISOString()
      });
    }
    // 统计随打卡即时重算：热力格与达标率都从 stats 读，
    // 只改 logs 不改 stats 的话，格子亮了但数字没动。
    const nextStats = prev.stats.map((s) => {
      if (s.habitId !== habitId) return s;
      const delta =
        (count ?? 0) - (prev.logs.find((l) => l.habitId === habitId && l.day === day)?.count ?? 0);
      const done = Math.max(0, s.done + delta);
      return { ...s, done, todayAt: day === prev.today ? done : s.todayAt };
    });
    board = { ...prev, logs, stats: nextStats };
  };

  // 连点守卫：同一习惯的请求在途时忽略后续点击。
  // 否则"记一次"与"撤一次"两次请求会以不可预期的顺序落库，
  // 结果既不等于一次也不等于两次（对比 MorningPlan 的 acting Set 写法）。
  const inFlight = new SvelteSet<number>();

  const run = async (habit: Habit, fn: () => Promise<unknown>, failMsg: string) => {
    if (inFlight.has(habit.id)) return;
    inFlight.add(habit.id);
    busy = habit.id;
    try {
      await fn();
      refresh();
    } catch {
      store.toast(failMsg, 'error');
    } finally {
      inFlight.delete(habit.id);
      busy = null;
    }
  };

  /** 一键达标 / 撤销今日。目标多于一次时一次记满，避免连点。 */
  const toggleToday = (habit: Habit, stat: HabitStat | undefined) => {
    if (habit.archived) return;
    const undo = stat?.today === true;
    if (!store.online) {
      applyLocalCheck(habit.id, today, undo ? null : habit.target);
      void queueCheckIn(habit.id, today, undo).then(() => void store.refreshOfflineState());
      store.toast('已记录 · 联网后同步');
      return;
    }
    if (undo) {
      void run(habit, () => api.uncheckHabit(habit.id, today), '撤销失败');
      return;
    }
    void run(
      habit,
      () => api.checkHabit(habit.id, { day: today, count: habit.target }),
      '打卡失败'
    );
  };

  /** 分次记：目标为 N 次时一次一次累加。 */
  const bumpToday = (habit: Habit) => {
    if (habit.archived) return;
    if (!store.online) {
      const cur = logIndex.get(`${habit.id}|${today}`)?.count ?? 0;
      applyLocalCheck(habit.id, today, cur + 1);
      void queueCheckIn(habit.id, today, false).then(() => void store.refreshOfflineState());
      store.toast('已记录 · 联网后同步');
      return;
    }
    void run(habit, () => api.checkHabit(habit.id, { day: today }), '打卡失败');
  };

  /** 点热力格的某一天即补记或撤销那一天。 */
  const toggleDay = (habit: Habit, day: string) => {
    if (habit.archived || day > today) return;
    const met = (logIndex.get(`${habit.id}|${day}`)?.count ?? 0) >= habit.target;
    if (!store.online) {
      applyLocalCheck(habit.id, day, met ? null : habit.target);
      void queueCheckIn(habit.id, day, met).then(() => void store.refreshOfflineState());
      store.toast('已记录 · 联网后同步');
      return;
    }
    void run(
      habit,
      () =>
        met
          ? api.uncheckHabit(habit.id, day)
          : api.checkHabit(habit.id, { day, count: habit.target }),
      '更新失败'
    );
  };

  /**
   * 热力图的键盘导航。
   *
   * 配合 HeatCell 的 roving tabindex（每个习惯只有「今天」那一格可 Tab），
   * 在网格内用方向键移动：左右跨周、上下换星期。
   * 不这么做的话，26 周 × 7 天 = 182 个格子会变成 182 个 Tab 停靠点。
   */
  const moveInGrid = (e: KeyboardEvent, habitId: number) => {
    const attr = (e.target as HTMLElement).getAttribute('data-habit-cell');
    if (!attr) return;
    const index = grid.cells.indexOf(attr.split('|')[1]);
    if (index < 0) return;
    let next: number;
    if (e.key === 'ArrowLeft') next = index - 7;
    else if (e.key === 'ArrowRight') next = index + 7;
    else if (e.key === 'ArrowUp') next = index - 1;
    else if (e.key === 'ArrowDown') next = index + 1;
    else return;
    if (next < 0 || next >= grid.cells.length) return;
    e.preventDefault();
    const target = (e.currentTarget as HTMLElement).querySelector<HTMLElement>(
      `[data-habit-cell="${habitId}|${grid.cells[next]}"]`
    );
    target?.focus();
    target?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };

  const saveDraft = async () => {
    if (!draft) return;
    const name = draft.name.trim();
    if (!name) {
      store.toast('习惯名称不能为空', 'error');
      return;
    }
    const weekdays = [...new Set(draft.weekdays)].sort((a, b) => a - b).join(',');
    if (draft.cadence === 'weekly' && weekdays === '') {
      store.toast('按周重复至少选一天', 'error');
      return;
    }
    const body = {
      name,
      icon: draft.icon,
      color: draft.color,
      cadence: draft.cadence,
      // 每天重复时清空星期，避免残留旧值造成误会
      weekdays: draft.cadence === 'weekly' ? weekdays : '',
      target: Math.max(1, Math.min(99, Number(draft.target) || 1)),
      startDate: draft.startDate,
      note: draft.note
    };
    try {
      if (draft.id) await api.updateHabit(draft.id, body);
      else await api.createHabit(body);
      store.toast(draft.id ? '已保存' : `已立「${name}」`);
      draft = null;
      refresh();
    } catch {
      store.toast('保存失败', 'error');
    }
  };

  const remove = async (habit: Habit) => {
    menuFor = null;
    // 全站唯一还在用原生 confirm() 的地方：样式不可控、文案口径不一致，
    // 在 iframe / 部分浏览器里还会被直接拦掉。统一走应用内的确认框。
    const ok = await store.confirm({
      title: `删除习惯「${habit.name}」`,
      message: '打卡记录会一并删除，且不可恢复。',
      confirmText: '删除',
      danger: true
    });
    if (!ok) return;
    try {
      await api.deleteHabit(habit.id);
      store.toast('已删除');
      refresh();
    } catch {
      store.toast('删除失败', 'error');
    }
  };

  const archive = async (habit: Habit) => {
    menuFor = null;
    try {
      await api.updateHabit(habit.id, { archived: true });
      store.toast(`已归档「${habit.name}」，勾选「显示已归档」可找回`);
      refresh();
    } catch {
      store.toast('归档失败', 'error');
    }
  };

  const restore = async (habit: Habit) => {
    menuFor = null;
    try {
      await api.updateHabit(habit.id, { archived: false });
      store.toast(`已恢复「${habit.name}」`);
      refresh();
    } catch {
      store.toast('恢复失败', 'error');
    }
  };

  // 真空 = 服务端这次没给任何行（开关开着时归档行也在内，有行就该渲染列表）。
  const showEmpty = $derived(habits.length === 0 && !loading);
</script>

<div class="flex h-full flex-col">
  <!-- 工具条：标题由上层工具栏给出，这里只放区间与统计。 -->
  <div class="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2.5 md:px-5">
    {#if loading}<span class="text-[0.71875rem] text-ink-3">载入中…</span>{/if}
    <span class="text-[0.75rem] text-ink-3">
      今日已打卡 <span class="text-ink-2 tabular-nums">{summary.hit}</span> / {summary.active}{#if summary.due > 0}
        · {weeks} 周达标率
        <span class="text-ink-2 tabular-nums">{Math.round(summary.rate * 100)}%</span>{/if}
    </span>
    <div class="ml-auto flex items-center gap-2">
      <div class="flex rounded-lg border border-line p-0.5">
        {#each RANGES as r (r.weeks)}
          <button
            type="button"
            onclick={() => (weeks = r.weeks)}
            class={cx(
              'rounded-md px-2.5 py-1 text-[0.78125rem] transition-colors',
              weeks === r.weeks
                ? 'bg-seal/12 font-medium text-seal'
                : 'text-ink-2 hover:bg-surface-2'
            )}
          >
            {r.label}
          </button>
        {/each}
      </div>
      <button
        type="button"
        data-testid="toggle-archived-habits"
        onclick={() => (showArchived = !showArchived)}
        class={cx(
          'rounded-lg border px-2.5 py-1.5 text-[0.78125rem] transition-colors',
          showArchived
            ? 'border-seal/45 bg-seal/12 font-medium text-seal'
            : 'border-line text-ink-2 hover:text-ink'
        )}
      >
        {showArchived ? '隐藏已归档' : '显示已归档'}
      </button>
      <Button variant="primary" onclick={() => (draft = emptyDraft())}>
        <IconPlus size={14} />
        新建习惯
      </Button>
    </div>
  </div>

  <div class="flex-1 overflow-auto px-5 py-4">
    {#if showEmpty}
      <EmptyState
        text="习惯是日日不断的功夫，不必多，一件足矣。"
        source="《礼记·中庸》：致中和，天地位焉，万物育焉。"
        hint="立一件每天要做的小事，之后在这里打卡即可。"
      >
        {#snippet action()}
          <Button variant="primary" onclick={() => (draft = emptyDraft())}>立第一个习惯</Button>
        {/snippet}
      </EmptyState>
    {:else}
      <div class="mx-auto flex max-w-[900px] flex-col gap-6">
        <!-- 今日 -->
        <section>
          <div class="mb-2 flex items-center gap-2">
            <span class="text-[0.65625rem] font-semibold tracking-[0.14em] text-ink-3"> 今日 </span>
            <span class="text-[0.6875rem] text-ink-3">{weekdayName(today)}</span>
            <span class="ml-auto text-[0.6875rem] text-ink-3">右侧「+1」用于分次记录</span>
          </div>
          <div class="flex flex-col gap-1.5">
            {#each habits as h (h.id)}
              <HabitRow
                habit={h}
                stat={stats.get(h.id)}
                busy={busy === h.id}
                menuOpen={menuFor === h.id}
                onMenu={(open) => (menuFor = open ? h.id : null)}
                onToggle={() => toggleToday(h, stats.get(h.id))}
                onBump={() => bumpToday(h)}
                onEdit={() => {
                  menuFor = null;
                  draft = draftOf(h);
                }}
                onArchive={() => void archive(h)}
                onRestore={() => void restore(h)}
                onDelete={() => void remove(h)}
              />
            {/each}
          </div>
        </section>

        <!-- 热力图 -->
        <section>
          <div class="mb-2 flex items-center gap-2">
            <span class="text-[0.65625rem] font-semibold tracking-[0.14em] text-ink-3">
              坚持轨迹
            </span>
            <span class="text-[0.6875rem] text-ink-3 tabular-nums">
              {grid.start} 至 {grid.end}
            </span>
            <span class="ml-auto text-[0.6875rem] text-ink-3"> 点格子可补记或撤销那一天 </span>
          </div>
          <div class="overflow-x-auto pb-1">
            <div class="inline-flex flex-col rounded-xl border border-line bg-surface p-3">
              <!-- 月份刻度：与下方格子逐列对齐 -->
              <div
                class="mb-1 flex"
                style="padding-left: {NAME_COL + CELL_GAP}px; gap: {CELL_GAP}px"
              >
                {#each grid.labels as d, i (d)}
                  {const prev = $derived(i > 0 ? grid.labels[i - 1].slice(0, 7) : '')}
                  <span
                    class="shrink-0 text-[0.59375rem] whitespace-nowrap text-ink-3"
                    style="width: {CELL}px"
                  >
                    {prev !== d.slice(0, 7) ? `${Number(d.slice(5, 7))}月` : ''}
                  </span>
                {/each}
              </div>
              {#each habits as h (h.id)}
                <div
                  class={cx('flex items-center', h.archived && 'opacity-45')}
                  style="gap: {CELL_GAP}px"
                >
                  <span
                    class="shrink-0 truncate pr-2 text-right text-[0.71875rem] text-ink-2"
                    style="width: {NAME_COL}px"
                    title={h.archived ? `${h.name}（已归档）` : h.name}
                  >
                    {h.name}
                  </span>
                  <!-- 周为列、星期为行：cells 按「周优先」排列，配合 column 流向即可对齐 -->
                  <!-- 方向键在格子间移动焦点（roving tabindex），语义上就是一张网格 -->
                  <div
                    class="grid"
                    role="grid"
                    tabindex="-1"
                    onkeydown={(e) => moveInGrid(e, h.id)}
                    style="grid-template-rows: repeat(7, {CELL}px); grid-auto-flow: column; gap: {CELL_GAP}px"
                  >
                    {#each grid.cells as day (day)}
                      <HeatCell
                        habit={h}
                        {day}
                        {today}
                        count={logIndex.get(`${h.id}|${day}`)?.count ?? 0}
                        tabbable={day === today}
                        onClick={() => toggleDay(h, day)}
                      />
                    {/each}
                  </div>
                </div>
              {/each}
            </div>
          </div>
          <div class="mt-2 flex items-center gap-3 text-[0.65625rem] text-ink-3">
            <span class="flex items-center gap-1">
              <span class="h-[11px] w-[11px] rounded-[3px] bg-surface-2 ring-1 ring-line ring-inset"
              ></span>
              未达标
            </span>
            <span class="flex items-center gap-1">
              <span
                class="h-[11px] w-[11px] rounded-[3px]"
                style="background: color-mix(in oklab, var(--seal) 45%, transparent)"
              ></span>
              部分达成
            </span>
            <span class="flex items-center gap-1">
              <span class="h-[11px] w-[11px] rounded-[3px]" style="background: var(--seal)"></span>
              已达标
            </span>
            <span class="flex items-center gap-1">
              <span class="h-[11px] w-[11px] rounded-[3px] bg-surface-2/40"></span>
              非排期 / 未到
            </span>
          </div>
        </section>
      </div>
    {/if}
  </div>

  <!-- 新建 / 编辑 -->
  <Modal
    open={draft !== null}
    onClose={() => (draft = null)}
    title={draft?.id ? '编辑习惯' : '立一个习惯'}
    subtitle="慎始而敬终：先定下节奏与目标，再谈坚持。"
  >
    {#snippet footer()}
      <Button onclick={() => (draft = null)}>取消</Button>
      <Button variant="primary" onclick={() => void saveDraft()}>
        {draft?.id ? '保存' : '立下'}
      </Button>
    {/snippet}
    {#if draft}
      <HabitForm {draft} onChange={(d) => (draft = d)} />
    {/if}
  </Modal>
</div>
