<!-- 排序方向指示：降序。 -->

<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <path d="M12 5v14M18 13l-6 6-6-6" />
</Base>
