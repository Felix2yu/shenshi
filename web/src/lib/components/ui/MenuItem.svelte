<script lang="ts">
  import type { Component, Snippet } from 'svelte';
  import type { IconProps } from '../icons/types';

  import Kbd from './Kbd.svelte';
  import { cx } from './shared';

  let {
    icon: Icon,
    iconSnippet,
    children,
    onClick,
    danger,
    shortcut,
    disabled
  }: {
    icon?: Component<IconProps>;
    /** 自定义图标内容（如色点）：与 icon 二选一，优先渲染它。 */
    iconSnippet?: Snippet;
    children?: Snippet;
    onClick?: () => void;
    danger?: boolean;
    shortcut?: string;
    disabled?: boolean;
  } = $props();
</script>

<button
  type="button"
  {disabled}
  onclick={onClick}
  class={cx(
    'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[0.8125rem] transition-colors',
    disabled && 'cursor-not-allowed opacity-45',
    danger ? 'text-p-high hover:bg-p-high/10' : 'text-ink hover:bg-surface-2'
  )}
>
  <!-- 图标槽固定为同一宽度并居中：菜单里有些项没有图标（如「移出分组」），
      有些项用的是 8px 的 ColorDot，槽宽不一致会让文字左边界参差。 -->
  <span class="flex w-3.5 shrink-0 items-center justify-center">
    {#if iconSnippet}
      {@render iconSnippet()}
    {:else if Icon}
      <Icon size={14} class="text-ink-3" />
    {/if}
  </span>
  <span class="flex-1 truncate">{@render children?.()}</span>
  {#if shortcut}<Kbd>{shortcut}</Kbd>{/if}
</button>
