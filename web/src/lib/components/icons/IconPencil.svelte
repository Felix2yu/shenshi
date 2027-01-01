<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17z" />
  <path d="m14.5 6.5 3 3" />
</Base>
