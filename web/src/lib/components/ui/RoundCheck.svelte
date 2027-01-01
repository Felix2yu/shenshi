<script lang="ts">
  import { IconCheck } from '../icons';
  import { cx } from './shared';

  let {
    checked,
    onChange,
    color,
    size = 18,
    title,
    disabled
  }: {
    checked: boolean;
    onChange: (next: boolean) => void;
    color?: string;
    size?: number;
    title?: string;
    /** 请求在途时置灰并阻断重入（打卡这类操作连点会产生"记一次 + 撤一次"的竞态）。 */
    disabled?: boolean;
  } = $props();
</script>

<button
  type="button"
  {disabled}
  title={title ?? (checked ? '标记为未完成' : '标记为已完成')}
  aria-pressed={checked}
  onclick={(e) => {
    e.stopPropagation();
    onChange(!checked);
  }}
  class={cx(
    // .tap：手指上把热区补到 44px（不占布局，仅粗指针生效），圆圈本身照旧 18px
    'tap group/check relative grid shrink-0 place-items-center rounded-full border transition-all duration-200',
    checked ? 'border-transparent' : 'border-control-line hover:border-seal',
    disabled && 'cursor-not-allowed opacity-50'
  )}
  style="width: {size}px; height: {size}px; background: {checked
    ? color || 'var(--seal)'
    : 'transparent'}"
>
  <IconCheck
    size={size - 6}
    class={cx('text-white transition-opacity duration-150', checked ? 'opacity-100' : 'opacity-0')}
    stroke-width={2.6}
  />
</button>
