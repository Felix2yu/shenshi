<script lang="ts">
  import { IconCheck } from '../icons';
  import { cx } from './shared';

  let {
    checked,
    indeterminate,
    onChange,
    label
  }: {
    checked: boolean;
    indeterminate?: boolean;
    onChange: (next: boolean) => void;
    label?: string;
  } = $props();
</script>

<button
  type="button"
  aria-checked={checked}
  role="checkbox"
  onclick={(e) => {
    e.stopPropagation();
    onChange(!checked);
  }}
  class="inline-flex items-center gap-2 text-[0.8125rem] text-ink-2"
>
  <span
    class={cx(
      'grid h-4 w-4 place-items-center rounded-[5px] border transition-colors',
      checked || indeterminate ? 'border-seal bg-seal text-white' : 'border-control-line'
    )}
  >
    {#if checked}
      <IconCheck size={11} stroke-width={3} />
    {:else if indeterminate}
      <span class="h-0.5 w-2 rounded bg-white"></span>
    {/if}
  </span>
  {label}
</button>
