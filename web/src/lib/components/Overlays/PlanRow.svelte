<script lang="ts">
  import type { Snippet } from 'svelte';

  import type { Task } from '../../../types';
  import { RoundCheck, cx } from '../ui';

  let {
    task,
    listName,
    picked,
    onPick,
    actions
  }: {
    task: Task;
    listName: string;
    picked: boolean;
    onPick: () => void;
    actions?: Snippet;
  } = $props();
</script>

<div
  data-plan-row={task.id}
  class={cx(
    'flex flex-wrap items-center gap-2 rounded-xl border px-2.5 py-2 transition-colors',
    picked ? 'border-seal/40 bg-seal/8' : 'border-line bg-surface hover:border-line-strong'
  )}
>
  <!-- 语义是"选为今日重点"，不是"标记完成"——读屏默认文案会说反，必须显式指定 -->
  <RoundCheck
    checked={picked}
    onChange={onPick}
    color="var(--seal)"
    title={picked ? '移出今日重点' : '列入今日重点'}
  />
  <div class="min-w-0 flex-1">
    <div class="truncate text-[0.8125rem] text-ink">{task.title}</div>
    <div class="text-[0.6875rem] text-ink-3">
      {listName}{task.dueDate ? ` · ${task.dueDate}` : ''}{task.dueTime
        ? ` ${task.dueTime}`
        : ''}{picked ? ' · 已列入今日重点' : ''}
    </div>
  </div>
  <div class="flex items-center gap-1">{@render actions?.()}</div>
</div>
