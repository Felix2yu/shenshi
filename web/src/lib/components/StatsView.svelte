<script lang="ts">
  import type { Component } from 'svelte';

  import { api } from '../../api/client';
  import { todayStr } from '../../lib/date';
  import { QUOTES, reviewLine } from '../../lib/quotes';
  import { useStore } from '../../store/AppStore.svelte';
  import type { CountByKey, Review } from '../../types';
  import { IconBook, IconChart, IconRepeat, IconSparkle, IconTimer } from './icons';
  import type { IconProps } from './icons/types';
  import { ProgressRing, cx } from './ui';

  const RANGES = [
    { days: 14, label: '近 14 天' },
    { days: 30, label: '近 30 天' },
    { days: 90, label: '近 90 天' }
  ];

  const store = useStore();
  let days = $state(30);
  let reviews = $state<Review[]>([]);
  let focusTotal = $state(0);

  const stats = $derived(store.stats);
  const statsError = $derived(store.statsError);

  $effect(() => {
    void store.loadStats(days);
  });

  $effect(() => {
    void store.version;
    api
      .listReviews(12)
      .then((r) => (reviews = r.reviews))
      .catch(() => undefined);
    api
      .listFocus(200)
      .then((r) => (focusTotal = r.sessions.reduce((sum, s) => sum + s.minutes, 0)))
      .catch(() => undefined);
  });

  const chart = $derived.by(() => {
    if (!stats)
      return {
        rows: [] as { date: string; created: number; done: number; focus: number }[],
        max: 1
      };
    const rows = stats.trend.slice(-days);
    const max = Math.max(1, ...rows.map((r) => Math.max(r.created, r.done)));
    return { rows, max };
  });

  const todayDone = $derived(stats?.doneToday ?? 0);
  const openToday = $derived((stats?.dueToday ?? 0) - (stats?.dueTodayDone ?? 0));
  // 柱状图是纯视觉的，读屏读不到柱子高低 —— 这里算好概述给它当文本替代。
  const trendDone = $derived(chart.rows.reduce((n, r) => n + r.done, 0));
  const trendCreated = $derived(chart.rows.reduce((n, r) => n + r.created, 0));
  const trendPeak = $derived(
    chart.rows.reduce<{ date: string; done: number }>(
      (best, r) => (r.done > best.done ? { date: r.date, done: r.done } : best),
      { date: '', done: 0 }
    )
  );
</script>

{#snippet kpi(
  label: string,
  value: string | number,
  hint: string | undefined,
  tone: 'normal' | 'accent' | 'danger' = 'normal'
)}
  <div class="rounded-2xl border border-line bg-surface/60 px-3.5 py-3">
    <div class="text-[0.71875rem] tracking-wide text-ink-3">{label}</div>
    <div
      class={cx(
        'mt-0.5 text-[1.375rem] leading-8 font-semibold tabular-nums',
        tone === 'danger' ? 'text-p-high' : tone === 'accent' ? 'text-seal' : 'text-ink'
      )}
    >
      {value}
    </div>
    {#if hint}<div class="text-[0.71875rem] text-ink-3">{hint}</div>{/if}
  </div>
{/snippet}

{#snippet distribution(
  title: string,
  Icon: Component<IconProps>,
  rows: CountByKey[],
  emptyText: string
)}
  {const max = $derived(Math.max(1, ...rows.map((r) => r.count)))}
  <section class="rounded-2xl border border-line bg-surface/60 p-4">
    <header class="mb-3 flex items-center gap-2">
      <Icon size={14} class="text-ink-3" />
      <h3 class="text-[0.8125rem] font-medium text-ink">{title}</h3>
    </header>
    {#if rows.length === 0}
      <p class="py-4 text-[0.75rem] text-ink-3">{emptyText}</p>
    {:else}
      <ul class="space-y-2">
        {#each rows as r (r.key)}
          <li class="flex items-center gap-2.5">
            <span class="w-[76px] shrink-0 truncate text-[0.75rem] text-ink-2">
              {r.label}
            </span>
            <span class="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
              <span
                class="block h-full rounded-full bg-seal/70"
                style="width: {(r.count / max) * 100}%"
              ></span>
            </span>
            <span class="w-6 shrink-0 text-right text-[0.71875rem] text-ink-3 tabular-nums">
              {r.count}
            </span>
          </li>
        {/each}
      </ul>
    {/if}
  </section>
{/snippet}

{#if statsError && !stats}
  <!-- 接口挂了就明说「加载失败」，别把故障渲染成「正在统计…」再永久卡住。 -->
  <div class="grid h-full place-items-center text-center">
    <div class="space-y-2">
      <p class="text-[0.8125rem] text-ink-2">统计加载失败</p>
      <p class="text-[0.71875rem] text-ink-3">请检查服务是否在运行，或稍后重试。</p>
      <button
        type="button"
        onclick={() => void store.loadStats(days)}
        class="rounded-lg border border-line px-3 py-1.5 text-[0.78125rem] text-ink-2 transition-colors hover:bg-surface-2"
      >
        重试
      </button>
    </div>
  </div>
{:else if !stats}
  <div class="grid h-full place-items-center text-[0.8125rem] text-ink-3">
    <span>正在统计…</span>
  </div>
{:else}
  <div class="h-full overflow-y-auto px-5 py-4">
    <!-- 刷新失败但手里还有旧数据：明说这是旧数，别让人拿昨天的数字做今天的判断 -->
    {#if statsError}
      <p
        class="mb-3 rounded-xl border border-p-high/25 bg-p-high/8 px-3 py-2 text-[0.75rem] text-ink-2"
      >
        统计刷新失败，以下为上一次成功加载的数据。
      </p>
    {/if}

    <!-- 概览 -->
    <div class="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {@render kpi(
        '未完成',
        stats.totalOpen,
        `其中今日到期 ${stats.dueToday} 件`,
        stats.overdue > 0 ? 'danger' : 'normal'
      )}
      {@render kpi('今日完成', todayDone, `待办还剩 ${Math.max(0, openToday)} 件`, 'accent')}
      {@render kpi(
        '连续完成',
        `${stats.streakDays} 天`,
        stats.streakDays >= 3 ? '节奏在延续' : '慎终如始，则无败事'
      )}
      {@render kpi(
        '累计专注',
        `${Math.round(focusTotal / 60)} 时`,
        `近 ${days} 天 ${stats.focusMinutes} 分钟`
      )}
    </div>

    <!-- 完成率与结语 -->
    <div
      class="mt-3 flex flex-col gap-3 rounded-2xl border border-line bg-surface/60 p-4 sm:flex-row sm:items-center"
    >
      <ProgressRing value={stats.completion / 100} size={72} stroke={5}>
        <span class="text-[0.8125rem] font-medium text-ink tabular-nums">
          {stats.completion.toFixed(0)}%
        </span>
      </ProgressRing>
      <div class="min-w-0 flex-1">
        <div class="brand-serif text-[0.875rem] text-ink">全部完成率</div>
        <p class="mt-1 text-[0.78125rem] leading-relaxed text-ink-2">
          {reviewLine(todayDone, Math.max(0, openToday))}
        </p>
        <p class="mt-1 text-[0.71875rem] text-ink-3">
          累计 {stats.totalAll} 件 · 已完成 {stats.totalDone} 件 · 逾期 {stats.overdue} 件
        </p>
      </div>
      {#if stats.overdue > 0}
        <div
          class="rounded-xl border border-p-high/25 bg-p-high/8 px-3 py-2 text-[0.75rem] text-ink-2 sm:max-w-[220px]"
        >
          <span class="font-medium text-p-high">有 {stats.overdue} 件逾期</span>
          <span class="mt-0.5 block leading-relaxed">先安顿它们，再向前排新的计划。</span>
        </div>
      {/if}
    </div>

    <!-- 趋势 -->
    <section class="mt-4 rounded-2xl border border-line bg-surface/60 p-4">
      <header class="mb-3 flex flex-wrap items-center gap-2">
        <IconChart size={15} class="text-seal" />
        <h3 class="brand-serif text-[0.875rem] font-semibold text-ink">新建与完成趋势</h3>
        <div class="ml-auto flex rounded-lg border border-line p-0.5">
          {#each RANGES as r (r.days)}
            <button
              type="button"
              aria-pressed={days === r.days}
              onclick={() => (days = r.days)}
              class={cx(
                'rounded-md px-2.5 py-1 text-[0.75rem] transition-colors',
                days === r.days ? 'bg-seal/12 font-medium text-seal' : 'text-ink-2 hover:text-ink'
              )}
            >
              {r.label}
            </button>
          {/each}
        </div>
      </header>

      <div class="flex items-center gap-4 text-[0.71875rem] text-ink-3">
        <span class="inline-flex items-center gap-1.5">
          <span class="h-2.5 w-2.5 rounded-sm" style="background: var(--seal)"></span>
          完成
        </span>
        <span class="inline-flex items-center gap-1.5">
          <span class="h-2.5 w-2.5 rounded-sm" style="background: var(--line-strong)"></span>
          新建
        </span>
      </div>

      <div
        role="img"
        aria-label="近 {days} 天趋势：合计完成 {trendDone} 件、新建 {trendCreated} 件。{trendPeak.done >
        0
          ? `完成最多的一天是 ${trendPeak.date}，${trendPeak.done} 件。`
          : ''}"
        class="mt-3 flex h-[150px] items-end gap-[3px] overflow-x-auto"
      >
        {#each chart.rows as r (r.date)}
          {const doneH = $derived((r.done / chart.max) * 100)}
          {const createdH = $derived((r.created / chart.max) * 100)}
          <div
            class="group/bar flex min-w-[8px] flex-1 flex-col items-center justify-end gap-0.5"
            title="{r.date}
完成 {r.done} · 新建 {r.created}{r.focus ? ` · 专注 ${r.focus} 分钟` : ''}"
          >
            <div class="flex h-full w-full items-end justify-center gap-[1px]">
              <span
                class="w-1/2 rounded-t-[3px] bg-seal/85 transition-all group-hover/bar:bg-seal"
                style="height: {Math.max(doneH, r.done ? 3 : 0)}%"
              ></span>
              <span
                class="w-1/2 rounded-t-[3px] bg-line-strong transition-all"
                style="height: {Math.max(createdH, r.created ? 3 : 0)}%"
              ></span>
            </div>
            <span class="truncate text-[0.5625rem] text-ink-3 tabular-nums">
              {days <= 30 ? r.date.slice(8) : ''}
            </span>
          </div>
        {/each}
      </div>
      <p class="mt-2 text-[0.6875rem] text-ink-3">横轴为日期，纵轴为条数；悬停可看当日明细。</p>
    </section>

    <!-- 分布 -->
    <div class="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-3">
      {@render distribution('按清单', IconChart, stats.byList, '暂无未完成任务')}
      {@render distribution('按优先级', IconSparkle, stats.byPriority, '暂无未完成任务')}
      {@render distribution('按四象限', IconSparkle, stats.byQuadrant, '暂无未完成任务')}
    </div>

    <!-- 复盘 -->
    <section class="mt-4 mb-8 rounded-2xl border border-line bg-surface/60 p-4">
      <header class="mb-3 flex items-center gap-2">
        <IconBook size={15} class="text-seal" />
        <h3 class="brand-serif text-[0.875rem] font-semibold text-ink">日省记录</h3>
        <span class="text-[0.71875rem] text-ink-3">{QUOTES.review.text}</span>
        <button
          type="button"
          onclick={() => window.dispatchEvent(new CustomEvent('shenshi:review'))}
          class="ml-auto rounded-lg border border-line px-2.5 py-1 text-[0.75rem] text-ink-2 transition-colors hover:bg-surface-2"
        >
          写今日复盘
        </button>
      </header>

      {#if reviews.length === 0}
        <p class="py-6 text-center text-[0.78125rem] text-ink-3">
          还没有复盘记录。每天晚上花两分钟回看今天，是「敬终」最轻的一种练习。
        </p>
      {:else}
        <ul class="space-y-2">
          {#each reviews as r (r.id)}
            <li class="rounded-xl border border-line bg-surface-2/40 px-3 py-2.5">
              <div class="flex items-center gap-2">
                <span class="text-[0.78125rem] font-medium text-ink tabular-nums">
                  {r.date}
                </span>
                {#if r.mood}
                  <span class="rounded-md bg-seal/10 px-1.5 py-0.5 text-[0.71875rem] text-seal">
                    {r.mood}
                  </span>
                {/if}
                {#if r.date === todayStr()}
                  <span class="text-[0.6875rem] text-ink-3">今日</span>
                {/if}
              </div>
              <div class="mt-1 space-y-0.5 text-[0.78125rem] leading-relaxed text-ink-2">
                {#if r.wins}<p>成：{r.wins}</p>{/if}
                {#if r.blockers}<p>阻：{r.blockers}</p>{/if}
                {#if r.tomorrow}<p>明日首要：{r.tomorrow}</p>{/if}
              </div>
            </li>
          {/each}
        </ul>
      {/if}
    </section>

    <div
      class="pointer-events-none fixed right-4 bottom-3 flex items-center gap-1 text-[0.65625rem] text-ink-3/70"
    >
      <IconTimer size={11} />
      {stats.focusMinutes} 分钟专注 · 近 {days} 天
      <IconRepeat size={11} class="ml-2" />
      {stats.streakDays} 天连续
    </div>
  </div>
{/if}
