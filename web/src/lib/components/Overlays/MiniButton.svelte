<script lang="ts">
  import type { Snippet } from 'svelte';

  import { cx } from '../ui';

  let {
    children,
    onClick,
    disabled,
    title
  }: {
    children?: Snippet;
    onClick: () => void;
    /** 进行中的操作要能被看见地挡住，否则连点两下就是两批重复改期。 */
    disabled?: boolean;
    title?: string;
  } = $props();
</script>

<button
  type="button"
  onclick={onClick}
  {disabled}
  {title}
  class={cx(
    'rounded-md border border-line px-1.5 py-0.5 text-[0.71875rem] whitespace-nowrap text-ink-2 transition-colors hover:border-seal/40 hover:text-seal',
    disabled && 'cursor-default opacity-50 hover:border-line hover:text-ink-2'
  )}
>
  {@render children?.()}
</button>
