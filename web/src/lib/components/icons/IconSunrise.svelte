<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <path d="M12 3v5M5.6 9.6 7 11M18.4 9.6 17 11M2 18h20M3 14h2M19 14h2" />
  <path d="M8 18a4 4 0 0 1 8 0" />
</Base>
