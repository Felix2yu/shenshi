<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <path d="M5 4.5h14v9.5l-5 5.5H5z" />
  <path d="M19 14h-5v5.5M8.5 8.5h7M8.5 11.5h4" />
</Base>
