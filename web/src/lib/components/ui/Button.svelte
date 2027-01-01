<script lang="ts">
  import type { Component, Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import type { IconProps } from '../icons/types';

  import { cx } from './shared';

  type Variant = 'primary' | 'ghost' | 'subtle' | 'danger' | 'outline';

  let {
    variant = 'ghost',
    icon: Icon,
    iconRight: IconRight,
    size = 'md',
    class: className,
    children,
    type = 'button',
    ...rest
  }: {
    variant?: Variant;
    icon?: Component<IconProps>;
    iconRight?: Component<IconProps>;
    size?: 'sm' | 'md';
    class?: string | false | null | undefined;
    children?: Snippet;
    type?: 'button' | 'submit' | 'reset';
    disabled?: boolean;
  } & Omit<HTMLAttributes<HTMLButtonElement>, 'children' | 'class'> = $props();

  const VARIANTS: Record<Variant, string> = {
    primary:
      'bg-seal text-seal-contrast hover:brightness-110 active:brightness-95 shadow-[0_1px_2px_rgb(0_0_0/0.12)]',
    outline: 'border border-control-line text-ink hover:bg-surface-2',
    ghost: 'text-ink-2 hover:bg-surface-2 hover:text-ink',
    subtle: 'bg-surface-2 text-ink hover:bg-surface-3',
    danger: 'bg-p-high text-white hover:brightness-110'
  };
</script>

<button
  {type}
  class={cx(
    'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-all duration-150',
    'disabled:cursor-not-allowed disabled:opacity-45',
    size === 'sm' ? 'h-7 px-2.5 text-[0.78125rem]' : 'h-8.5 px-3 text-[0.8125rem]',
    VARIANTS[variant],
    className
  )}
  {...rest}
>
  {#if Icon}<Icon size={size === 'sm' ? 13 : 15} />{/if}
  {@render children?.()}
  {#if IconRight}<IconRight size={size === 'sm' ? 13 : 15} />{/if}
</button>
