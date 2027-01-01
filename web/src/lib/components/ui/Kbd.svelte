<script lang="ts">
  import type { Snippet } from 'svelte';

  let { children }: { children?: Snippet } = $props();
</script>

<kbd
  class="rounded border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[0.65625rem] leading-4 text-ink-3"
>
  {@render children?.()}
</kbd>
