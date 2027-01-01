/**
 * 侧栏同层拖拽排序。只处理「平级之间调顺序」，跨层移动走 FolderNode 头部的「拖入此分组」放置区，
 * 这样既满足排序需求，又不会让一次误拖把清单换到别的分组里。
 * 返回的 props 直接展开到每一行的容器上即可（Svelte 版：事件键全小写）。
 */
import { SORT_MIME } from '../TaskViews';
import type { DragItem } from './shared';

export interface RowSortItem {
  id: number;
  parentId: number | null;
}

export function createRowSort(opts: {
  /** 每次取最新的同级列表（闭包里读，永远是当前值）。 */
  items: () => RowSortItem[];
  onReorder: (next: number[]) => void;
  kind: 'folder' | 'list';
  setItem: (i: DragItem | null) => void;
}) {
  let dragId = $state<number | null>(null);
  let overId = $state<number | null>(null);

  const propsFor = (id: number) => ({
    draggable: true,
    title: '按住拖动可调整顺序；拖到分组上可放入该分组',
    ondragstart: (e: DragEvent) => {
      // 分组与清单嵌套，必须阻止冒泡，否则拖清单会连带触发外层分组。
      e.stopPropagation();
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData(SORT_MIME, String(id));
      }
      dragId = id;
      // 广播被拖实体，供目标 FolderNode 判断能否接纳（环路 / 自引用拦截）。
      const found = opts.items().find((i) => i.id === id);
      opts.setItem({ kind: opts.kind, id, parentId: found?.parentId ?? null });
    },
    ondragend: () => {
      dragId = null;
      overId = null;
      opts.setItem(null);
    },
    ondragover: (e: DragEvent) => {
      if (dragId === null || dragId === id) return;
      e.preventDefault();
      e.stopPropagation();
      overId = id;
    },
    ondragleave: () => {
      if (overId === id) overId = null;
    },
    ondrop: (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (dragId !== null && dragId !== id) {
        const next = opts.items().map((i) => i.id);
        const from = next.indexOf(dragId);
        if (from >= 0) {
          next.splice(from, 1);
          const to = next.indexOf(id);
          if (to >= 0) {
            next.splice(to, 0, dragId);
            opts.onReorder(next);
          }
        }
      }
      dragId = null;
      overId = null;
    }
  });

  return {
    propsFor,
    get overId() {
      return overId;
    },
    get dragging() {
      return dragId !== null;
    }
  };
}
