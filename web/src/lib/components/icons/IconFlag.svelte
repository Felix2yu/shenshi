<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <path d="M6 21V4" />
  <path d="M6 5h9.5l-1.2 3.2L15.5 12H6" />
</Base>
