<script lang="ts">
  import { addDays, todayStr } from '../../../lib/date';
  import type { Task } from '../../../types';
  import { cx } from '../ui';
  import { nextWeekday } from './shared';

  let { task, onPick }: { task: Task; onPick: (date: string | null) => void } = $props();

  const today = todayStr();
  const options = [
    { label: '今天', value: today },
    { label: '明天', value: addDays(today, 1) },
    { label: '下周', value: nextWeekday(1) }
  ];
</script>

{#each options as o (o.label)}
  <button
    type="button"
    onclick={() => onPick(o.value)}
    class={cx(
      'rounded-lg border px-2 py-1 text-[0.78125rem] transition-colors',
      task.dueDate === o.value
        ? 'border-seal/45 bg-seal/10 text-seal'
        : 'border-line text-ink-2 hover:bg-surface-2'
    )}
  >
    {o.label}
  </button>
{/each}
