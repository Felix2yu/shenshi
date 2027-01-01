<!-- 操作历史：表盘上倒着走的指针。 -->

<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1" />
  <path d="M3.5 4.5V9H8" />
  <path d="M12 8v4.4l3 1.8" />
</Base>
