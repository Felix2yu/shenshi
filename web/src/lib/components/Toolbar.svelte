<script lang="ts">
  /**
   * 顶栏。
   * 移动档（<1024px）：单行紧凑头部 —— 抽屉入口 / 标题+待办计数 / 搜索·筛选·排序·多选，
   * 全部一次点击可达；视图切换下沉到底部标签栏（MobileTabBar），搜索点图标展开整行。
   * 桌面档（≥1024px）：原有布局（标题+副标题 / 常驻搜索 / 视图页签 / 操作按钮）不动。
   */
  import { footnoteOfTheDay } from '../../lib/quotes';
  import { fullDate, greeting, todayStr } from '../../lib/date';
  import {
    describeFilter,
    isFilterActive,
    applyFilter,
    EMPTY_FILTER,
    type TaskFilter
  } from '../../lib/filter';
  import { useStore } from '../../store/AppStore.svelte';
  import { IconCheck, IconCloudOff, IconList, IconRefresh, IconSearch, IconX } from './icons';
  import { SearchBar } from './TaskViews';
  import { IconButton } from './ui';
  import FilterControl from './Toolbar/FilterControl.svelte';
  import SortControl from './Toolbar/SortControl.svelte';
  import SubSep from './Toolbar/SubSep.svelte';
  import TodayFocusStrip from './Toolbar/TodayFocusStrip.svelte';
  import ViewTabs from './Toolbar/ViewTabs.svelte';
  import { SCOPED_VIEWS, SMART_SUBTITLE, SMART_TITLE, folderNameById } from './Toolbar/shared';

  let {
    filters,
    onFilters,
    onOpenNav
  }: {
    filters: TaskFilter;
    onFilters: (f: TaskFilter) => void;
    /** 窄屏（<lg）打开清单抽屉；桌面端汉堡不渲染。 */
    onOpenNav?: () => void;
  } = $props();

  const store = useStore();

  // 与 App 的抽屉语义同一口径：<1024px 都算移动档
  let isMobile = $state(false);
  $effect(() => {
    const mq = window.matchMedia('(max-width: 1023px)');
    const onChange = () => {
      isMobile = mq.matches;
    };
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  });
  let mobileSearchOpen = $state(false);
  // 视口回到桌面档时收起移动搜索行，避免残留状态
  $effect(() => {
    if (!isMobile) mobileSearchOpen = false;
  });

  const title = $derived.by(() => {
    const { keyword, view, selection, lists, tags } = store;
    if (keyword.trim()) return `搜索「${keyword.trim()}」`;
    if (view === 'board') return '看板';
    if (view === 'table') return '表格';
    if (view === 'calendar') return '日历';
    if (view === 'quadrant') return '四象限';
    if (view === 'focus') return '专注 · 番茄钟';
    if (view === 'habits') return '习惯打卡';
    if (view === 'stats') return '统计与复盘';
    if (selection.kind === 'smart') return SMART_TITLE[selection.key];
    if (selection.kind === 'list') return lists.find((l) => l.id === selection.id)?.name ?? '清单';
    if (selection.kind === 'folder') return '分组';
    if (selection.kind === 'tag') return `#${tags.find((t) => t.id === selection.id)?.name ?? ''}`;
    return '搜索结果';
  });

  const subtitle = $derived.by(() => {
    const { keyword, view, selection, lists, folders } = store;
    if (keyword.trim()) return '在标题与备注中查找';
    if (view === 'calendar') return '按月或按周查看安排，可拖动任务改期';
    if (view === 'quadrant') return '按重要与紧急程度分配精力';
    if (view === 'board') return '横向铺开，按维度分组查看';
    if (view === 'table') return '一眼看尽全部字段，可点列头排序';
    if (view === 'habits') return '日日不断之功，连续与积累都记在这张轨迹上';
    if (view === 'stats') return '数据与复盘，日计不足，岁计有余';
    if (selection.kind === 'smart') return SMART_SUBTITLE[selection.key];
    if (selection.kind === 'list') {
      const l = lists.find((x) => x.id === selection.id);
      if (!l?.folderId) return '独立清单';
      const name = folderNameById(folders, l.folderId);
      return name ? `分组 · ${name}` : '分组内清单';
    }
    if (selection.kind === 'tag') return '按标签横向串联的任务';
    return '';
  });

  /**
   * 看板 / 表格 / 日历 / 四象限都直接吃 store 里「按当前选择过滤后」的 tasks，
   * 也就是它们各自带着一个作用域。顶部把这层作用域显式写出来，
   * 用户才不会默认「切到四象限就是在看全部任务」。
   */
  const scopeLabel = $derived.by(() => {
    const { selection, lists, folders, tags } = store;
    if (selection.kind === 'smart') return SMART_TITLE[selection.key];
    if (selection.kind === 'list') return lists.find((l) => l.id === selection.id)?.name ?? '清单';
    if (selection.kind === 'folder')
      return folders.find((f) => f.id === selection.id)?.name ?? '分组';
    if (selection.kind === 'tag') return `#${tags.find((t) => t.id === selection.id)?.name ?? ''}`;
    return '';
  });

  const openCount = $derived(store.tasks.filter((t) => t.status !== 'done').length);
  const doneCount = $derived(store.tasks.filter((t) => t.status === 'done').length);
  const hitCount = $derived(applyFilter(store.tasks, filters).length);

  // version随每次写操作对账自增：借它让「每日引文」在数据变化时顺带刷新，
  // 口径与原 React 版「每次渲染重算」对齐（无依赖的 $derived 只算一次）。
  const footnote = $derived.by(() => {
    const _version = store.version; // 借写操作对账的自增触发刷新（口径同原 React 的每次渲染重算）
    return footnoteOfTheDay();
  });
</script>

{#snippet multiSelectButton()}
  <IconButton
    icon={IconCheck}
    label={store.multiSelect ? '退出多选' : '多选'}
    active={store.multiSelect}
    onclick={() => store.setMultiSelect(!store.multiSelect)}
  />
{/snippet}

<!-- data-app-header：右上角更新提示卡片的定位基准（量它的下沿，别压住视图页签） -->
<header
  data-app-header
  class="relative z-30 shrink-0 border-b border-line bg-paper/85 backdrop-blur"
>
  {#if isMobile}
    <div class="px-3">
      <!-- 单行头部：汉堡 + 标题/计数 + 搜索·筛选·排序·多选，一行承载全部高频操作 -->
      <div class="flex h-13 items-center gap-1">
        {#if onOpenNav}
          <IconButton
            icon={IconList}
            label="清单"
            onclick={onOpenNav}
            aria-controls="shenshi-nav-drawer"
          />
        {/if}
        <h1
          class="brand-serif min-w-0 flex-1 truncate text-[1.1875rem] leading-7 font-semibold text-ink"
        >
          {title}
        </h1>
        {#if (store.view === 'list' || store.view === 'board' || store.view === 'table') && !store.keyword.trim()}
          <span class="shrink-0 text-[0.6875rem] text-ink-3 tabular-nums">
            {openCount} 待办
          </span>
        {/if}
        <IconButton
          icon={IconSearch}
          label={mobileSearchOpen ? '收起搜索' : '搜索'}
          active={mobileSearchOpen || !!store.keyword.trim()}
          aria-expanded={mobileSearchOpen}
          onclick={() => (mobileSearchOpen = !mobileSearchOpen)}
        />
        <FilterControl {filters} {onFilters} />
        {#if store.view === 'list' || store.view === 'table'}<SortControl />{/if}
        {@render multiSelectButton()}
      </div>
      <!-- 搜索展开行：点图标展开并自动聚焦；有词时图标保持高亮提示 -->
      {#if mobileSearchOpen}
        <div class="pb-2.5">
          <SearchBar autoFocus className="h-10 w-full" />
        </div>
      {/if}
    </div>
  {:else}
    <!-- 桌面档：原有布局原样保留 -->
    <div class="px-5 pt-3.5">
      <div class="flex flex-wrap items-start gap-x-3 gap-y-2">
        <div class="min-w-[12rem] flex-1">
          <div class="flex min-w-0 items-center gap-1.5">
            <h1
              class="brand-serif min-w-0 truncate text-[1.3125rem] leading-7 font-semibold text-ink"
            >
              {title}
            </h1>
          </div>
          <!-- 副标题四段（导语/计数/日期/引文）之间用独立分隔点：比段内的「·」（如
              「日期 · 午安」「诗经·大雅」）更宽更淡，段间边界才不会糊成一片 -->
          <p
            class="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-2 text-[0.71875rem] text-ink-3"
          >
            <span>{subtitle}</span>
            {#if SCOPED_VIEWS.includes(store.view) && scopeLabel}
              <SubSep />
              <span class="text-ink-3/80">范围：{scopeLabel}</span>
            {/if}
            {#if store.view === 'list' || store.view === 'board' || store.view === 'table'}
              <SubSep />
              <span class="text-ink-3/80">
                待办 {openCount}
                {doneCount ? ` · 已完成 ${doneCount}` : ''}
              </span>
            {/if}
            <SubSep className="hidden xl:inline" />
            <span class="hidden xl:inline">
              {fullDate(todayStr())} · {greeting()}
            </span>
            <!-- 每日引文：并入副标题行尾。实测（fontScale 1.2）需视口 ≥1856px 才能单行容纳
                （侧栏 266 + 副标题 667 + 页签块 871 + 边距），断点取 1880 留余量；
                更窄的桌面不显示——纯装饰，不值得为它折行占高。 -->
            <SubSep className="hidden min-[1880px]:inline" />
            <span class="hidden text-ink-3/70 min-[1880px]:inline">
              {footnote.text} · {footnote.source}
            </span>
          </p>
        </div>

        <div class="flex w-auto flex-none flex-nowrap items-center gap-2">
          <SearchBar className="flex-none" />
          <ViewTabs />
          <div class="flex items-center gap-2">
            <FilterControl {filters} {onFilters} />
            {#if store.view === 'list' || store.view === 'table'}<SortControl />{/if}
            {@render multiSelectButton()}
          </div>
        </div>
      </div>
    </div>
  {/if}

  <div class="px-3 lg:px-5">
    <!-- 状态条。都不常驻：条件不满足时一行高度都不占。
        顺序按「要用户动手的排前面」——同步待办要用户点（离线时）或只是告知。
        「有新版本」不占这里：它走右上角浮卡片（见 Overlays 的 UpdateToast），
        一年碰不上几次的事，塞在状态条里等于没提示。 -->

    {#if !store.online || store.pendingSync > 0}
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1 pt-2 pb-2 text-[0.71875rem]">
        {#if !store.online}
          <span class="inline-flex items-center gap-1.5 text-p-high">
            <IconCloudOff size={12} />
            当前离线
          </span>
        {/if}
        {#if store.pendingSync > 0}
          {#if store.online}
            <span class="inline-flex items-center gap-1.5 text-p-high">
              <IconCloudOff size={12} />
              {store.pendingSync} 项待同步
            </span>
          {:else}
            <span class="text-p-high">{store.pendingSync} 项待同步</span>
          {/if}
          <span class="text-ink-3">
            {store.online ? '正在与服务器对账' : '仍可查看、新建与完成，联网后自动同步'}
          </span>
        {:else}
          <span class="text-ink-3">仍可查看、新建与完成，联网后自动同步</span>
        {/if}
        {#if store.online && store.pendingSync > 0}
          <button
            type="button"
            onclick={() => void store.syncNow()}
            class="inline-flex items-center gap-1 text-p-high hover:underline"
          >
            <IconRefresh size={11} />
            立即同步
          </button>
        {/if}
      </div>
    {/if}

    <!-- 今日重点 -->
    {#if store.view === 'list' && store.selection.kind === 'smart' && (store.selection.key === 'today' || store.selection.key === 'all')}
      <TodayFocusStrip />
    {/if}

    <!-- 筛选生效提示（无筛选时不占任何行：每日引文已并入副标题行尾） -->
    {#if isFilterActive(filters)}
      <div class="flex items-center gap-2 pt-2 pb-2">
        <span class="text-[0.71875rem] text-ink-3">
          已筛选：{describeFilter(filters, store.tags)} · 命中 {hitCount} 项
        </span>
        <button
          type="button"
          onclick={() => onFilters(EMPTY_FILTER)}
          class="inline-flex items-center gap-1 text-[0.71875rem] text-seal hover:underline"
        >
          <IconX size={11} />
          清除
        </button>
      </div>
    {/if}
  </div>
</header>
