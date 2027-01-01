<script lang="ts">
  /**
   * 「慎始」主装配（原 App.tsx）。
   * 布局：左侧清单树 · 中间视图 · 右侧任务详情；晨省/日省/专注/提醒等覆盖层统一挂在最末。
   * 筛选状态收敛在 store 里（「保存的筛选」需要能直接改写它），此处只负责把它交给各视图。
   */
  import { installEscapeArbiter } from '../lib/escStack';
  import { applyFilter } from '../lib/filter';
  import { isModalLayerOpen } from '../lib/modalLayer.svelte';
  import { onSwRevalidated } from '../lib/offline';
  import { createPullToRefresh, pullArmed } from '../lib/touch.svelte';
  import { useStore } from '../store/AppStore.svelte';
  import { IconRefresh, SealLogo } from '../lib/components/icons';
  import InstallPrompt from '../lib/components/InstallPrompt.svelte';
  import LockScreen from '../lib/components/LockScreen.svelte';
  import AppOverlays from '../lib/components/Overlays.svelte';
  import Sidebar from '../lib/components/Sidebar.svelte';
  import { BatchBar, TaskListView } from '../lib/components/TaskViews';
  import TaskDetail from '../lib/components/TaskDetail.svelte';
  import { MobileTabBar, Toolbar } from '../lib/components/Toolbar';
  import { cx } from '../lib/components/ui';
  import type { Selection, Task, ViewKind } from '../types';

  const store = useStore();

  // iOS 上键盘弹出不缩布局视口，底部固定元素会被压在键盘下面：
  // 把键盘高度转成 CSS 变量，浮层抬起来、底部标签栏让位。
  let keyboardInset = $state(0);
  $effect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const hidden = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      keyboardInset = hidden > 80 ? Math.round(hidden) : 0;
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  });

  // 装成应用后没有刷新按钮，列表下拉即重新拉一次数据。
  const pull = createPullToRefresh({ onRefresh: () => store.reconcile(), enabled: true });
  // 弱网时 SW 先给了缓存，网络随后到位会通知一次：这时再对一次账，
  // 免得用户一直看着上次打开时的旧列表。
  $effect(() => onSwRevalidated(() => store.reconcile()));

  let navOpen = $state(false);
  // 窄屏（<lg，1024px）判定：抽屉的对话框语义只在这一档生效；
  // 768–1023px 的窄窗口/平板竖屏也归入移动档 —— 常驻侧栏会吃掉约四成宽度，
  // 主区被挤压、信息密度过低（2026-09-24 用户截图确认）。桌面档 ≥1024px。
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
  let drawerEl = $state<HTMLDivElement | null>(null);

  // document 上唯一的 Esc 仲裁器：让浮层之间的 Esc 处理"最上层优先"
  $effect(() => installEscapeArbiter());
  // 有弹窗打开时把背景标记为 inert
  const modalOpen = $derived(isModalLayerOpen());

  const visible = $derived(applyFilter(store.tasks, store.filters));
  const emptyKey = $derived(emptyKeyFor(store.selection));
  const detailId = $derived(store.selectedTaskId);

  const openTask = (t: Task) => store.setSelectedTask(t.id);
  const closeTask = () => store.setSelectedTask(null);

  // 切视图 / 清单时收起移动端抽屉，避免遮住内容
  $effect(() => {
    void store.selection;
    void store.view;
    navOpen = false;
  });

  // 视口回到桌面宽度（≥lg）时抽屉语义失效，收掉状态，避免残留 lg:static 的"幽灵对话框"
  $effect(() => {
    if (!isMobile) navOpen = false;
  });

  // 打开抽屉时把焦点移进去（对话框惯例），读屏用户能立刻感知"进入了导航层"
  $effect(() => {
    if (navOpen && isMobile) drawerEl?.focus();
  });

  function emptyKeyFor(selection: Selection): string {
    switch (selection.kind) {
      case 'smart':
        return selection.key;
      case 'list':
        return 'list';
      case 'folder':
        return 'folder';
      case 'tag':
        return 'tag';
      case 'search':
        return 'search';
    }
  }

  // 全局快捷键（与设置面板中的说明保持一致）。
  // 处理器在按键那一刻读 store（Svelte 闭包永远拿到最新值），无需随状态重挂监听。
  $effect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

      if (e.key === 'Escape') {
        // 输入中的 Esc 归输入组件自己处理（取消候选 / 还原草稿），不触发全局上下文动作。
        // 浮层（Modal / Popover）已在各自的层里消费并 stopPropagation，不会走到这里。
        if (typing) return;
        if (store.multiSelect) {
          store.clearSelected();
          return;
        }
        if (store.selectedTaskId !== null) {
          closeTask();
          return;
        }
        navOpen = false;
        return;
      }

      // 带修饰键的组合交给浏览器
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key.toLowerCase();
      if (key === '/') {
        e.preventDefault();
        document.getElementById('shenshi-search')?.focus();
        return;
      }

      const goView: Record<string, ViewKind> = {
        c: 'calendar',
        q: 'quadrant',
        b: 'board',
        s: 'stats',
        h: 'habits',
        f: 'focus'
      };
      if (key in goView) {
        e.preventDefault();
        store.setView(goView[key]);
        return;
      }

      if (key === 't' || key === 'i') {
        e.preventDefault();
        store.selectSmart(key === 't' ? 'today' : 'inbox');
        store.setView('list');
        return;
      }

      if (key === 'n') {
        e.preventDefault();
        store.setView('list');
        // 等列表渲染完成后再聚焦输入框
        window.setTimeout(() => document.getElementById('shenshi-quickadd')?.focus(), 0);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
</script>

{#if store.locked}
  <LockScreen />
{:else if store.loading}
  <div class="flex h-dvh w-full flex-col items-center justify-center gap-4 bg-paper text-ink">
    <SealLogo size={52} />
    <p class="brand-serif text-[0.9375rem] tracking-[0.14em] text-ink-2">慎始而敬终</p>
    <p class="text-[0.75rem] text-ink-3">正在整理今日的案头…</p>
  </div>
{:else}
  <div
    class="flex h-dvh w-full overflow-hidden bg-paper text-ink"
    data-keyboard={keyboardInset > 0 || undefined}
    style="--kb: {keyboardInset}px"
  >
    <!-- 有弹窗打开时让背景整体 inert：不可聚焦、也不被读屏读到。
         弹窗已 portal 到 body，不在此子树内，因此不受影响；
         提醒中心 / 专注指示 / Toast 等自绘浮层留在外面，仍可交互。 -->
    <div class="contents" inert={modalOpen}>
      <!-- 清单树：桌面（≥lg）常驻，窄屏为抽屉。
        抽屉态按对话框语义暴露给读屏（role=dialog + aria-modal），
        桌面常驻态不带任何角色，就是普通布局块。 -->
      <div
        id="shenshi-nav-drawer"
        bind:this={drawerEl}
        tabindex="-1"
        role={navOpen && isMobile ? 'dialog' : undefined}
        aria-modal={navOpen && isMobile ? true : undefined}
        aria-label="清单导航"
        class={navOpen
          ? 'pt-safe px-safe fixed inset-y-0 left-0 z-40 shadow-[var(--shadow-lg)] outline-none lg:static lg:z-auto lg:shadow-none'
          : 'hidden h-full lg:block'}
      >
        <Sidebar onCloseRequest={() => (navOpen = false)} />
      </div>
      {#if navOpen}
        <div
          class="fixed inset-0 z-30 bg-ink/25 backdrop-blur-[1px] lg:hidden"
          onclick={() => (navOpen = false)}
          aria-hidden="true"
        ></div>
      {/if}

      <!-- 主区。pt-safe 让内容避开状态栏（装成主屏幕应用后页面延伸到状态栏之下）；
        桌面浏览器里 env() 为 0，不留多余空白。 -->
      <main
        class="pt-safe relative flex min-w-0 flex-1 flex-col"
        aria-busy={store.tasksLoading || undefined}
      >
        <!-- 任务列表刷新指示：absolute 贴在工具栏上沿，不占布局、不加文案；
          aria-busy 一并告诉读屏「内容正在刷新」。 -->
        <div
          aria-hidden="true"
          class={cx(
            'pointer-events-none absolute inset-x-0 top-0 z-20 h-0.5 overflow-hidden transition-opacity duration-300',
            store.tasksLoading ? 'opacity-100' : 'opacity-0'
          )}
        >
          <div class="h-full w-1/3 animate-pulse bg-seal"></div>
        </div>

        <!-- 窄屏的汉堡入口直接并入工具栏标题行（见 Toolbar），不再单设一条顶栏 ——
          顶部 chrome 少占一行，标题/搜索/页签全部留在一条紧凑头部里。 -->

        <Toolbar
          filters={store.filters}
          onFilters={store.setFilters}
          onOpenNav={() => (navOpen = true)}
        />
        <!-- 多选批处理条全局挂一份：各视图（含看板/表格/四象限）进入多选后都能操作 -->
        <BatchBar />

        <div
          {...pull.handlers}
          class={store.view === 'list' || store.view === 'table'
            ? 'min-h-0 flex-1 overflow-y-auto'
            : 'min-h-0 flex-1 overflow-hidden'}
        >
          <!-- 下拉刷新的指示器：跟手的那一段高度就是下拉位移，
            越过阈值后文案从「下拉刷新」切成「松手刷新」。 -->
          {#if pull.distance > 0 || pull.refreshing}
            <div
              aria-hidden="true"
              class="pointer-events-none flex items-end justify-center overflow-hidden text-[0.6875rem] text-ink-3"
              style="height: {pull.refreshing ? 44 : pull.distance}px"
            >
              <span class={cx('flex items-center gap-1.5 pb-1.5', pull.refreshing && 'text-seal')}>
                <IconRefresh size={13} class={cx(pull.refreshing && 'animate-spin')} />
                {pull.refreshing ? '正在刷新…' : pullArmed(pull.distance) ? '松手刷新' : '下拉刷新'}
              </span>
            </div>
          {/if}

          <!-- 视图懒加载：首屏只打包「列表」这一条主路径，日历、看板、四象限、统计、习惯、
            表格、专注都在切过去时才下载（import() 落成独立 chunk）。加载期不写文案、
            不抖动，就是一段空白 —— 闪一句「加载中」反而更吵。 -->
          {#if store.view === 'list'}
            <TaskListView tasks={visible} onOpen={openTask} {emptyKey} />
          {:else if store.view === 'table'}
            {#await import('../lib/components/TableView.svelte') then m}
              <m.default tasks={visible} onOpen={openTask} />
            {/await}
          {:else if store.view === 'board'}
            {#await import('../lib/components/BoardView.svelte') then m}
              <m.default onOpen={openTask} filter={store.filters} />
            {/await}
          {:else if store.view === 'calendar'}
            {#await import('../lib/components/CalendarView.svelte') then m}
              <m.default onOpen={openTask} filter={store.filters} />
            {/await}
          {:else if store.view === 'quadrant'}
            {#await import('../lib/components/QuadrantView.svelte') then m}
              <m.default onOpen={openTask} filter={store.filters} />
            {/await}
          {:else if store.view === 'habits'}
            {#await import('../lib/components/HabitsView.svelte') then m}
              <m.default />
            {/await}
          {:else if store.view === 'focus'}
            {#await import('../lib/components/FocusView.svelte') then m}
              <m.default />
            {/await}
          {:else}
            {#await import('../lib/components/StatsView.svelte') then m}
              <m.default />
            {/await}
          {/if}
        </div>

        <!-- 移动端底部视图标签栏（lg:hidden）：视图切换下沉到拇指区，
          布局内占位，主内容区自然让出高度。 -->
        <MobileTabBar />

        <!-- data-app-footer：Popover 量测时要把常驻底栏从可用高度里扣掉，
          否则浮层向下展开停在它下面等于被遮住（见 ui 的 Popover）。
          底部标签栏与这条状态栏都带 data-app-footer，但同一时刻只有一个可见
          （标签栏 lg:hidden / 状态栏 hidden lg:flex），量测取可见者的高度。 -->
        <footer
          data-app-footer
          class="hidden shrink-0 items-center gap-3 border-t border-line px-5 py-1.5 text-[0.65625rem] text-ink-3 lg:flex"
        >
          <span>
            {store.boot?.app ?? '慎始'} · {store.boot?.motto ?? '慎始而敬终，行稳致远'}
          </span>
          <span class="ml-auto tabular-nums">
            {visible.filter((t) => t.status !== 'done').length} 待办 / 共 {visible.length} 项
          </span>
          <span class="text-ink-3/70">按 / 搜索 · Esc 退出</span>
        </footer>
      </main>

      <!-- 任务详情：桌面（≥lg）右栏，窄屏整屏浮层（自带关闭按钮，无需顶栏兜底） -->
      {#if detailId !== null}
        <div
          class="fixed inset-0 z-30 bg-ink/20 lg:hidden"
          onclick={closeTask}
          aria-hidden="true"
        ></div>
        <div
          role="dialog"
          aria-modal="true"
          aria-label="任务详情"
          class="pt-safe fixed inset-y-0 right-0 z-40 w-full max-w-[400px] lg:static lg:z-auto lg:w-auto lg:max-w-none"
        >
          <TaskDetail taskId={detailId} onClose={closeTask} />
        </div>
      {/if}
    </div>
    <AppOverlays />
    <!-- 装成主屏幕应用的引导：只在未安装时浮出，关掉后一个月内不再提 -->
    <InstallPrompt />
  </div>
{/if}
