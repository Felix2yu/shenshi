<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <!-- 大星横半径 +8%、整体回中（原墨迹中心 x≈13.05 偏右）：归一 ~80×80%；
        各向异性仅 8%，描边畸变 <0.1px，无需补偿 -->
  <g transform="translate(12 12.3) scale(1.08 0.97) translate(-13.05 -12.3)">
    <path d="M12 3.5 13.6 9 19 10.6 13.6 12.2 12 17.7 10.4 12.2 5 10.6 10.4 9z" />
    <path d="M18.5 16.5l.6 2 2 .6-2 .6-.6 2-.6-2-2-.6 2-.6z" />
  </g>
</Base>
