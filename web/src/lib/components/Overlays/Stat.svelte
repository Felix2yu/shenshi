<script lang="ts">
  import { cx } from '../ui';

  let {
    label,
    value,
    tone
  }: {
    label: string;
    value: string | number;
    tone?: 'accent';
  } = $props();
</script>

<div class="rounded-xl border border-line bg-surface px-3 py-2">
  <div class="text-[0.6875rem] text-ink-3">{label}</div>
  <div
    class={cx(
      'text-[1.125rem] font-semibold tabular-nums',
      tone === 'accent' ? 'text-seal' : 'text-ink'
    )}
  >
    {value}
  </div>
</div>
