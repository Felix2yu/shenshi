<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <!-- 三列加高至墨迹 ~80×80%（首列定高，次/末列按原比例 12/14），列宽 5.2→5、距边内收 -->
  <rect x="3.25" y="3.25" width="5" height="17.5" rx="1.8" />
  <rect x="9.5" y="3.25" width="5" height="12" rx="1.8" />
  <rect x="15.75" y="3.25" width="5" height="14" rx="1.8" />
</Base>
