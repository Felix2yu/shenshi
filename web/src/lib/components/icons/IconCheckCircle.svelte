<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <circle cx="12" cy="12" r="9" />
  <path d="M8 12.4 10.8 15 16 9.6" />
</Base>
