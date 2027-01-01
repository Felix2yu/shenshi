<script lang="ts">
  import { useStore } from '../../store/AppStore.svelte';
  import { cx } from './ui';
  import { VIEW_TABS } from './Toolbar/shared';

  const store = useStore();
</script>

<!--
  移动端底部视图标签栏：视图切换下沉到拇指区，头部因此只需一行。
  data-app-footer：Popover 量测时把它从可用高度里扣掉（见 ui 的 Popover）。
  布局内占位（非 fixed），主内容区自然让出高度，不存在遮挡问题。
-->
<nav
  data-app-footer
  aria-label="视图切换"
  class="shrink-0 border-t border-line bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
>
  <div class="mx-auto flex max-w-[38rem]">
    {#each VIEW_TABS as v (v.key)}
      <button
        type="button"
        aria-current={store.view === v.key ? 'page' : undefined}
        onclick={() => store.setView(v.key)}
        class={cx(
          'flex h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 transition-colors',
          store.view === v.key ? 'text-seal' : 'text-ink-3 hover:text-ink'
        )}
      >
        <v.icon size={17} />
        <span
          class={cx('truncate text-[0.625rem] leading-none', store.view === v.key && 'font-medium')}
        >
          {v.label}
        </span>
      </button>
    {/each}
  </div>
</nav>
