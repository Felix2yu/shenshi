<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <path
    d="M3.5 7.5A2 2 0 0 1 5.5 5.5h3.6a2 2 0 0 1 1.5.7l1 1.2h7A2 2 0 0 1 20.5 9.4v8.1a2 2 0 0 1-2 2H5.5a2 2 0 0 1-2-2z"
  />
</Base>
