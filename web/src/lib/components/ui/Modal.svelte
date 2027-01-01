<script module>
  // 模块级计数：同一时刻两个弹窗（嵌套确认等）不能拿到同一个 labelledby id
  const modalCounter = { n: 0 };
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import { fromAction } from 'svelte/attachments';

  import { escapeLayer } from '../../escStack';
  import { popModalLayer, pushModalLayer } from '../../modalLayer.svelte';
  import { IconX } from '../icons';
  import IconButton from './IconButton.svelte';
  import { FOCUSABLE, portal } from './shared';

  let {
    open,
    onClose,
    title,
    subtitle,
    children,
    footer,
    width = 560,
    role = 'dialog'
  }: {
    open: boolean;
    onClose: () => void;
    /** 标题：纯文本直接传字符串；带图标的标题用 `{#snippet title()}…{/snippet}`。 */
    title: string | Snippet;
    subtitle?: string;
    children?: Snippet;
    footer?: Snippet;
    width?: number;
    role?: 'dialog' | 'alertdialog';
  } = $props();

  let dialogEl: HTMLDivElement | null = $state(null);
  let restoreEl: HTMLElement | null = null;
  const id = `shenshi-modal-${(modalCounter.n += 1)}`;

  // 弹层计数：应用主内容据此进入 inert（不可聚焦、不被读屏读到）。
  // 同时锁定 body 滚动；多层弹层嵌套时每层恢复自己保存的 overflow 值。
  $effect(() => {
    if (!open) return;
    pushModalLayer();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      popModalLayer();
      document.body.style.overflow = previousOverflow;
    };
  });

  // Esc：注册到仲裁栈（栈顶优先），**不依赖焦点位置**。
  // 早先是在对话框容器上监听 keydown —— 只有焦点仍在弹窗内才收得到。
  // 而焦点是会跑掉的：最典型的是点了行内「完成」，那一行随即消失，
  // 焦点落回 <body>，此后 Esc 无人接管，弹窗关不掉（2026-09-24 CI 冒烟实测）。
  // 包一层箭头：onClose 不进 effect 依赖，按键那一刻才取最新值。
  $effect(() => escapeLayer(open, () => onClose()));

  // 焦点管理：打开时把焦点移入弹窗；关闭时归还给触发它的元素
  $effect(() => {
    if (!open) return;
    const active = document.activeElement;
    restoreEl = active instanceof HTMLElement ? active : null;
    const el = dialogEl;
    if (!el) return;
    // 初始焦点：显式声明优先，其次带 autoFocus 的输入框，最后落到对话框本身。
    // 不再默认聚焦「第一个可聚焦元素」—— 那通常正是右上角的关闭按钮，
    // 一回车就把弹窗关掉了；聚焦 dialog 容器则会先朗读标题与角色。
    const target =
      el.querySelector<HTMLElement>('[data-autofocus]') ??
      el.querySelector<HTMLElement>('[autofocus]') ??
      el;
    // 让出一帧，避开入场动画首帧的布局抖动
    const timer = window.setTimeout(() => target.focus(), 0);
    return () => {
      window.clearTimeout(timer);
      const back = restoreEl;
      restoreEl = null;
      // 此刻背景可能还挂着 inert（它由同一轮 effect 里的弹层计数触发重渲染后才移除），
      // 对 inert 子树内的元素调 focus() 会被浏览器忽略 —— 让出一拍再归还。
      if (back && document.contains(back)) window.setTimeout(() => back.focus(), 0);
    };
  });

  // Esc 不在这里处理 —— 统一交给 escapeLayer 注册的仲裁栈。
  // 这里只留焦点陷阱：Tab / Shift+Tab 在弹窗内循环。
  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== 'Tab') return;
    const el = dialogEl;
    if (!el) return;
    const nodes = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (n) => n.offsetParent !== null || n === document.activeElement
    );
    if (nodes.length === 0) {
      e.preventDefault();
      el.focus();
      return;
    }
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    const activeEl = document.activeElement as HTMLElement | null;
    const inside = !!activeEl && el.contains(activeEl);
    if (e.shiftKey) {
      if (!inside || activeEl === first) {
        e.preventDefault();
        last.focus();
      }
    } else if (!inside || activeEl === last) {
      e.preventDefault();
      first.focus();
    }
  }
</script>

{#if open}
  <!-- 垂直居中定位。早先是 `items-start` + `py-[5vh]`：弹窗从视口顶部下移 5vh 就开始排布，
       内容少的对话框（删除确认、新建分组等）看上去明显「贴顶」，且视口越高越显偏上。
       改为居中后位置由剩余空间均分决定，与内容高度、视口高度都解耦。
       上下留白 1.5rem（略大于左右），避免高内容弹窗顶到视口边缘。 -->
  <div
    class="fixed inset-0 z-50 flex items-center justify-center px-4 py-6"
    {@attach fromAction(portal)}
  >
    <div
      class="fixed inset-0 animate-fade-in bg-black/28 backdrop-blur-[2px]"
      onclick={onClose}
      aria-hidden="true"
    ></div>
    <div
      bind:this={dialogEl}
      {role}
      aria-modal="true"
      aria-labelledby={id}
      tabindex="-1"
      onkeydown={onKeyDown}
      class="relative flex max-h-full w-full animate-pop flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-lg)] outline-none"
      style="max-width: min({width}px, calc(100vw - 2rem))"
    >
      <header
        class="flex shrink-0 items-start justify-between gap-4 border-b border-line px-5 py-4"
      >
        <div>
          <h2 {id} class="brand-serif text-[1.0625rem] font-semibold tracking-wide text-ink">
            {#if typeof title === 'string'}
              {title}
            {:else}
              {@render title()}
            {/if}
          </h2>
          {#if subtitle}<p class="mt-0.5 text-[0.78125rem] text-ink-3">{subtitle}</p>{/if}
        </div>
        <IconButton icon={IconX} label="关闭" onclick={onClose} />
      </header>
      <!-- 正文区随内容自适应：内容少时保持紧凑，内容多时撑满可用高度再滚动。
           整个弹窗最高占满视口（减去上下留白），不再用固定 vh 卡死内容。 -->
      <div class="min-h-0 flex-auto overflow-y-auto px-5 py-4">{@render children?.()}</div>
      {#if footer}
        <footer
          class="flex shrink-0 items-center justify-end gap-2 border-t border-line bg-surface-2/60 px-5 py-3"
        >
          {@render footer()}
        </footer>
      {/if}
    </div>
  </div>
{/if}
