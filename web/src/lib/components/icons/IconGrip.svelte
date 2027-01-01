<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <circle cx="9" cy="6" r="1.2" fill="currentColor" stroke="none" />
  <circle cx="15" cy="6" r="1.2" fill="currentColor" stroke="none" />
  <circle cx="9" cy="12" r="1.2" fill="currentColor" stroke="none" />
  <circle cx="15" cy="12" r="1.2" fill="currentColor" stroke="none" />
  <circle cx="9" cy="18" r="1.2" fill="currentColor" stroke="none" />
  <circle cx="15" cy="18" r="1.2" fill="currentColor" stroke="none" />
</Base>
