<script lang="ts">
  import { useStore } from '../../../store/AppStore.svelte';
  import { IconTimer } from '../icons';

  const store = useStore();

  const mm = $derived(String(Math.floor(store.focus.remaining / 60)).padStart(2, '0'));
  const ss = $derived(String(store.focus.remaining % 60).padStart(2, '0'));
  const title = $derived(store.tasks.find((t) => t.id === store.focus.taskId)?.title);
</script>

<!-- 专注进行中的迷你计时条：计时跨视图存活，这条小条是它全程唯一的
     可见入口 —— 点击切到专注页。 -->
{#if store.focus.running}
  <button
    type="button"
    onclick={() => store.setView('focus')}
    title="打开专注页"
    class="kb-lift fixed bottom-[calc(3.5rem+env(safe-area-inset-bottom))] left-4 z-40 flex items-center gap-2 rounded-full border border-seal/40 bg-surface px-3 py-1.5 text-[0.75rem] text-ink shadow-[var(--shadow-sm)] transition-colors hover:bg-surface-2 lg:bottom-4"
  >
    <IconTimer size={13} class="text-seal" />
    <span class="font-medium tabular-nums">
      {mm}:{ss}
    </span>
    {#if title}<span class="max-w-36 truncate text-ink-3">{title}</span>{/if}
  </button>
{/if}
