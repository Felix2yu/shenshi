/**
 * 跨层级拖拽的广播状态（模块级单例，替代 React 版的 Context）。
 *
 * FolderNode 递归很深，靠 props 一层层传太笨；这里让任意深度的节点
 * 都能立刻读到「当前正被拖的是什么」，从而判断能否拖入自己（环路 / 自引用拦截）。
 */
import type { DragItem } from './shared';

let dragItem = $state<DragItem | null>(null);

export function getDragItem(): DragItem | null {
  return dragItem;
}

export function setDragItem(item: DragItem | null): void {
  dragItem = item;
}
