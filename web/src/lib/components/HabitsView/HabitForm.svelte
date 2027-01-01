<script lang="ts">
  import { colorName } from '../../../lib/palette';
  import { IconSeedling } from '../icons';
  import { ColorDot, Field, cx, inputClass } from '../ui';
  import { PALETTE, WEEKDAY_PRESETS, WEEK_ORDER, WEEK_SHORT, type HabitDraft } from './shared';

  let { draft, onChange }: { draft: HabitDraft; onChange: (d: HabitDraft) => void } = $props();

  const set = <K extends keyof HabitDraft>(key: K, value: HabitDraft[K]) =>
    onChange({ ...draft, [key]: value });
  const toggleDay = (wd: number) => {
    const has = draft.weekdays.includes(wd);
    set('weekdays', has ? draft.weekdays.filter((d) => d !== wd) : [...draft.weekdays, wd]);
  };
</script>

<div class="flex flex-col gap-4">
  <Field label="名称">
    <input
      data-autofocus
      value={draft.name}
      oninput={(e) => set('name', (e.currentTarget as HTMLInputElement).value)}
      placeholder="例如：晨起临帖、日饮八杯水"
      class={inputClass}
    />
  </Field>

  <Field label="节奏">
    <div class="flex flex-wrap items-center gap-2">
      <div role="group" aria-label="节奏" class="flex rounded-lg border border-line p-0.5">
        {#each ['daily', 'weekly'] as c (c)}
          <button
            type="button"
            aria-pressed={draft.cadence === c}
            onclick={() => set('cadence', c as HabitDraft['cadence'])}
            class={cx(
              'rounded-md px-2.5 py-1 text-[0.78125rem] transition-colors',
              draft.cadence === c
                ? 'bg-seal/12 font-medium text-seal'
                : 'text-ink-2 hover:bg-surface-2'
            )}
          >
            {c === 'daily' ? '每天' : '按周'}
          </button>
        {/each}
      </div>
      {#if draft.cadence === 'weekly'}
        {#each WEEKDAY_PRESETS as p (p.label)}
          <button
            type="button"
            aria-pressed={p.days.length === draft.weekdays.length &&
              p.days.every((d) => draft.weekdays.includes(d))}
            onclick={() => set('weekdays', p.days)}
            class="rounded-md border border-line px-2 py-0.5 text-[0.71875rem] text-ink-2 transition-colors hover:border-seal/40 hover:text-seal"
          >
            {p.label}
          </button>
        {/each}
      {/if}
    </div>
    {#if draft.cadence === 'weekly'}
      <div class="mt-2 flex items-center gap-1">
        {#each WEEK_ORDER as wd (wd)}
          <button
            type="button"
            aria-label="周{WEEK_SHORT[wd]}"
            aria-pressed={draft.weekdays.includes(wd)}
            onclick={() => toggleDay(wd)}
            class={cx(
              'grid h-8 w-8 place-items-center rounded-lg border text-[0.75rem] transition-colors',
              draft.weekdays.includes(wd)
                ? 'border-seal/45 bg-seal/12 font-medium text-seal'
                : 'border-line text-ink-2 hover:text-ink'
            )}
          >
            {WEEK_SHORT[wd]}
          </button>
        {/each}
      </div>
    {/if}
  </Field>

  <div class="grid grid-cols-2 gap-4">
    <Field label="达标次数" hint="每次达标所需次数，日常习惯填 1 即可。">
      <input
        type="number"
        min="1"
        max="99"
        value={draft.target}
        onchange={(e) => set('target', Number((e.currentTarget as HTMLInputElement).value))}
        class={inputClass}
      />
    </Field>
    <Field label="起始日" hint="此前的日子不计入欠账与达标率。">
      <input
        type="date"
        value={draft.startDate}
        onchange={(e) => set('startDate', (e.currentTarget as HTMLInputElement).value)}
        class={inputClass}
      />
    </Field>
  </div>

  <Field label="备注">
    <input
      value={draft.note}
      oninput={(e) => set('note', (e.currentTarget as HTMLInputElement).value)}
      placeholder="为何立这一条？（选填）"
      class={inputClass}
    />
  </Field>

  <Field label="标记色">
    <div class="flex items-center gap-2">
      {#each PALETTE as c (c)}
        <button
          type="button"
          aria-label={colorName(c)}
          title={colorName(c)}
          onclick={() => set('color', c)}
          class={cx(
            'grid h-7 w-7 place-items-center rounded-full border-2 transition-colors',
            draft.color === c ? 'border-seal' : 'border-transparent hover:border-line-strong'
          )}
        >
          <ColorDot color={c} size={16} />
        </button>
      {/each}
    </div>
  </Field>

  <p
    class="flex items-center gap-1.5 rounded-lg border border-line bg-surface-2/60 px-3 py-2 text-[0.71875rem] text-ink-3"
  >
    <IconSeedling size={13} class="shrink-0" />
    习惯与任务分开记：任务做完就结束，习惯只在时间里长出来。
  </p>
</div>
