<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <circle cx="12" cy="13.5" r="7" />
  <path d="M12 10v3.5l2.2 1.6M9.5 2.5h5M18.5 7l1.5-1.5" />
</Base>
