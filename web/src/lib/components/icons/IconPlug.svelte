<!-- 集成：两个互相咬合的端点。 -->

<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <path d="M9 3v5M15 3v5" />
  <path d="M6.5 8h11v3.5a5.5 5.5 0 0 1-11 0z" />
  <path d="M12 17v4" />
</Base>
