<script lang="ts">
  import type { Snippet } from 'svelte';

  let { label, children, hint }: { label: string; children?: Snippet; hint?: string } = $props();
</script>

<label class="block">
  <span class="mb-1.5 block text-[0.71875rem] font-medium tracking-wide text-ink-3">{label}</span>
  {@render children?.()}
  {#if hint}<span class="mt-1 block text-[0.71875rem] text-ink-3">{hint}</span>{/if}
</label>
