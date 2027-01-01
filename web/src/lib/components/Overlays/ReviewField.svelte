<script lang="ts">
  import { cx, inputClass } from '../ui';

  let {
    label,
    value,
    onChange,
    placeholder
  }: {
    label: string;
    value: string;
    onChange: (v: string) => void;
    placeholder?: string;
  } = $props();
</script>

<label class="block">
  <span class="mb-1.5 block text-[0.71875rem] font-medium tracking-wide text-ink-3">
    {label}
  </span>
  <textarea
    {value}
    oninput={(e) => onChange((e.currentTarget as HTMLTextAreaElement).value)}
    {placeholder}
    rows="2"
    class={cx(inputClass, 'resize-none leading-6')}></textarea>
</label>
