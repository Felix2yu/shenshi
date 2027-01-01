<script lang="ts">
  import type { Component } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import type { IconProps } from '../icons/types';

  import { cx } from './shared';

  let {
    icon: Icon,
    label,
    active,
    size = 15,
    tone,
    class: className,
    ...rest
  }: {
    icon: Component<IconProps>;
    label: string;
    active?: boolean;
    size?: number;
    tone?: 'default' | 'danger';
    class?: string | false | null | undefined;
    disabled?: boolean;
  } & Omit<HTMLAttributes<HTMLButtonElement>, 'children' | 'class'> = $props();
</script>

<button
  type="button"
  title={label}
  aria-label={label}
  class={cx(
    // 窄屏（<lg）触控热区放大到 36px（WCAG 2.5.8 目标尺寸），桌面维持 28px 的紧凑排布。
    // 再叠一层 .tap：手指上把可点区域补到 44px，视觉尺寸不变。
    'tap inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors duration-150 lg:h-7 lg:w-7',
    active ? 'bg-seal/12 text-seal' : 'text-ink-3 hover:bg-surface-2 hover:text-ink',
    tone === 'danger' && 'hover:text-p-high',
    className
  )}
  {...rest}
>
  <Icon {size} />
</button>
