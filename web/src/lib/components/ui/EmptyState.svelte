<script lang="ts">
  import type { Snippet } from 'svelte';

  import { cx } from './shared';

  let {
    text,
    source,
    hint,
    action,
    compact
  }: {
    text: string;
    source?: string;
    hint?: string;
    action?: Snippet;
    compact?: boolean;
  } = $props();
</script>

<div
  class={cx('flex flex-col items-center justify-center text-center', compact ? 'py-10' : 'py-20')}
>
  <div class="mb-3 grid h-11 w-11 place-items-center rounded-full border border-line bg-surface-2">
    <span class="brand-lishu text-[0.9375rem] text-ink-3">慎</span>
  </div>
  <p class="brand-serif max-w-[19rem] text-[0.875rem] leading-relaxed text-ink-2">{text}</p>
  {#if source}<p class="mt-1 text-[0.71875rem] tracking-wide text-ink-3">{source}</p>{/if}
  {#if hint}<p class="mt-3 text-[0.78125rem] text-ink-3">{hint}</p>{/if}
  {#if action}<div class="mt-4">{@render action()}</div>{/if}
</div>
