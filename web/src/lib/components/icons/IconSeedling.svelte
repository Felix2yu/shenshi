<!-- 习惯：一株破土的芽，取「积日成习」之意。 -->

<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <!-- 原绘制内容仅占 viewBox ~50%（x 6.4-17.6 / y 7.2-20），在等尺寸图标中显小；
        以内容中心 (12,13.6) 放大（x 1.51 / y 1.4）到 ~80×79% 占比，描边按 y 向比例补偿以
        保持与其他图标一致的笔画视觉重量 -->
  <g transform="translate(12 13.6) scale(1.51 1.4) translate(-12 -13.6)" stroke-width={1.7 / 1.4}>
    <path d="M12 20v-7" />
    <path d="M12 13c0-3.3-2.4-5.8-5.6-5.8C6.4 10.5 8.8 13 12 13z" />
    <path d="M12 13c0-3.3 2.4-5.8 5.6-5.8C17.6 10.5 15.2 13 12 13z" />
    <path d="M7.5 20h9" />
  </g>
</Base>
