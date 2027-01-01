<!-- 表格：单元格网格。 -->

<script lang="ts">
  import Base from './Base.svelte';
  import type { IconProps } from './types';

  let props: IconProps = $props();
</script>

<Base {...props}>
  <!-- 外框 18×15 → 17.5×17.5 居中，墨迹归一 ~80×80%；分隔线保持三等分行 / 36%-67% 列 -->
  <rect x="3.25" y="3.25" width="17.5" height="17.5" rx="2" />
  <path d="M3.25 9.1h17.5M3.25 14.9h17.5M9.5 9.1v11.65M15 9.1v11.65" />
</Base>
