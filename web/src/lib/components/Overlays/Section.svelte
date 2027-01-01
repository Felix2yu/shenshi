<script lang="ts">
  import type { Snippet } from 'svelte';

  import { cx } from '../ui';

  let {
    title,
    count,
    note,
    tone,
    action,
    children
  }: {
    title: string;
    count?: number;
    note?: string;
    tone?: 'danger' | 'accent';
    /** 标题行右侧的操作（如批量顺延）。放在标题旁而不是 note 行，
        是因为它是个可点的动作，混在说明文字里既不像按钮也不像文字。 */
    action?: Snippet;
    children?: Snippet;
  } = $props();
</script>

<section>
  <div class="mb-1.5 flex items-center gap-2">
    <h3
      class={cx(
        'text-[0.8125rem] font-semibold',
        tone === 'danger' ? 'text-p-high' : tone === 'accent' ? 'text-seal' : 'text-ink'
      )}
    >
      {title}
    </h3>
    {#if count !== undefined}
      <span class="rounded-full bg-surface-2 px-1.5 text-[0.6875rem] text-ink-3 tabular-nums">
        {count}
      </span>
    {/if}
    {#if action}<span class="ml-auto">{@render action()}</span>{/if}
  </div>
  {#if note}<p class="mb-1.5 text-[0.71875rem] text-ink-3">{note}</p>{/if}
  <div class="space-y-1">{@render children?.()}</div>
</section>
