<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <rect x="3" y="5" width="18" height="16" rx="2.5" />
  <path d="M3 10h18M8 3v4M16 3v4" />
  <path d="M7 14h3M7 17.5h6M14 14h3" />
</Base>
