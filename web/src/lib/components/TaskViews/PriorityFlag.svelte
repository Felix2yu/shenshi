<script lang="ts">
  import { IconFlag } from '../icons';
  import type { Priority } from '../../../types';

  let { priority, size = 13 }: { priority: Priority; size?: number } = $props();

  const color = $derived(
    priority === 3 ? 'var(--p-high)' : priority === 2 ? 'var(--p-mid)' : 'var(--p-low)'
  );
</script>

{#if priority}
  <span title="优先级：{['无', '低', '中', '高'][priority]}" class="inline-flex shrink-0">
    <IconFlag {size} style="color: {color}" stroke-width={priority === 3 ? 2.2 : 1.7} />
  </span>
{/if}
