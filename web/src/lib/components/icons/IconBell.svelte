<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <path
    d="M6.5 10a5.5 5.5 0 0 1 11 0c0 3.2 1 5.2 1.7 6.2.4.6 0 1.3-.7 1.3H5.5c-.7 0-1.1-.7-.7-1.3C5.5 15.2 6.5 13.2 6.5 10z"
  />
  <path d="M10 20.2a2.2 2.2 0 0 0 4 0" />
</Base>
