<script lang="ts">
  /**
   * 四象限（艾森豪威尔矩阵）。
   * 「重要」由优先级推导，「紧急」由到期时间推导，两者都可以在详情面板里手工改写。
   */
  import { QUOTES } from '../../lib/quotes';
  import { matchFilter, type TaskFilter } from '../../lib/filter';
  import { useStore } from '../../store/AppStore.svelte';
  import { SvelteMap } from 'svelte/reactivity';
  import type { Task } from '../../types';
  import { IconSparkle, IconPlus } from './icons';
  import { DRAG_MIME, QuickAdd, TaskRow } from './TaskViews';
  import { EmptyState, cx } from './ui';

  const QUADRANTS = [
    {
      key: 1,
      title: '重要且紧急',
      action: '立即做',
      hint: '《礼记·大学》：知止而后有定。先清此处，再谈其余。',
      accent: 'var(--p-high)',
      important: true,
      urgent: true
    },
    {
      key: 2,
      title: '重要不紧急',
      action: '计划做',
      hint: '此处最见功夫 —— 慎始即在此时安排。',
      accent: 'var(--p-mid)',
      important: true,
      urgent: false
    },
    {
      key: 3,
      title: '紧急不重要',
      action: '尽快处理',
      hint: '可委托、可合并，勿让其挤占第一象限。',
      accent: 'var(--p-low)',
      important: false,
      urgent: true
    },
    {
      key: 4,
      title: '不紧急不重要',
      action: '择时或舍弃',
      hint: '张而不弛，文武弗能也。留白亦是一种节奏。',
      accent: 'var(--ink-3)',
      important: false,
      urgent: false
    }
  ] as const;

  let {
    onOpen,
    filter
  }: {
    onOpen: (t: Task) => void;
    filter: TaskFilter;
  } = $props();

  const store = useStore();
  let dropKey = $state<number | null>(null);
  let quickKey = $state<number | null>(null);

  const grouped = $derived.by(() => {
    const map = new SvelteMap<number, Task[]>();
    for (const q of QUADRANTS) map.set(q.key, []);
    for (const t of store.tasks) {
      if (t.status === 'done' || !matchFilter(t, filter)) continue;
      const key = t.important ? (t.urgent ? 1 : 2) : t.urgent ? 3 : 4;
      map.get(key)!.push(t);
    }
    for (const arr of map.values()) {
      arr.sort((a, b) => {
        if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate)
          return a.dueDate < b.dueDate ? -1 : 1;
        if (a.dueDate && !b.dueDate) return -1;
        if (!a.dueDate && b.dueDate) return 1;
        return b.priority - a.priority;
      });
    }
    return map;
  });

  const onDrop = async (e: DragEvent, q: (typeof QUADRANTS)[number]) => {
    e.preventDefault();
    dropKey = null;
    const id = Number(e.dataTransfer?.getData(DRAG_MIME));
    if (!id) return;
    await store.updateTask(id, { important: q.important, urgent: q.urgent });
    // 象限是由「重要 / 紧急」两个字段推导出来的，拖拽会直接改写它们，
    // 必须把结果说出来——否则用户看到卡片跳过去却不知道改了什么属性。
    store.toast(`已标为${q.important ? '重要' : '不重要'}且${q.urgent ? '紧急' : '不紧急'}`);
  };

  const total = $derived(
    store.tasks.filter((t) => t.status !== 'done' && matchFilter(t, filter)).length
  );
</script>

<div class="flex h-full flex-col">
  <div class="flex items-center gap-2 border-b border-line px-3 py-2.5 md:px-5">
    <IconSparkle size={15} class="shrink-0 text-seal" />
    <h2 class="brand-serif shrink-0 text-[0.9375rem] font-semibold whitespace-nowrap text-ink">
      四象限
    </h2>
    <span class="min-w-0 truncate text-[0.71875rem] text-ink-3">
      共 {total} 项未完成
      <span class="hidden sm:inline"> · 拖动任务卡片即可在象限之间移动</span>
    </span>
  </div>

  <div class="flex-1 overflow-auto p-4">
    <div class="grid min-h-full grid-cols-1 gap-3 lg:grid-cols-2">
      {#each QUADRANTS as q (q.key)}
        {const list = $derived(grouped.get(q.key) ?? [])}
        <!-- 象限卡片是拖放落点（仅指针可达），语义在标题与任务卡上 -->
        <div
          role="presentation"
          ondragover={(e) => {
            e.preventDefault();
            // 同看板：dragover 高频触发，仅在目标象限变化时更新高亮
            if (dropKey !== q.key) dropKey = q.key;
          }}
          ondragleave={() => (dropKey = null)}
          ondrop={(e) => void onDrop(e, q)}
          class={cx(
            'flex min-h-[220px] flex-col rounded-2xl border border-line bg-surface/60 p-3 transition-colors',
            dropKey === q.key && 'drop-target'
          )}
        >
          <div class="mb-2 flex items-center gap-2">
            <span class="h-2.5 w-2.5 rounded-sm" style="background: {q.accent}"></span>
            <h3 class="text-[0.84375rem] font-semibold text-ink">{q.title}</h3>
            <span class="rounded-full bg-surface-2 px-1.5 text-[0.6875rem] text-ink-3 tabular-nums">
              {list.length}
            </span>
            <span class="ml-auto text-[0.71875rem] text-ink-3">{q.action}</span>
            <button
              type="button"
              title="在此象限新建任务"
              onclick={() => (quickKey = quickKey === q.key ? null : q.key)}
              class={cx(
                'rounded-md p-0.5 text-ink-3 transition-colors hover:bg-surface-2 hover:text-seal',
                quickKey === q.key && 'bg-seal/10 text-seal'
              )}
            >
              <IconPlus size={13} />
            </button>
          </div>
          <p class="mb-2 px-0.5 text-[0.71875rem] leading-relaxed text-ink-3">{q.hint}</p>
          {#if quickKey === q.key}
            <div class="mb-2">
              <QuickAdd
                autoFocus
                placeholder="记一件事…"
                defaults={{ important: q.important, urgent: q.urgent }}
              />
            </div>
          {/if}

          <div class="flex-1 space-y-0.5">
            {#if list.length === 0}
              <div
                class="grid h-full place-items-center rounded-xl border border-dashed border-line py-6"
              >
                <span class="text-[0.71875rem] text-ink-3">把任务拖到此处</span>
              </div>
            {:else}
              {#each list as t (t.id)}
                <TaskRow task={t} {onOpen} dense showList />
              {/each}
            {/if}
          </div>
        </div>
      {/each}
    </div>

    {#if store.tasks.filter((t) => t.status !== 'done').length === 0}
      <div class="pb-10">
        <EmptyState
          text={QUOTES.quadrant.text}
          source={QUOTES.quadrant.source}
          hint="还没有未完成的任务，先记下一件事吧。"
        />
      </div>
    {/if}
  </div>
</div>
