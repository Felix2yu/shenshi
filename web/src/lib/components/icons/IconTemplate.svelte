<!-- 模板：一张底稿加一枚复制角标。 -->

<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <rect x="3.5" y="4.5" width="13" height="13" rx="2.5" />
  <path d="M8 10.5h4M8 13.5h2.5" />
  <path d="M16.5 8.5h4v11a1.5 1.5 0 0 1-1.5 1.5H8" />
</Base>
