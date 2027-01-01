<!-- 下载 / 安装到本机：向下箭头落进托盘。 -->

<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <path d="M12 4v10" />
  <path d="M8 10l4 4 4-4" />
  <path d="M5 19h14" />
</Base>
