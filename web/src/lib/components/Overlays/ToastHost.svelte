<script lang="ts">
  import { useStore } from '../../../store/AppStore.svelte';
  import { IconAlert, IconCheck } from '../icons';
  import { cx } from '../ui';

  const store = useStore();
</script>

<!-- 容器常驻：live region 必须在使用之前就存在于 DOM 里，
     若等第一条提示出现才挂载容器，读屏不会播报那一条。 -->
<div
  role="status"
  aria-live="polite"
  aria-atomic="false"
  class="pointer-events-none fixed top-4 left-1/2 z-50 flex -translate-x-1/2 flex-col items-center gap-2"
>
  {#each store.toasts as t (t.id)}
    <button
      type="button"
      onclick={() => store.dismissToast(t.id)}
      class={cx(
        'pointer-events-auto flex max-w-[420px] animate-rise items-center gap-2 rounded-xl border px-3 py-2 text-left text-[0.78125rem] shadow-[var(--shadow-md)] backdrop-blur',
        t.kind === 'error'
          ? 'border-p-high/30 bg-p-high/10 text-ink'
          : t.kind === 'info'
            ? 'border-line bg-surface/95 text-ink-2'
            : 'border-seal/25 bg-surface/95 text-ink'
      )}
    >
      {#if t.kind === 'error'}
        <IconAlert size={14} class="shrink-0 text-p-high" />
      {:else}
        <IconCheck size={14} class="shrink-0 text-seal" />
      {/if}
      {t.message}
    </button>
  {/each}
</div>
