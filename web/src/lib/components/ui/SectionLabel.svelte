<script lang="ts">
  import type { Snippet } from 'svelte';

  let { children, right }: { children?: Snippet; right?: Snippet } = $props();
</script>

<div class="group/label flex items-center justify-between px-2 pt-4 pb-1">
  <span class="text-[0.65625rem] font-semibold tracking-[0.14em] text-ink-3 uppercase">
    {@render children?.()}
  </span>
  {@render right?.()}
</div>
