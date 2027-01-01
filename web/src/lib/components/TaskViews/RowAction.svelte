<script lang="ts">
  import type { Component } from 'svelte';

  import type { IconProps } from '../icons';
  import { cx } from '../ui';

  let {
    icon: Icon,
    label,
    onClick,
    danger
  }: {
    icon: Component<IconProps>;
    label: string;
    onClick: () => void;
    danger?: boolean;
  } = $props();
</script>

<button
  type="button"
  role="menuitem"
  onclick={(e) => {
    e.stopPropagation();
    onClick();
  }}
  class={cx(
    'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[0.78125rem] transition-colors',
    danger ? 'text-p-high hover:bg-p-high/10' : 'text-ink hover:bg-surface-2'
  )}
>
  <Icon size={13} class={danger ? '' : 'text-ink-3'} />
  {label}
</button>
