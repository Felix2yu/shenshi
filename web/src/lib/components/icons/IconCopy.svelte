<!-- 复制：两张叠起来的纸。 -->

<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <rect x="9" y="9" width="11.5" height="11.5" rx="2" />
  <path d="M15 6.2V5.5A1.5 1.5 0 0 0 13.5 4H5.5A1.5 1.5 0 0 0 4 5.5v8A1.5 1.5 0 0 0 5.5 15h.7" />
</Base>
