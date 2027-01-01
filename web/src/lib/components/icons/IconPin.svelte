<!-- 图钉：置顶。稍微倾斜，才像真的钉在纸上。 -->

<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <path d="M9.5 3h5l-.8 5.2 3.3 3.3H7l3.3-3.3z" />
  <path d="M12 11.5V21" />
</Base>
