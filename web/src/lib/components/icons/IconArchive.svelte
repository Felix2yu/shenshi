<!-- 归档：带提手的收纳盒。 -->

<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <rect x="3" y="4" width="18" height="4.5" rx="1.5" />
  <path d="M4.8 8.5V19a1.5 1.5 0 0 0 1.5 1.5h11.4a1.5 1.5 0 0 0 1.5-1.5V8.5" />
  <path d="M10 12.5h4" />
</Base>
