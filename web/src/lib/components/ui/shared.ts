/** 通用 UI 基元的共享工具：类名拼接、防抖、自增高与 portal 动作。全部无第三方依赖。 */

/** 可聚焦元素选择器：与浏览器的 Tab 顺序口径保持一致（排除 disabled 与 tabindex=-1）。 */
export const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

export const inputClass =
  'w-full rounded-lg border border-control-line bg-surface px-2.5 py-1.5 text-[0.8125rem] text-ink outline-none transition-colors placeholder:text-ink-3 focus:border-seal';

/**
 * 把节点搬到 target（默认 body）下渲染，卸载时直接摘除。
 *
 * 等价于 React 的 createPortal：Modal / Popover 必须挂到 body 之下 ——
 * 任务列表是 `overflow-y-auto` 的滚动区、工具栏 header 带 `backdrop-blur`，
 * 祖先的 overflow / filter 会裁剪或偏移 fixed 后代的坐标（详见 ui.tsx 原注释）。
 *
 * 卸载时序：组件级销毁里 portal 附件可能先于 Svelte 的节点移除执行。旧写法
 * 「搬回原位等 Svelte 拆」在该顺序下会让节点滞留在应用树里（确认框关不掉、
 * 遮罩拦截后续点击）。改为还在 target 下就直接摘掉：Svelte 随后的移除是幂等
 * 空操作；若 Svelte 先摘了，这里 parentNode 已不是 target，同样不动作——
 * 两个顺序都只移除一次。
 */
export function portal(
  node: HTMLElement,
  target: HTMLElement = document.body
): {
  destroy(): void;
} {
  target.appendChild(node);
  return {
    destroy() {
      if (node.parentNode === target) node.remove();
    }
  };
}

/** 文本域自增高：内容一变就把高度归零再按 scrollHeight 撑开（上限 max）。 */
export function autoGrow(
  node: HTMLTextAreaElement,
  value: { text: string; max?: number } = { text: '' }
): { update(next: { text: string; max?: number }): void } {
  const apply = (v: { text: string; max?: number }) => {
    node.style.height = 'auto';
    node.style.height = `${Math.min(node.scrollHeight, v.max ?? 320)}px`;
  };
  apply(value);
  return {
    update(next) {
      apply(next);
    }
  };
}

/**
 * 让元素在内容变化时保持可见（用于长列表的详情联动）。
 * Svelte 版是普通函数：调用方在 `$effect` 里 `keepVisible(el, dep)`。
 */
export function keepVisible<T extends HTMLElement>(el: T | null | undefined, _dep: unknown): void {
  el?.scrollIntoView({ block: 'nearest' });
}

/* ---------------- 输入框防抖提交 ---------------- */

/** 输入框防抖提交：本地即时反馈，落库走延迟。 */
type Debounced<A extends unknown[]> = ((...args: A) => void) & {
  /** 立即执行还在窗口内的那次调用（没有则什么都不做）。 */
  flush: () => void;
  /** 丢弃还在窗口内的那次调用。 */
  cancel: () => void;
};

/**
 * Svelte 版：不再有「卸载自动取消」的隐式 effect —— 组件自己在
 * `$effect(() => () => deb.cancel())` 里挂清理（需要落库的场景先 flush 再 cancel）。
 *
 * 记录**调用时刻**的参数与闭包，而不是到期时再取最新的 ——
 * 切换任务后若用最新闭包执行，旧任务的输入会以新任务的 id 提交（串任务）。
 */
export function useDebouncedCallback<A extends unknown[]>(
  fn: (...args: A) => void,
  delay: number
): Debounced<A> {
  let timer: number | null = null;
  let pending: { args: A; fn: (...args: A) => void } | null = null;

  const take = () => {
    if (timer !== null) window.clearTimeout(timer);
    timer = null;
    const p = pending;
    pending = null;
    return p;
  };

  const deb = ((...args: A) => {
    if (timer !== null) window.clearTimeout(timer);
    pending = { args, fn };
    timer = window.setTimeout(() => {
      const p = take();
      if (p) p.fn(...p.args);
    }, delay);
  }) as Debounced<A>;
  deb.flush = () => {
    const p = take();
    if (p) p.fn(...p.args);
  };
  deb.cancel = () => {
    take();
  };
  return deb;
}
