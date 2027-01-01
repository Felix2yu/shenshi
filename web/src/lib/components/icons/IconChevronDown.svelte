<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <path d="m5 9 7 7 7-7" />
</Base>
