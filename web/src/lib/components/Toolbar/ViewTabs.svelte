<script lang="ts">
  import { useStore } from '../../../store/AppStore.svelte';
  import { cx } from '../ui';
  import { VIEW_TABS } from './shared';

  const store = useStore();
</script>

<!-- 视图页签：桌面档工具栏内联（移动档用底部标签栏 MobileTabBar）。 -->
<div
  role="group"
  aria-label="视图切换"
  class="flex items-center rounded-lg border border-line bg-surface p-0.5"
>
  {#each VIEW_TABS as v (v.key)}
    <button
      type="button"
      aria-label={v.label}
      aria-current={store.view === v.key ? 'page' : undefined}
      title={v.label}
      onclick={() => store.setView(v.key)}
      class={cx(
        'inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[0.78125rem] transition-colors',
        store.view === v.key ? 'bg-seal/12 font-medium text-seal' : 'text-ink-2 hover:text-ink'
      )}
    >
      <!-- CJK 字形墨迹中心比行盒中心低约 1px（字体度量），items-center 只保证盒居中，
          图标需光学下移 1px 才与文字墨迹对齐（4x 截图墨迹实测）。
          全体页签图标墨迹中心均近 viewBox 中心（统计柱状图已拔高归一），统一处理。 -->
      <v.icon size={13} class="translate-y-px" />
      <span>{v.label}</span>
    </button>
  {/each}
</div>
