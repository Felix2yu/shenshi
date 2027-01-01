<script lang="ts">
  /**
   * 表格视图：所有字段摊平在一张表上，便于横向比对与批量核对。
   * 它与列表视图共用同一份筛选结果，只是换了个摆放方式——不做第二套数据通路。
   */
  import type { TaskSort } from '../../api/client';
  import { dueLabel, relativeTime, todayStr } from '../../lib/date';
  import { useStore } from '../../store/AppStore.svelte';
  import { SvelteMap } from 'svelte/reactivity';
  import { PRIORITY_LABEL, type Task } from '../../types';
  import {
    IconArrowDown,
    IconArrowUp,
    IconCheckCircle,
    IconClock,
    IconLink,
    IconPin,
    IconStar
  } from './icons';
  import { Checkbox, EmptyState, RoundCheck, cx } from './ui';
  import { QuickAdd } from './TaskViews';

  /**
   * 列头可排序的列。asc / desc 是该字段的两个排序取值，base 是首次点击采用的方向
   * （优先级、更新时间"新在前/高在前"才读得通，所以默认方向本身是降序）。
   */
  const SORT_COLS: Record<string, { asc: TaskSort; desc: TaskSort; base: TaskSort }> = {
    title: { asc: 'title', desc: 'title_desc', base: 'title' },
    priority: { asc: 'priority_asc', desc: 'priority', base: 'priority' },
    dueDate: { asc: 'due', desc: 'due_desc', base: 'due' },
    updatedAt: { asc: 'updated_asc', desc: 'updated', base: 'updated' }
  };

  const PRIORITY_TONE: Record<number, string> = {
    3: 'bg-[var(--p-high)]/12 text-[var(--p-high)]',
    2: 'bg-[var(--p-mid)]/14 text-[var(--p-mid)]',
    1: 'bg-[var(--p-low)]/14 text-[var(--p-low)]',
    0: 'text-ink-3'
  };

  let {
    tasks,
    onOpen
  }: {
    tasks: Task[];
    onOpen: (t: Task) => void;
  } = $props();

  const store = useStore();

  const listName = $derived.by(() => {
    const m = new SvelteMap<number, string>();
    for (const l of store.lists) m.set(l.id, l.name);
    return (t: Task) => t.listName || m.get(t.listId) || '—';
  });

  const today = todayStr();
</script>

{#snippet th(col: string, label: string, className?: string)}
  {const spec = $derived(SORT_COLS[col])}
  {#if !spec}
    <th scope="col" class={cx('px-2 py-2 font-normal', className)}>
      {label}
    </th>
  {:else}
    {const dir = $derived(
      store.sortBy === spec.asc ? 'ascending' : store.sortBy === spec.desc ? 'descending' : 'none'
    )}
    {const active = $derived(dir !== 'none')}
    <th scope="col" aria-sort={dir} class={cx('px-2 py-2 font-normal', className)}>
      <!-- 首次点击用该列的默认方向，再点切反向，第三次回到默认——与常见表格一致 -->
      <button
        type="button"
        data-table-sort={col}
        onclick={() =>
          store.setSortBy(
            store.sortBy === spec.base ? (spec.base === spec.asc ? spec.desc : spec.asc) : spec.base
          )}
        title={active
          ? `按「${label}」${dir === 'ascending' ? '升序' : '降序'}，点击切换方向`
          : `按「${label}」排序`}
        class={cx(
          'inline-flex items-center gap-1 rounded px-1 py-0.5 transition-colors',
          active ? 'font-medium text-seal' : 'text-ink-3 hover:text-ink'
        )}
      >
        {label}
        {#if active}
          {#if dir === 'ascending'}<IconArrowUp size={11} />{:else}<IconArrowDown size={11} />{/if}
        {/if}
      </button>
    </th>
  {/if}
{/snippet}

{#if !tasks.length}
  <div class="space-y-4 p-6">
    <QuickAdd placeholder="记下一件事…" />
    <EmptyState text="这张表还没有内容" hint="换个清单，或把筛选放宽一些。" />
  </div>
{:else}
  <div class="min-h-full">
    <div class="px-5 pt-1 pb-3">
      <QuickAdd placeholder="记下一件事…" />
    </div>
    <div class="overflow-x-auto">
      <table data-table class="w-full min-w-[860px] border-collapse text-[0.78125rem]">
        <caption class="sr-only"> 任务表格。表头可点击切换排序方向，行可用回车打开详情。 </caption>
        <thead class="sticky top-0 z-10 bg-paper/95 backdrop-blur">
          <tr class="border-b border-line text-left text-[0.6875rem] text-ink-3">
            <th scope="col" class="w-9 px-2 py-2 font-normal"></th>
            {@render th('title', '任务', 'min-w-[240px]')}
            <th scope="col" class="w-[132px] px-2 py-2 font-normal"> 清单 </th>
            {@render th('priority', '优先级', 'w-[74px]')}
            <th scope="col" class="w-[70px] px-2 py-2 font-normal"> 状态 </th>
            <th scope="col" class="w-[104px] px-2 py-2 font-normal"> 开始 </th>
            {@render th('dueDate', '到期', 'w-[116px]')}
            <th scope="col" class="w-[170px] px-2 py-2 font-normal"> 标签 </th>
            {@render th('updatedAt', '更新于', 'w-[104px]')}
          </tr>
        </thead>
        <tbody>
          {#each tasks as t (t.id)}
            {const overdue = $derived(t.status !== 'done' && !!t.dueDate && t.dueDate < today)}
            {const done = $derived(t.status === 'done')}
            <tr
              data-table-row={t.id}
              tabindex={0}
              aria-label="{t.title}{done ? '（已完成）' : ''}"
              onclick={() => (store.multiSelect ? store.toggleSelected(t.id) : onOpen(t))}
              onkeydown={(e) => {
                // 只处理落在行本身上的按键；勾选框等子控件自行处理
                if (e.target !== e.currentTarget) return;
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  if (store.multiSelect) store.toggleSelected(t.id);
                  else onOpen(t);
                }
              }}
              class={cx(
                'cursor-pointer border-b border-line/60 transition-colors hover:bg-surface-2/60',
                store.multiSelect && store.selectedIds.includes(t.id) && 'bg-seal/6',
                done && 'text-ink-3'
              )}
            >
              <td class="px-2 py-1.5 align-middle">
                {#if store.multiSelect}
                  <Checkbox
                    checked={store.selectedIds.includes(t.id)}
                    onChange={() => store.toggleSelected(t.id)}
                  />
                {:else}
                  <RoundCheck
                    checked={done}
                    onChange={() => void store.toggleTask(t.id)}
                    color={t.listColor || undefined}
                    size={16}
                  />
                {/if}
              </td>
              <td class="px-2 py-1.5 align-middle">
                <div class="flex items-center gap-1.5">
                  {#if t.pinned}<IconPin size={12} class="shrink-0 text-seal" />{/if}
                  {#if t.starred}
                    <IconStar size={12} class="shrink-0 text-[var(--p-mid)]" />
                  {/if}
                  <span class={cx('truncate', done && 'line-through')}>{t.title}</span>
                  {#if t.url}<IconLink size={11} class="shrink-0 text-ink-3" />{/if}
                  {#if t.repeatRule}
                    <IconClock size={11} class="shrink-0 text-ink-3" />
                  {/if}
                  {#if t.subtasks.length}
                    <span class="shrink-0 text-[0.65625rem] text-ink-3">
                      子 {t.subtasks.filter((s) => s.done).length}/{t.subtasks.length}
                    </span>
                  {/if}
                </div>
              </td>
              <td class="px-2 py-1.5 align-middle">
                <span class="flex items-center gap-1.5 text-ink-2">
                  <span
                    class="h-1.5 w-1.5 shrink-0 rounded-full"
                    style="background: {t.listColor || 'var(--line)'}"
                  ></span>
                  <span class="truncate">{listName(t)}</span>
                </span>
              </td>
              <td class="px-2 py-1.5 align-middle">
                <span
                  class={cx('rounded px-1.5 py-0.5 text-[0.6875rem]', PRIORITY_TONE[t.priority])}
                >
                  {PRIORITY_LABEL[t.priority]}
                </span>
              </td>
              <td class="px-2 py-1.5 align-middle">
                {#if done}
                  <span class="inline-flex items-center gap-1 text-jade">
                    <IconCheckCircle size={12} />
                    已完成
                  </span>
                {:else}
                  <span class="text-ink-2">未完成</span>
                {/if}
              </td>
              <td class="px-2 py-1.5 align-middle text-ink-2 tabular-nums">
                {t.startDate ?? '—'}
              </td>
              <td class="px-2 py-1.5 align-middle">
                <span class={cx('tabular-nums', overdue ? 'text-p-high' : 'text-ink-2')}>
                  {t.dueDate ? `${t.dueDate}${t.dueTime ? ` ${t.dueTime}` : ''}` : '—'}
                </span>
                {#if t.dueDate}
                  <span class="ml-1 text-[0.65625rem] text-ink-3">
                    {dueLabel(t.dueDate)}
                  </span>
                {/if}
              </td>
              <td class="px-2 py-1.5 align-middle">
                <span class="flex flex-wrap gap-1">
                  {#if t.tags.length === 0}
                    <span class="text-ink-3">—</span>
                  {:else}
                    {#each t.tags as g (g.id)}
                      <span
                        class="rounded px-1.5 py-0.5 text-[0.65625rem]"
                        style="background: {g.color}1f; color: {g.color}"
                      >
                        {g.name}
                      </span>
                    {/each}
                  {/if}
                </span>
              </td>
              <td class="px-2 py-1.5 align-middle text-[0.71875rem] text-ink-3">
                {relativeTime(t.updatedAt)}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
      <p class="px-3 py-2 text-[0.6875rem] text-ink-3">
        共 {tasks.length} 行 · 点列头可换排序，点任意一行打开详情
      </p>
    </div>
  </div>
{/if}
