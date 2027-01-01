<script lang="ts">
  import type { Snippet } from 'svelte';
  import { fromAction } from 'svelte/attachments';

  import { escapeLayer } from '../../escStack';
  import { FOCUSABLE, cx, portal } from './shared';

  let {
    open,
    onClose,
    children,
    align = 'left',
    side = 'bottom',
    width,
    className,
    menu = false
  }: {
    open: boolean;
    onClose: () => void;
    children?: Snippet;
    align?: 'left' | 'right' | 'center';
    side?: 'bottom' | 'top';
    width?: number;
    className?: string;
    /**
     * 菜单型浮层：打开时把焦点落到第一项，关闭时归还给触发元素。
     * 默认关闭 —— 快速添加的候选列表正相反，抢走 input 焦点会打断输入。
     */
    menu?: boolean;
  } = $props();

  let panelEl = $state<HTMLDivElement | null>(null);
  let hostEl: HTMLSpanElement | null = null;

  // 实际生效的方向、高度上限与落点。
  // 浮层用 fixed + portal 挂到 body，尺寸只有打开后才量得到；行靠近视口底部时
  // 向下展开会溢出视口（要滚动页面才看得到），而上方的空白常常还很充裕。
  // 打开时量一次，按四档决策：本侧放得下 → 不动；另一侧放得下 → 翻转；
  // 两侧都放不下但整屏装得下 → 贴住空间更大一侧的视口边界一次显示完（不加滚动条）；
  // 整屏也装不下 → 收窄 + 内部滚动（同原生 <select> 的弹层）。
  //
  // 为什么必须 `fixed` + portal 挂到 body：
  // 1) 任务列表等容器是 `overflow-y-auto` 的滚动区，`absolute` 浮层会被它裁剪 ——
  //    向上翻转后超出容器上沿的部分直接不渲染（DOM 量着 696px 完整、渲染只剩半截）；
  // 2) 只改 fixed 还不够：`Toolbar` 的 header 带 `backdrop-blur`，`filter` 类属性会
  //    让后代 fixed 元素以它为包含块，于是"视口坐标"被整体偏移（实测 left 写 1141、
  //    实际落在 1460，飞出视口）。
  // 挂到 body 之下，两件事一起解决：祖先的 overflow 与 filter 都管不着它。
  //
  // 锚点取原位占位元素的 parentElement —— portal 之后面板的 parentElement 是 body，
  // 拿不到"触发按钮所在的那个容器"，故在渲染位置留一个 display:none 的标记。
  // 一次性快照：本地编辑态只在挂载时取一次 prop，之后不跟随 prop 变化
  // （与 $state 初值语义相同；包一层箭头让编译器确认这是初值读取，不触发
  //  state_referenced_locally 警告）
  const initialSide = (() => side)();
  let pos = $state<{ side: 'bottom' | 'top'; maxHeight?: number; top?: number; left?: number }>({
    side: initialSide
  });

  /**
   * 浮层定位样式。数值必须补 `px`：`top: 869` 是非法 CSS，浏览器会把整条声明丢掉，
   * 浮层于是掉到 body 末尾的静态位置（视口外）—— React 版由框架自动补单位，
   * 迁移到 Svelte 的字符串 style 后必须自己写。
   */
  const px = (v: number | undefined, fallback: string) => (v === undefined ? fallback : `${v}px`);
  const panelStyle = $derived(
    `width: ${px(width, 'auto')}; top: ${px(pos.top, 'auto')}; left: ${px(pos.left, 'auto')}; max-height: ${px(pos.maxHeight, 'none')}; visibility: ${pos.top === undefined ? 'hidden' : 'visible'}`
  );

  // 量测在 DOM 更新之后、浏览器绘制之前完成（Svelte 的 $effect 在微任务里跑，
  // 先于绘制，等价 React 的 useLayoutEffect），配合 visibility 兜底，
  // 极端情况下第一帧也不会画在视口左上角。
  $effect(() => {
    if (!open) return;
    if (!panelEl) return;
    const el = panelEl;
    const place = () => {
      // fixed 元素的 offsetParent 恒为 null，锚点取原位标记的父元素
      //（调用方把 Popover 放在触发按钮旁边，父元素通常就是按钮的包裹容器）。
      const anchor = hostEl?.parentElement ?? null;
      const a = anchor?.getBoundingClientRect();
      if (!a) return;
      const GAP = 6;
      const EDGE = 8; // 与视口边缘的安全距离
      // 底部常驻栏是布局内的行（不是浮层），浮层停到它下面等于被它遮住，让出来。
      // 页面有两条：移动端底部标签栏 + 桌面端状态栏，同一时刻只有一条可见
      // （不可见的 offsetHeight 为 0），取可见者中最大的高度。
      let footerH = 0;
      document.querySelectorAll<HTMLElement>('[data-app-footer]').forEach((f) => {
        if (f.offsetHeight > footerH) footerH = f.offsetHeight;
      });
      const topLimit = EDGE;
      const bottomLimit = window.innerHeight - footerH - EDGE;
      // 触发元素可能只露出一部分、甚至完全滚出视口：两侧空间一律以视口为界先夹紧，
      // 否则会把屏幕外的空隙算成可用空间，菜单被摆到视口外（实测踩过：700 高的视口里
      // 菜单落到了 714，压在状态栏外面）。
      const anchorTop = Math.min(Math.max(a.top, topLimit), bottomLimit);
      const anchorBottom = Math.min(Math.max(a.bottom, topLimit), bottomLimit);
      const below = Math.max(0, bottomLimit - anchorBottom - GAP);
      const above = Math.max(0, anchorTop - GAP - topLimit);
      const band = bottomLimit - topLimit; // 视口整体可用的纵向空间
      // scrollHeight 不受 maxHeight 影响，始终是内容完整高度（外加上下各 1px 边框）
      const natural = el.scrollHeight + 2;
      const space = (s: 'bottom' | 'top') => (s === 'bottom' ? below : above);
      const firstSpace = space(side);
      const other: 'bottom' | 'top' = side === 'bottom' ? 'top' : 'bottom';
      const otherSpace = space(other);
      const roomier = otherSpace > firstSpace ? other : side;

      let chosen: 'bottom' | 'top';
      let maxHeight: number | undefined;
      if (natural <= firstSpace) {
        chosen = side; // 首选侧本来就放得下，不打扰
      } else if (natural <= otherSpace) {
        chosen = other; // 翻到另一侧即可完整显示
      } else if (natural <= band) {
        // 两侧都放不下、但整屏装得下：贴住空间更大那一侧的视口边界，一次显示完。
        // 这里**不**收窄加滚动条 —— 屏幕明明还有位置，把内容藏进滚动区是下策
        //（用户反馈点）。代价是菜单会盖住触发元素一部分：菜单比两侧空隙都高，
        // 又必须整体可见，这个重叠避不开。
        chosen = roomier;
      } else {
        // 整屏也装不下，只能在空间更大的一侧收窄并内部滚动。
        chosen = roomier;
        maxHeight = space(chosen);
      }
      // 统一按「贴边 + 夹紧」求落点：normal 情况下就是紧贴触发元素的 GAP 处，
      // 空间不足时自然退化为贴住该侧的视口边界，且任何分支都不会落到视口外。
      // （anchor 已先按视口夹紧，故触发元素半露/滚出视口时也算得对。）
      const height = maxHeight ?? natural;
      const unclamped = chosen === 'bottom' ? anchorBottom + GAP : anchorTop - GAP - height;
      const top = Math.round(Math.min(Math.max(unclamped, topLimit), bottomLimit - height));
      // 水平位置也显式算：fixed 之后 right-0 / left-1/2 这些类是相对视口而非锚点，
      // 语义会错。顺带夹紧左右边缘，窄屏下不会有一半伸到屏幕外。
      const w = el.offsetWidth;
      const rawLeft =
        align === 'right'
          ? a.right - w
          : align === 'center'
            ? a.left + a.width / 2 - w / 2
            : a.left;
      const left = Math.round(
        Math.min(Math.max(rawLeft, EDGE), Math.max(EDGE, window.innerWidth - w - EDGE))
      );
      const next = { side: chosen, maxHeight, top, left };
      // 值相同就不回写，避免与 ResizeObserver 互相触发
      if (
        pos.side !== next.side ||
        pos.maxHeight !== next.maxHeight ||
        pos.top !== next.top ||
        pos.left !== next.left
      ) {
        pos = next;
      }
    };
    let raf = 0;
    const schedule = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        place();
      });
    };
    place();
    // 内容高度会变（候选列表随输入增减），滚动与缩放也会改变可用空间 —— 都要重算。
    const ro = new ResizeObserver(schedule);
    ro.observe(el);
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
    };
  });

  // 点击外部关闭。延后一拍再监听，避免触发按钮自身的 click 立即把浮层关掉。
  // 包一层箭头：onClose 不进依赖，事件触发时才取最新值。
  $effect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (panelEl && !panelEl.contains(e.target as Node)) onClose();
    };
    const t = window.setTimeout(() => document.addEventListener('mousedown', onDown), 0);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener('mousedown', onDown);
    };
  });

  // 菜单型浮层把焦点接管过来，并在关闭时归还触发元素。
  // 非菜单浮层（快速添加候选等）**不**动焦点，否则会破坏正在进行的输入与光标跟踪。
  $effect(() => {
    if (!open || !menu) return;
    const prev = document.activeElement as HTMLElement | null;
    panelEl?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    return () => {
      // 浮层卸载会把焦点丢回 body，此时才归还；用户若已把焦点移到别处，就不去抢。
      const active = document.activeElement;
      if ((!active || active === document.body) && prev) prev.focus();
    };
  });

  // Esc 交给全局仲裁栈：焦点通常停在触发按钮上（不在浮层内），
  // 无法靠容器 keydown 捕获，只能注册到栈里、由仲裁器保证"只关最上面一层"。
  $effect(() => escapeLayer(open, () => onClose()));
</script>

<!--
  原位标记：portal 之后面板的 parentElement 是 body，拿不到"触发按钮所在的容器"，
  所以在这里留一个零尺寸、display:none 的锚点标记（`hidden` 不参与布局也不进无障碍树）。
-->
<span bind:this={hostEl} class="hidden" aria-hidden="true"></span>
{#if open}
  <!-- 落点全部由 style 精确给出（top / left / maxHeight 可能同时有值）。
       挂在 body 下的 fixed 元素，纵横向都是视口坐标。
       量测在 effect.pre 里、paint 之前完成；visibility 兜底首帧。 -->
  <div
    bind:this={panelEl}
    class={cx(
      'fixed z-40 rounded-xl border border-line bg-surface p-2 shadow-[var(--shadow-md)]',
      // 翻转时改用纯淡入：animate-rise 带 translateY(6px)，方向反了会看着别扭
      pos.side === side ? 'animate-rise' : 'animate-fade-in',
      // 仅当整屏也装不下时才收窄 + 内部滚动
      pos.maxHeight !== undefined && 'overflow-y-auto',
      className
    )}
    style={panelStyle}
    {@attach fromAction(portal)}
  >
    {@render children?.()}
  </div>
{/if}
