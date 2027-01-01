import { untrack } from 'svelte';

/**
 * 弹层层级计数（模块级单例）。
 *
 * 目的：当有 `Modal` 打开时，把应用主内容标记为 `inert`，
 * 使背景内容既不可聚焦、也不被读屏读到（补齐 `aria-modal` 之外的一环）。
 *
 * 之所以做成全局计数而非 Context：
 * - `Modal` 的调用点分散在十几个组件里，逐个包 Provider 成本高；
 * - 嵌套弹窗（弹窗内再开弹窗）只需计数归零时才解除 inert。
 */

let openCount = $state(0);

/*
 * 计数读写必须 untrack：这两个函数在 Modal 的 $effect 里被调用，
 * `openCount += 1` 中的读操作会把 openCount 注册成该 effect 的依赖，
 * 随后的写入又触发 effect 重跑（effect_update_depth_exceeded 会把页面打崩）。
 * React 版依赖是显式的 [open]，effect 体内的读取不进依赖，天然没这个问题。
 */

/** 由 `Modal` 在挂载/打开时调用。 */
export function pushModalLayer() {
  untrack(() => {
    openCount += 1;
  });
}

/** 由 `Modal` 在卸载/关闭时调用。 */
export function popModalLayer() {
  untrack(() => {
    openCount = Math.max(0, openCount - 1);
  });
}

/**
 * 当前是否有弹窗打开。读它的地方（页面给背景加 inert）在模板或 `$derived`
 * 里调用即可拿到响应式值 —— openCount 是模块级 $state，任何组件读到都会订阅。
 */
export function isModalLayerOpen() {
  return openCount > 0;
}
