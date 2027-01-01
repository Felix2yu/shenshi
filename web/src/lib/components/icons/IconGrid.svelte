<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <!-- 四格 8×8 满幅（3→21，墨迹 82%）在页签里显大；缩到 7×7（墨迹 78%）
        与列表/看板/表格一档，格距微增保持疏密节奏 -->
  <rect x="3.5" y="3.5" width="7" height="7" rx="2" />
  <rect x="13.5" y="3.5" width="7" height="7" rx="2" />
  <rect x="3.5" y="13.5" width="7" height="7" rx="2" />
  <rect x="13.5" y="13.5" width="7" height="7" rx="2" />
</Base>
