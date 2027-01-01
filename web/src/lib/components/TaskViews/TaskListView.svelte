<script lang="ts">
  import { QUOTES } from '../../../lib/quotes';
  import { useStore } from '../../../store/AppStore.svelte';
  import type { Task } from '../../../types';
  import { cx } from '../ui';
  import EmptyForView from './EmptyForView.svelte';
  import QuickAdd from './QuickAdd.svelte';
  import TaskRow from './TaskRow.svelte';
  import { bucketize } from './shared';

  let {
    tasks,
    onOpen,
    emptyKey,
    showQuickAdd = true
  }: {
    tasks: Task[];
    onOpen: (t: Task) => void;
    emptyKey: keyof typeof QUOTES | string;
    showQuickAdd?: boolean;
  } = $props();

  const store = useStore();
  // 折叠状态持久化：原先切走视图再回来会全部展开，每次都要重新收起一遍。
  function loadCollapsed(): Record<string, boolean> {
    try {
      const raw = localStorage.getItem('shenshi.collapsed.sections');
      const parsed = raw ? (JSON.parse(raw) as unknown) : null;
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  }
  let collapsed = $state(loadCollapsed());
  $effect(() => {
    try {
      localStorage.setItem('shenshi.collapsed.sections', JSON.stringify(collapsed));
    } catch {
      // 隐私模式 / 配额满时不可写，静默降级为「本次会话内有效」
    }
  });
  const buckets = $derived(bucketize(tasks));

  /** 清空已完成：在清单内就只清这个清单，在智能视图里则清全部。 */
  const purgeDone = async () => {
    const listId = store.selection.kind === 'list' ? store.selection.id : undefined;
    const ok = await store.confirm({
      title: '清空已完成任务',
      message: listId
        ? '将删除当前清单里所有已完成的任务。删除记录会留在操作历史中。'
        : '将删除全部已完成的任务。删除记录会留在操作历史中。',
      confirmText: '清空',
      danger: true
    });
    if (ok) await store.purgeCompleted(listId);
  };

  // 手动排序仅在「手动」模式下开放，避免与其它排序规则打架。
  const sortable = $derived(store.sortBy === 'manual' && !store.multiSelect);
  let dragId = $state<number | null>(null);
  let dropAt = $state<{ id: number; after: boolean } | null>(null);

  /** 松手落位：把拖动行插到目标行之前或之后，新顺序以整个可见列表为准。 */
  const commitSort = (bucketTasks: Task[], targetId: number, after: boolean) => {
    if (dragId === null || dragId === targetId) return;
    if (!bucketTasks.some((t) => t.id === dragId)) return;
    const ids = tasks.map((t) => t.id);
    const from = ids.indexOf(dragId);
    if (from < 0) return;
    ids.splice(from, 1);
    // 移除拖动行后，目标下标会左移一位，必须重新定位。
    let to = ids.indexOf(targetId);
    if (to < 0) return;
    if (after) to += 1;
    ids.splice(to, 0, dragId);
    void store.reorderTasks(ids);
  };
</script>

<div class="relative">
  {#if showQuickAdd}
    <div class="px-3 pt-1 pb-3 md:px-5">
      <QuickAdd placeholder="记下一件事… 试试「明天下午3点交材料 #工作 !高」" />
    </div>
  {/if}

  <div class="px-3 pb-24 md:px-5">
    {#if buckets.length === 0}
      <EmptyForView {emptyKey} />
    {:else}
      {#each buckets as b (b.key)}
        <section class="mb-1">
          <div class="mb-1 flex w-full items-center gap-2 px-3 pt-3">
            <button
              type="button"
              aria-expanded={!collapsed[b.key]}
              onclick={() => (collapsed = { ...collapsed, [b.key]: !collapsed[b.key] })}
              class="flex flex-1 items-center gap-2 text-left"
            >
              <span
                class={cx(
                  'text-[0.75rem] font-semibold tracking-wide',
                  b.tone === 'danger'
                    ? 'text-p-high'
                    : b.tone === 'accent'
                      ? 'text-seal'
                      : 'text-ink-2'
                )}
              >
                {b.label}
              </span>
              <span class="text-[0.6875rem] text-ink-3 tabular-nums">{b.tasks.length}</span>
              {#if b.tone === 'danger'}
                <span class="text-[0.6875rem] text-ink-3">· 慎终如始，则无败事</span>
              {/if}
            </button>
            {#if b.key === 'done'}
              <button
                type="button"
                data-purge-completed
                onclick={() => void purgeDone()}
                title="删除已完成任务，只留下历史记录"
                class="rounded-md px-1.5 py-0.5 text-[0.6875rem] text-ink-3 transition-colors hover:bg-p-high/10 hover:text-p-high"
              >
                清空
              </button>
            {/if}
          </div>
          {#if !collapsed[b.key]}
            <div class="space-y-0.5">
              {#each b.tasks as t (t.id)}
                <!-- 行间拖放排序的落点，仅指针可达；语义在行内的按钮上 -->
                <div
                  role="presentation"
                  ondragover={(e) => {
                    if (!sortable || dragId === null) return;
                    e.preventDefault();
                    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
                    const r = e.currentTarget.getBoundingClientRect();
                    dropAt = { id: t.id, after: e.clientY > r.top + r.height / 2 };
                  }}
                  ondragleave={(e) => {
                    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
                    dropAt = dropAt?.id === t.id ? null : dropAt;
                  }}
                  ondrop={(e) => {
                    if (!sortable || dragId === null) return;
                    e.preventDefault();
                    // 落点在这里现算，不依赖 dropAt —— 它可能还停在上一帧的判定上。
                    const r = e.currentTarget.getBoundingClientRect();
                    const after = e.clientY > r.top + r.height / 2;
                    // 落点只在「同一分区内」有意义：跨分区拖动不改变日期与优先级，本就不该允许。
                    commitSort(b.tasks, t.id, after);
                    dragId = null;
                    dropAt = null;
                  }}
                  class={cx(
                    'rounded-xl border-t-2 border-b-2',
                    dropAt !== null && dropAt.id === t.id && dropAt.after
                      ? 'border-t-transparent border-b-seal'
                      : dropAt !== null && dropAt.id === t.id
                        ? 'border-t-seal border-b-transparent'
                        : 'border-transparent'
                  )}
                >
                  <TaskRow
                    task={t}
                    {onOpen}
                    showList={b.key === 'done'}
                    {sortable}
                    onSortStart={(id) => (dragId = id)}
                    onSortEnd={() => {
                      dragId = null;
                      dropAt = null;
                    }}
                  />
                </div>
              {/each}
            </div>
          {/if}
        </section>
      {/each}
    {/if}
  </div>

  <!-- 多选操作条由页面全局统一渲染一份（见 routes/+page.svelte）——此处若再挂一份会与
      全局那份同位置叠加：Tab 键序翻倍、读屏把操作读两遍、双层 backdrop-blur。 -->
</div>
