<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <path d="M7 4v16M7 20l-3-3M17 20V4M17 4l3 3" />
</Base>
