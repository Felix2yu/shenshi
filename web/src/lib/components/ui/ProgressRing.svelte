<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    value,
    size = 56,
    stroke = 4,
    color,
    children
  }: {
    value: number;
    size?: number;
    stroke?: number;
    color?: string;
    children?: Snippet;
  } = $props();

  const r = $derived((size - stroke) / 2);
  const c = $derived(2 * Math.PI * r);
  const clamped = $derived(Math.max(0, Math.min(1, value)));
</script>

<div class="relative inline-grid place-items-center" style="width: {size}px; height: {size}px">
  <svg width={size} height={size} class="-rotate-90">
    <circle
      cx={size / 2}
      cy={size / 2}
      {r}
      fill="none"
      stroke="var(--line)"
      stroke-width={stroke}
    />
    <circle
      cx={size / 2}
      cy={size / 2}
      {r}
      fill="none"
      stroke={color || 'var(--seal)'}
      stroke-width={stroke}
      stroke-linecap="round"
      stroke-dasharray={c}
      stroke-dashoffset={c * (1 - clamped)}
      style="transition: stroke-dashoffset 0.6s cubic-bezier(0.16,1,0.3,1)"
    />
  </svg>
  <div class="absolute inset-0 grid place-items-center">{@render children?.()}</div>
</div>
