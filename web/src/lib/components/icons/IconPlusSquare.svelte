<!-- 添加到主屏幕：方框中间一个加号。 -->

<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <rect x="4" y="4" width="16" height="16" rx="3.5" />
  <path d="M12 9v6" />
  <path d="M9 12h6" />
</Base>
