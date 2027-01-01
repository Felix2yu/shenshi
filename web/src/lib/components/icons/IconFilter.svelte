<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <path d="M3.5 5.5h17l-6.5 7.6V20l-4-2v-4.9z" />
</Base>
