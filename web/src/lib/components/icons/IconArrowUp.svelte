<!-- 排序方向指示：升序。 -->

<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <path d="M12 19V5M6 11l6-6 6 6" />
</Base>
