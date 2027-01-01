<script lang="ts">
  import { useStore } from '../../../store/AppStore.svelte';
  import { IconStar } from '../icons';
  import { cx } from '../ui';

  const store = useStore();

  // 空态只看「是否真的选过重点」，不再依赖当前视图的 tasks 子集——
  // 焦点任务若不在今天清单里（due 非今日），tasks.find 会失败而误报未选。
  const done = $derived(
    store.todayFocusIds.filter((id) => store.taskIndex[id]?.status === 'done').length
  );
</script>

<!-- 今日重点：晨省选的要点，摆在今天视图最上方。 -->
{#if store.todayFocusIds.length === 0}
  <div class="mb-2 flex items-center gap-2 rounded-xl border border-dashed border-line px-3 py-2">
    <IconStar size={13} class="text-ink-3" />
    <span class="text-[0.71875rem] text-ink-3">
      未设定今日重点。前往「晨省 · 规划今日」挑选今日要事。
    </span>
  </div>
{:else}
  <div
    class="mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-seal/25 bg-seal/6 px-3 py-2"
  >
    <span
      class="brand-serif inline-flex items-center gap-1.5 text-[0.78125rem] font-medium text-seal"
    >
      <IconStar size={13} />
      今日重点
    </span>
    {#each store.todayFocusIds as id (id)}
      {const t = $derived(store.taskIndex[id])}
      <button
        type="button"
        onclick={() => void store.toggleTask(id)}
        class={cx(
          'inline-flex max-w-[220px] items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[0.75rem] transition-colors',
          t?.status === 'done'
            ? 'border-jade/30 bg-jade/10 text-ink-3 line-through'
            : 'border-line bg-surface text-ink hover:border-seal/40'
        )}
        title={t ? '点击切换完成状态' : '任务不在当前列表，仍可切换完成状态'}
      >
        <span class="truncate">{t?.title ?? '任务'}</span>
      </button>
    {/each}
    <span class="ml-auto text-[0.6875rem] text-ink-3">
      {done}/{store.todayFocusIds.length} 已了
    </span>
    <button
      type="button"
      onclick={() => void store.setTodayFocus([])}
      class="text-[0.6875rem] text-ink-3 transition-colors hover:text-ink"
    >
      清除
    </button>
  </div>
{/if}
