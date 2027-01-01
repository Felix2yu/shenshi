<script module>
  // 模块级计数：同一面板里多行 Row 的 labelledby id 必须互不重复。
  const counter = { n: 0 };
</script>

<script lang="ts">
  import type { Component, Snippet } from 'svelte';
  import type { IconProps } from '../icons/types';

  // 左侧「状态 / 日期 / 优先级」这类标签原先只是个 span，屏幕阅读器读到右侧
  // 那串按钮时无从知道它们属于哪个属性。用 group + labelledby 把可见标签
  // 提升为这组控件的可访问名（可见文本即名称，不额外造词）。
  const labelId = `shenshi-row-${(counter.n += 1)}`;

  let {
    label,
    icon: Icon,
    children
  }: {
    label: string;
    icon: Component<IconProps>;
    children?: Snippet;
  } = $props();
</script>

<div role="group" aria-labelledby={labelId} class="flex items-start gap-3">
  <span
    id={labelId}
    class="mt-1 inline-flex w-[62px] shrink-0 items-center gap-1.5 text-[0.71875rem] text-ink-3"
  >
    <Icon size={13} />
    {label}
  </span>
  <div class="min-w-0 flex-1">{@render children?.()}</div>
</div>
