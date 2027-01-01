<!-- 连续坚持：一簇火苗。 -->

<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <path
    d="M12 3.5c3 3.2 5.5 5.8 5.5 9.3a5.5 5.5 0 1 1-11 0c0-1.9.8-3.4 2-4.8.3 1.5 1 2.4 2 2.9-.3-2.9.3-5.4 1.5-7.4z"
  />
</Base>
