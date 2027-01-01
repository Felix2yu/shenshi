<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <path d="M12 4.5 21 19.5H3z" />
  <path d="M12 10v4M12 17h.01" />
</Base>
