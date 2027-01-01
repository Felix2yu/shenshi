<script lang="ts">
  import { cx } from '../ui';

  /** 副标题段间分隔点：两侧各 12px（gap 10px + px 2px）、45% 淡度，
   *  与段内普通空格「·」（约 4px）拉开差距，四段边界一眼可辨。 */
  let { className }: { className?: string } = $props();
</script>

<span aria-hidden="true" class={cx('px-0.5 text-ink-3/45 select-none', className)}>·</span>
