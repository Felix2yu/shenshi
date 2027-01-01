<!-- 刷新：环形箭头，尾端带一道短促的收笔。 -->

<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <path d="M20 12a8 8 0 1 1-2.6-5.9" />
  <path d="M20 4.2V9h-4.8" />
</Base>
