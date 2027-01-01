<script lang="ts">
  import type { Snippet } from 'svelte';

  import { cx } from './shared';

  let {
    children,
    color,
    active,
    onClick,
    title
  }: {
    children?: Snippet;
    color?: string;
    active?: boolean;
    onClick?: () => void;
    title?: string;
  } = $props();
</script>

<button
  type="button"
  {title}
  onclick={onClick}
  class={cx(
    'inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[0.71875rem] transition-colors',
    active
      ? 'border-seal/45 bg-seal/10 text-seal'
      : 'border-line text-ink-2 hover:border-control-line',
    !onClick && 'cursor-default'
  )}
  style={color && !active
    ? `color: ${color}; border-color: color-mix(in oklab, ${color} 38%, transparent)`
    : undefined}
>
  {@render children?.()}
</button>
