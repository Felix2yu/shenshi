<!-- 离线：被划掉的云——有网才有同步的活。 -->

<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <path d="M7.5 18.5h9.8a3.7 3.7 0 0 0 .7-7.3 5.6 5.6 0 0 0-3-3.5" />
  <path d="M6.9 7.2A5.6 5.6 0 0 0 6 11.2a3.7 3.7 0 0 0 1.5 7.3" />
  <path d="M4 4l16 16" />
</Base>
