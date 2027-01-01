<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <circle cx="5" cy="12" r="1.3" fill="currentColor" stroke="none" />
  <circle cx="12" cy="12" r="1.3" fill="currentColor" stroke="none" />
  <circle cx="19" cy="12" r="1.3" fill="currentColor" stroke="none" />
</Base>
