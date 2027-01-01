<script lang="ts">
  import type { Habit } from '../../../types';
  import { cx } from '../ui';
  import { scheduled } from './shared';

  let {
    habit,
    day,
    today,
    count,
    tabbable,
    onClick
  }: {
    habit: Habit;
    day: string;
    today: string;
    count: number;
    /** 每个习惯只保留一个 Tab 入口（今天那一格），其余靠方向键在网格内移动。
        26 周 × 7 天 = 182 个格子全可 Tab 的话，键盘用户根本走不出去。 */
    tabbable: boolean;
    onClick: () => void;
  } = $props();

  const future = $derived(day > today);
  const met = $derived(count >= habit.target);
  const partial = $derived(count > 0 && !met);
  const owed = $derived(!met && !partial && !future && scheduled(habit, day));
  // 状态写进可访问名：颜色之外必须还有一条非视觉通道（WCAG 1.4.1）
  const stateWord = $derived(
    met
      ? '已达标'
      : partial
        ? `部分达成 ${count}/${habit.target}`
        : owed
          ? '未达标'
          : future
            ? '未到'
            : '非排期'
  );
  const title = $derived(`${habit.name} · ${day} · ${stateWord}`);
</script>

<button
  type="button"
  onclick={onClick}
  disabled={future}
  tabindex={tabbable && !future ? 0 : -1}
  {title}
  aria-label={title}
  data-habit-cell="{habit.id}|{day}"
  data-habit-cell-state={met
    ? 'done'
    : partial
      ? 'partial'
      : owed
        ? 'owed'
        : future
          ? 'future'
          : 'idle'}
  class={cx(
    'h-[13px] w-[13px] shrink-0 rounded-[3px] transition-transform',
    future ? 'cursor-default bg-surface-2/40' : 'hover:scale-[1.18]',
    // 「该做没做」用带描边的实心块，「非排期」用无描边的浅块——
    // 两者此前只有明度差别，浅色主题下几乎分不出来。
    owed && 'bg-surface-3 ring-1 ring-ink-3/45 ring-inset',
    partial && 'bg-seal/45',
    met && 'bg-seal',
    !owed && !partial && !met && !future && 'bg-surface-2/40'
  )}
  style={count > 0
    ? `background: ${count >= habit.target ? habit.color : `color-mix(in oklab, ${habit.color} 45%, transparent)`}`
    : undefined}
></button>
