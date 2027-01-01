<script lang="ts">
  import { describeRepeat } from '../../../lib/nlp';
  import type { Task } from '../../../types';
  import {
    IconBell,
    IconClock,
    IconLink,
    IconNote,
    IconRepeat,
    IconSubtask,
    IconTag
  } from '../icons';
  import { cx } from '../ui';
  import DuePill from './DuePill.svelte';

  let { task }: { task: Task } = $props();

  const repeatLabel = $derived(describeRepeat(task.repeatRule));
</script>

<div class="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
  {#if task.notes}
    <span title="有备注" class="text-ink-3">
      <IconNote size={11.5} />
    </span>
  {/if}
  {#if task.dueDate}<DuePill {task} />{/if}
  {#if task.endTime}
    <span class="text-[0.71875rem] text-ink-3 tabular-nums">→ {task.endTime}</span>
  {/if}
  {#if task.repeatRule}
    <span title={repeatLabel} class="inline-flex items-center gap-1 text-[0.71875rem] text-ink-3">
      <IconRepeat size={11.5} />
      <span class="hidden sm:inline">{repeatLabel}</span>
    </span>
  {/if}
  {#if task.reminders.length > 0 && task.dueDate}
    <span title="已设提醒" class="inline-flex items-center gap-1 text-[0.71875rem] text-ink-3">
      <IconBell size={11.5} />
      {task.reminders.some((r) => r > 0)
        ? task.reminders
            .filter((r) => r > 0)
            .map((r) => (r >= 60 ? `${r / 60}时` : `${r}分`))
            .join('/')
        : '准点'}
    </span>
  {/if}
  {#if task.estimateMinutes > 0}
    <span
      title="预计时长"
      class="inline-flex items-center gap-1 text-[0.71875rem] text-ink-3 tabular-nums"
    >
      <IconClock size={11.5} />
      {task.estimateMinutes >= 60 && task.estimateMinutes % 60 === 0
        ? `${task.estimateMinutes / 60}时`
        : `${task.estimateMinutes}分`}
    </span>
  {/if}
  {#if task.progress > 0}
    <span
      title="进度"
      class={cx(
        'inline-flex items-center gap-1 text-[0.71875rem] tabular-nums',
        task.progress >= 100 ? 'text-jade' : 'text-ink-3'
      )}
    >
      {task.progress}%
    </span>
  {/if}
  {#if task.links?.some((l) => l.kind === 'blocked_by' && l.status !== 'done')}
    <span
      title="有未完成的依赖"
      class="inline-flex items-center gap-1 text-[0.71875rem] font-medium text-p-high"
    >
      <IconLink size={11.5} />
      被依赖阻塞
    </span>
  {/if}
  {#if task.status === 'in_progress'}
    <span
      title="进行中"
      class="inline-flex items-center rounded-full bg-jade/12 px-1.5 text-[0.65625rem] font-medium text-jade"
    >
      进行中
    </span>
  {/if}
  {#if task.subtasks.length > 0}
    <span
      title="子任务进度"
      class={cx(
        'inline-flex items-center gap-1 text-[0.71875rem] tabular-nums',
        task.subtaskOpen === 0 ? 'text-jade' : 'text-ink-3'
      )}
    >
      <IconSubtask size={11.5} />
      {task.subtaskDone}/{task.subtasks.length}
    </span>
  {/if}
  {#each task.tags as t (t.id)}
    <span class="inline-flex items-center gap-1 text-[0.71875rem]" style="color: {t.color}">
      <IconTag size={11} />#{t.name}
    </span>
  {/each}
</div>
