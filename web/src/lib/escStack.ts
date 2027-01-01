/**
 * Esc 键「最上层优先」仲裁。
 *
 * 背景：此前 Modal 挂 window、Popover 挂 document、App 又挂 window，
 * 三者互不感知，一次 Esc 会同时被多层处理（关弹窗时连带关详情面板）。
 *
 * 机制：想要响应 Esc 的浮层把自己的 handler 压入栈；document 上只有一个仲裁器，
 * 按键时**只**执行栈顶那一层，并 `stopPropagation()` 阻止冒泡到 window，
 * 于是挂在 window 上的全局兜底（清多选 / 关详情 / 收侧栏）不会被误触发。
 *
 * 用法：容器能收到 keydown 的（如 Modal）直接在容器上处理即可；
 * 焦点不在容器内的（如 Popover 依附的触发按钮）用 `escapeLayer` 注册。
 */

interface EscapeEntry {
  id: symbol;
  handler: () => void;
}

const stack: EscapeEntry[] = [];

export function pushEscapeLayer(handler: () => void): symbol {
  const id = Symbol('escape-layer');
  stack.push({ id, handler });
  return id;
}

export function popEscapeLayer(id: symbol) {
  const index = stack.findIndex((entry) => entry.id === id);
  if (index >= 0) stack.splice(index, 1);
}

/** 触发栈顶一层。返回本次按键是否被消费。 */
export function consumeEscape(): boolean {
  const top = stack[stack.length - 1];
  if (!top) return false;
  top.handler();
  return true;
}

export function escapeLayerDepth(): number {
  return stack.length;
}

/**
 * 组件侧用法：`active` 期间把 handler 注册为栈顶。
 *
 * Svelte 版：由调用方在 `$effect` 里挂载，返回清理函数。
 * handler 若直接传入 effect 体会成为依赖（父组件每次渲染换新函数就会反复
 * 重注册、并把本层顶到栈顶），所以调用方一律包一层 `() => onClose()` 之类的
 * 箭头函数：注册期只创建闭包、不读取，真正取值发生在按键那一刻（永远最新）。
 */
export function escapeLayer(active: boolean, handler: () => void): () => void {
  if (!active) return () => undefined;
  const id = pushEscapeLayer(handler);
  return () => popEscapeLayer(id);
}

/** 由页面挂载一次，作为 document 上唯一的 Esc 仲裁器。返回清理函数。 */
export function installEscapeArbiter(): () => void {
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    if (consumeEscape()) e.stopPropagation();
  };
  document.addEventListener('keydown', onKey);
  return () => document.removeEventListener('keydown', onKey);
}
