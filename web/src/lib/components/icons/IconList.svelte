<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <!-- 行距拉开到 8.5、横线延长、圆点左移：墨迹归一到 ~80×80%，与页签图标群一致 -->
  <path d="M8 3.5h12.75M8 12h12.75M8 20.5h12.75" />
  <circle cx="3.6" cy="3.5" r="1.2" fill="currentColor" stroke="none" />
  <circle cx="3.6" cy="12" r="1.2" fill="currentColor" stroke="none" />
  <circle cx="3.6" cy="20.5" r="1.2" fill="currentColor" stroke="none" />
</Base>
