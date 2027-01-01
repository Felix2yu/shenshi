<!-- 品牌印章：朱砂方印里一个大「慎」字，隶变隶书体（@font-face 单子集，见 index.css）。
    不画内框线——32px 上那条 1px 的边只会让字显得更小。 -->

<script lang="ts">
  let { size = 34 }: { size?: number } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" focusable="false">
  <rect x="1.5" y="1.5" width="37" height="37" rx="9" fill="var(--seal)" />
  <text
    x="20"
    y="20"
    text-anchor="middle"
    dominant-baseline="central"
    font-size="27"
    fill="var(--seal-contrast)"
    font-family="ShenshiLishu, Libian SC, Baoli SC, Songti SC, serif"
  >
    慎
  </text>
</svg>
