<script lang="ts">
  import { useStore } from '../../../store/AppStore.svelte';
  import { IconCheck, IconSort } from '../icons';
  import { IconButton, Popover, cx } from '../ui';
  import { SORT_OPTIONS } from './shared';

  const store = useStore();
  let sortOpen = $state(false);
</script>

<!-- 排序按钮 + 面板：仅列表/表格视图出现，移动档与桌面档共用。 -->
<div class="relative">
  <IconButton
    icon={IconSort}
    label="排序方式"
    active={store.sortBy !== 'smart'}
    onclick={() => (sortOpen = !sortOpen)}
  />
  <Popover open={sortOpen} onClose={() => (sortOpen = false)} align="right" width={232}>
    <div class="p-1.5">
      <div class="px-1 pb-1 text-[0.6875rem] tracking-wide text-ink-3">排序方式</div>
      {#each SORT_OPTIONS as o (o.value)}
        <button
          type="button"
          aria-current={store.sortBy === o.value ? 'true' : undefined}
          onclick={() => {
            store.setSortBy(o.value);
            sortOpen = false;
          }}
          class={cx(
            'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[0.78125rem] transition-colors',
            store.sortBy === o.value ? 'bg-seal/10 text-seal' : 'text-ink hover:bg-surface-2'
          )}
        >
          <span class="flex-1">{o.label}</span>
          <span class="text-[0.65625rem] text-ink-3">{o.hint}</span>
          {#if store.sortBy === o.value}<IconCheck size={12} />{/if}
        </button>
      {/each}
      {#if store.sortBy === 'manual'}
        <p class="border-t border-line px-2 pt-2 pb-1 text-[0.6875rem] leading-relaxed text-ink-3">
          按住任务行左缘的手柄上下拖动即可调整顺序。
        </p>
      {/if}
    </div>
  </Popover>
</div>
