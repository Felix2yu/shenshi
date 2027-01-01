<!-- iOS 分享面板：方框带上箭头。 -->

<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <path d="M12 3v11" />
  <path d="M8 7l4-4 4 4" />
  <path d="M6 13v6a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-6" />
</Base>
