<!-- 撤销：回头箭。 -->

<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <path d="M4 9h9.5a5.5 5.5 0 0 1 0 11H8" />
  <path d="M7.5 5.5 4 9l3.5 3.5" />
</Base>
