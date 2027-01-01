<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <!-- 原柱高 6/12/9（墨迹高仅 57%）在页签里显小；按原比例拔高并加长基线
        （墨迹 ~80×78%），保持「落地」的柱状图形特征与三柱高低节奏 -->
  <path d="M3.2 20h17.6M7 20v-9M12 20V3M17 20v-12.5" />
</Base>
