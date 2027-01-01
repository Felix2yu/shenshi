<script lang="ts">
  import type { Habit, HabitStat } from '../../../types';
  import { IconFlame, IconMore, IconTrash } from '../icons';
  import { MenuItem, Popover, RoundCheck, cx } from '../ui';
  import { weeklyLabel } from './shared';

  let {
    habit,
    stat,
    busy,
    menuOpen,
    onMenu,
    onToggle,
    onBump,
    onEdit,
    onArchive,
    onRestore,
    onDelete
  }: {
    habit: Habit;
    stat?: HabitStat;
    busy: boolean;
    menuOpen: boolean;
    onMenu: (open: boolean) => void;
    onToggle: () => void;
    onBump: () => void;
    onEdit: () => void;
    onArchive: () => void;
    onRestore: () => void;
    onDelete: () => void;
  } = $props();

  const done = $derived(stat?.today ?? false);
  const at = $derived(stat?.todayAt ?? 0);
  const archived = $derived(habit.archived);
  const cadence = $derived(habit.cadence === 'weekly' ? weeklyLabel(habit.weekdays) : '每天');
</script>

<div
  data-habit-row={habit.id}
  data-habit-done={done ? '1' : '0'}
  data-habit-archived={archived ? '1' : '0'}
  class={cx(
    'group/habit relative flex items-center gap-3 rounded-xl border px-3 py-2 transition-colors',
    archived
      ? 'border-line bg-surface-2/50 opacity-60'
      : done
        ? 'border-seal/25 bg-seal/6'
        : 'border-line bg-surface hover:border-line-strong'
  )}
>
  {#if archived}
    <span
      class="grid h-5 w-5 shrink-0 place-items-center text-[0.65625rem] text-ink-3"
      title="已归档，暂停打卡"
    >
      档
    </span>
  {:else}
    <RoundCheck
      checked={done}
      color={habit.color}
      size={20}
      disabled={busy}
      title={done ? '撤销今日打卡' : '今日打卡'}
      onChange={onToggle}
    />
  {/if}

  <span class="h-7 w-[3px] shrink-0 rounded-full" style="background: {habit.color}"></span>

  <div class="min-w-0 flex-1">
    <div class="flex items-center gap-2">
      <span
        class={cx(
          'truncate text-[0.84375rem] font-medium',
          done && !archived ? 'text-ink-2' : 'text-ink'
        )}
      >
        {habit.name}
      </span>
      {#if archived}
        <span class="shrink-0 rounded border border-line px-1 text-[0.65625rem] text-ink-3">
          已归档
        </span>
      {:else if habit.target > 1}
        <span
          data-habit-progress={habit.id}
          class="shrink-0 rounded border border-line px-1 text-[0.65625rem] text-ink-3 tabular-nums"
        >
          {at}/{habit.target}
        </span>
      {/if}
    </div>
    <div class="mt-0.5 flex items-center gap-2 text-[0.6875rem] text-ink-3">
      <span>{cadence}</span>
      {#if habit.note}<span class="truncate">· {habit.note}</span>{/if}
    </div>
  </div>

  {#if !archived && habit.target > 1 && !done}
    <button
      type="button"
      onclick={onBump}
      disabled={busy}
      title="再记一次"
      class="shrink-0 rounded-md border border-line px-1.5 py-0.5 text-[0.6875rem] text-ink-2 transition-colors hover:border-seal/40 hover:text-seal disabled:opacity-50"
    >
      +1
    </button>
  {/if}

  {#if !archived && stat && stat.streak > 0}
    <span
      class="flex shrink-0 items-center gap-1 rounded-md border border-p-high/25 bg-p-high/8 px-1.5 py-0.5 text-[0.6875rem] text-p-high tabular-nums"
      title="当前连续 {stat.streak} · 历史最长 {stat.best}"
    >
      <IconFlame size={12} />
      {stat.streak} 天
    </span>
  {:else if !archived}
    <span class="shrink-0 text-[0.6875rem] text-ink-3" title={stat ? `历史最长 ${stat.best}` : ''}>
      尚未连成
    </span>
  {/if}

  <div class="shrink-0">
    <button
      type="button"
      title="更多"
      onclick={() => onMenu(!menuOpen)}
      class="rounded-md p-1 text-ink-3 opacity-0 transition-opacity group-hover/habit:opacity-100 hover:bg-surface-2 hover:text-ink"
    >
      <IconMore size={15} />
    </button>
    <Popover open={menuOpen} onClose={() => onMenu(false)} align="right" width={200}>
      <MenuItem onClick={onEdit}>编辑</MenuItem>
      {#if archived}
        <MenuItem onClick={onRestore}>恢复</MenuItem>
      {:else}
        <MenuItem onClick={onArchive}>归档</MenuItem>
      {/if}
      <MenuItem onClick={onDelete} icon={IconTrash} danger>删除</MenuItem>
    </Popover>
  </div>
</div>
