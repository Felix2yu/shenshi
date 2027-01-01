<script lang="ts">
  import { dueLabel, dayDiff, isOverdue, todayStr } from '../../../lib/date';
  import type { Task } from '../../../types';
  import { IconClock } from '../icons';
  import { cx } from '../ui';

  let { task, className }: { task: Task; className?: string } = $props();

  const overdue = $derived.by(() => (task.dueDate ? isOverdue(task.dueDate, task.status) : false));
  const today = $derived.by(() => (task.dueDate ? dayDiff(task.dueDate, todayStr()) === 0 : false));
  const label = $derived.by(() => (task.dueDate ? dueLabel(task.dueDate, task.dueTime) : ''));
</script>

{#if task.dueDate}
  <span
    class={cx(
      'inline-flex items-center gap-1 text-[0.71875rem] whitespace-nowrap tabular-nums',
      overdue ? 'font-medium text-p-high' : today ? 'text-seal' : 'text-ink-3',
      className
    )}
  >
    <IconClock size={11.5} />
    {label}
  </span>
{/if}
