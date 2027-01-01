<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <path d="M4 7h4M4 12h4M4 17h4M11 7h9M11 12h9M11 17h6" />
</Base>
