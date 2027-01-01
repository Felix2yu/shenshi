<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <circle cx="12" cy="12" r="8.5" />
  <path d="M12 11v5M12 8h.01" />
</Base>
