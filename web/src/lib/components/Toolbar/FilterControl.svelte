<script lang="ts">
  import { applyFilter, EMPTY_FILTER, isFilterActive, type TaskFilter } from '../../../lib/filter';
  import { createIMEGuard } from '../../../lib/ime';
  import { useStore } from '../../../store/AppStore.svelte';
  import { IconCheck, IconFlag, IconPin, IconStar, IconX } from '../icons';
  import { IconButton, Popover, cx } from '../ui';
  import { STATUS_OPTIONS, rangePreset } from './shared';

  let {
    filters,
    onFilters
  }: {
    filters: TaskFilter;
    onFilters: (f: TaskFilter) => void;
  } = $props();

  const store = useStore();
  const ime = createIMEGuard();
  let filterOpen = $state(false);
  let saveOpen = $state(false);
  let saveName = $state('');
  let saveNameEl = $state<HTMLInputElement | null>(null);

  // 行内「保存当前」输入框出现即聚焦（原 autofocus，改为编程式聚焦）
  $effect(() => {
    if (saveOpen) saveNameEl?.focus();
  });
  const priority = $derived(filters.priority);
  const tagIds = $derived(filters.tagIds);
  const set = (patch: Partial<TaskFilter>) => onFilters({ ...filters, ...patch });
  const toggleTag = (id: number) =>
    set({
      tagIds: tagIds.includes(id) ? tagIds.filter((x) => x !== id) : [...tagIds, id]
    });
  const hitCount = $derived(applyFilter(store.tasks, filters).length);
</script>

<!-- 筛选按钮 + 面板：移动档与桌面档共用同一份。 -->
<div class="relative">
  <IconButton
    icon={IconFlag}
    label="筛选"
    active={isFilterActive(filters)}
    onclick={() => (filterOpen = !filterOpen)}
  />
  <Popover open={filterOpen} onClose={() => (filterOpen = false)} align="right" width={272}>
    <div class="p-1.5">
      <div class="px-1 pb-1 text-[0.6875rem] tracking-wide text-ink-3">完成状态</div>
      <div class="flex gap-1">
        {#each STATUS_OPTIONS as o (o.v)}
          <button
            type="button"
            aria-pressed={filters.status === o.v}
            onclick={() => set({ status: o.v })}
            class={cx(
              'flex-1 rounded-md py-1 text-[0.75rem] transition-colors',
              filters.status === o.v
                ? 'bg-seal/12 font-medium text-seal'
                : 'text-ink-2 hover:bg-surface-2'
            )}
          >
            {o.l}
          </button>
        {/each}
      </div>

      <div class="px-1 pt-2.5 pb-1 text-[0.6875rem] tracking-wide text-ink-3">优先级</div>
      <div class="flex gap-1">
        {#each [{ v: null, l: '全部' }, { v: 3, l: '高' }, { v: 2, l: '中' }, { v: 1, l: '低' }, { v: 0, l: '无' }] as o (String(o.v))}
          <button
            type="button"
            aria-pressed={priority === o.v}
            onclick={() => set({ priority: o.v as TaskFilter['priority'] })}
            class={cx(
              'flex-1 rounded-md py-1 text-[0.75rem] transition-colors',
              priority === o.v
                ? 'bg-seal/12 font-medium text-seal'
                : 'text-ink-2 hover:bg-surface-2'
            )}
          >
            {o.l}
          </button>
        {/each}
      </div>

      <div class="px-1 pt-2.5 pb-1 text-[0.6875rem] tracking-wide text-ink-3">到期区间</div>
      <div class="flex gap-1">
        {#each [{ l: '不限', p: null }, { l: '今天', p: 'today' }, { l: '本周', p: 'week' }, { l: '本月', p: 'month' }] as o (o.l)}
          {const active = $derived(
            o.p === null
              ? filters.from === null && filters.to === null
              : filters.from === rangePreset(o.p as 'today' | 'week' | 'month').from &&
                  filters.to === rangePreset(o.p as 'today' | 'week' | 'month').to
          )}
          <button
            type="button"
            aria-pressed={active}
            onclick={() =>
              o.p === null
                ? set({ from: null, to: null })
                : set(rangePreset(o.p as 'today' | 'week' | 'month'))}
            class={cx(
              'flex-1 rounded-md py-1 text-[0.75rem] transition-colors',
              active ? 'bg-seal/12 font-medium text-seal' : 'text-ink-2 hover:bg-surface-2'
            )}
          >
            {o.l}
          </button>
        {/each}
      </div>
      <div class="mt-1.5 flex items-center gap-1.5 px-0.5">
        <input
          type="date"
          aria-label="到期区间起点"
          value={filters.from ?? ''}
          onchange={(e) => set({ from: (e.currentTarget as HTMLInputElement).value || null })}
          class="min-w-0 flex-1 rounded-md border border-control-line bg-surface px-1.5 py-1 text-[0.71875rem] text-ink outline-none focus:border-seal"
        />
        <span class="shrink-0 text-[0.6875rem] text-ink-3">→</span>
        <input
          type="date"
          aria-label="到期区间终点"
          value={filters.to ?? ''}
          onchange={(e) => set({ to: (e.currentTarget as HTMLInputElement).value || null })}
          class="min-w-0 flex-1 rounded-md border border-control-line bg-surface px-1.5 py-1 text-[0.71875rem] text-ink outline-none focus:border-seal"
        />
      </div>

      {#if store.tags.length > 0}
        <div class="flex items-center justify-between px-1 pt-2.5 pb-1">
          <span class="text-[0.6875rem] tracking-wide text-ink-3">标签</span>
          {#if tagIds.length > 1}
            <button
              type="button"
              onclick={() => set({ tagMode: filters.tagMode === 'all' ? 'any' : 'all' })}
              class="rounded-md px-1.5 py-0.5 text-[0.65625rem] text-seal transition-colors hover:bg-seal/10"
              title="切换多标签的组合方式"
            >
              {filters.tagMode === 'all' ? '须全部命中' : '任一命中即可'}
            </button>
          {/if}
        </div>
        <div class="max-h-40 overflow-y-auto">
          {#each store.tags as t (t.id)}
            {const on = $derived(tagIds.includes(t.id))}
            <button
              type="button"
              onclick={() => toggleTag(t.id)}
              class={cx(
                'flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[0.78125rem]',
                on ? 'bg-seal/10 text-seal' : 'text-ink-2 hover:bg-surface-2'
              )}
            >
              <span class="h-2 w-2 rounded-full" style="background: {t.color}"></span>
              <span class="flex-1 truncate">{t.name}</span>
              {#if on}<IconCheck size={12} />{/if}
            </button>
          {/each}
        </div>
      {/if}

      <div class="mt-2 flex gap-1 border-t border-line pt-2">
        <button
          type="button"
          aria-pressed={!!filters.pinned}
          onclick={() => set({ pinned: !filters.pinned })}
          class={cx(
            'inline-flex flex-1 items-center justify-center gap-1 rounded-md py-1 text-[0.75rem] transition-colors',
            filters.pinned ? 'bg-seal/12 font-medium text-seal' : 'text-ink-2 hover:bg-surface-2'
          )}
        >
          <IconPin size={12} />
          仅看置顶
        </button>
        <button
          type="button"
          aria-pressed={!!filters.starred}
          onclick={() => set({ starred: !filters.starred })}
          class={cx(
            'inline-flex flex-1 items-center justify-center gap-1 rounded-md py-1 text-[0.75rem] transition-colors',
            filters.starred ? 'bg-seal/12 font-medium text-seal' : 'text-ink-2 hover:bg-surface-2'
          )}
        >
          <IconStar size={12} />
          仅看收藏
        </button>
      </div>

      <div class="mt-2 border-t border-line pt-2">
        <div class="flex items-center justify-between px-1 pb-1">
          <span class="text-[0.6875rem] tracking-wide text-ink-3">保存的条件</span>
          {#if isFilterActive(filters) && !saveOpen}
            <button
              type="button"
              onclick={() => (saveOpen = true)}
              class="rounded-md px-1.5 py-0.5 text-[0.65625rem] text-seal transition-colors hover:bg-seal/10"
            >
              保存当前
            </button>
          {/if}
        </div>
        {#if saveOpen}
          <div class="flex items-center gap-1 px-1 pb-1">
            <input
              bind:this={saveNameEl}
              oncompositionstart={ime.start}
              oncompositionend={ime.end}
              bind:value={saveName}
              onkeydown={(e) => {
                if (ime.isComposing(e)) return;
                if (e.key === 'Enter') {
                  void store.saveFilter(saveName).then((f) => {
                    if (f) {
                      saveOpen = false;
                      saveName = '';
                    }
                  });
                }
                if (e.key === 'Escape') saveOpen = false;
              }}
              aria-label="筛选名称"
              placeholder="给这组条件起个名字"
              class="min-w-0 flex-1 rounded-md border border-control-line bg-surface px-1.5 py-1 text-[0.75rem] text-ink outline-none focus:border-seal"
            />
            <button
              type="button"
              onclick={() =>
                void store.saveFilter(saveName).then((f) => {
                  if (f) {
                    saveOpen = false;
                    saveName = '';
                  }
                })}
              class="rounded-md bg-seal/12 px-2 py-1 text-[0.71875rem] font-medium text-seal"
            >
              保存
            </button>
          </div>
        {:else if store.savedFilters.length === 0}
          <p class="px-2 pb-0.5 text-[0.6875rem] leading-relaxed text-ink-3">
            常用的组合可以存下来，下次一键套用。
          </p>
        {:else}
          <div class="max-h-36 overflow-y-auto">
            {#each store.savedFilters as f (f.id)}
              <div class="group flex items-center gap-1 rounded-lg pr-1 hover:bg-surface-2">
                <button
                  type="button"
                  onclick={() => {
                    store.applySavedFilter(f);
                    filterOpen = false;
                  }}
                  class="flex-1 truncate px-2 py-1 text-left text-[0.78125rem] text-ink-2"
                  title={f.name}
                >
                  {f.name}
                </button>
                <button
                  type="button"
                  aria-label="删除筛选「{f.name}」"
                  title="删除这条筛选"
                  onclick={() => void store.deleteSavedFilter(f.id)}
                  class="rounded p-0.5 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100 hover:text-p-high"
                >
                  <IconX size={11} />
                </button>
              </div>
            {/each}
          </div>
        {/if}
      </div>

      <div class="mt-1.5 flex items-center justify-between border-t border-line px-1 pt-2">
        <!-- 命中数随条件即时变化，读屏要靠 live region 才知道结果 -->
        <span role="status" aria-live="polite" class="text-[0.65625rem] text-ink-3">
          命中 {hitCount} 项
        </span>
        <button
          type="button"
          onclick={() => {
            onFilters(EMPTY_FILTER);
            saveOpen = false;
          }}
          class="text-[0.6875rem] text-seal transition-colors hover:underline"
        >
          全部清除
        </button>
      </div>
    </div>
  </Popover>
</div>
