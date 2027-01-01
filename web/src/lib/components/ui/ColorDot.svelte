<script lang="ts">
  let { color, size = 8 }: { color?: string; size?: number } = $props();
</script>

<span
  class="shrink-0 rounded-full"
  style="width: {size}px; height: {size}px; background: {color || 'var(--ink-3)'}"
></span>
