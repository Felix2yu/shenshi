<script lang="ts">
  import { addDays, todayStr } from '../../../lib/date';
  import { useStore } from '../../../store/AppStore.svelte';
  import type { List, Priority, Task } from '../../../types';
  import {
    IconArrowDown,
    IconArrowUp,
    IconCalendar,
    IconCheck,
    IconClock,
    IconCopy,
    IconPencil,
    IconPin,
    IconRepeat,
    IconSparkle,
    IconStar,
    IconTrash,
    IconX
  } from '../icons';
  import { cx } from '../ui';
  import RowAction from './RowAction.svelte';
  import { bucketize } from './shared';

  let {
    task,
    onClose,
    onOpen,
    onDelete
  }: {
    task: Task;
    onClose: () => void;
    onOpen: () => void;
    onDelete: () => void;
  } = $props();

  const store = useStore();
  const today = todayStr();
  let menuEl: HTMLDivElement | null = null;

  /** 手动排序的键盘等价入口：拖拽之外，上下移动同一分区里的相邻两项。 */
  const moveWithinBucket = (delta: -1 | 1) => {
    if (store.sortBy !== 'manual') return;
    const bucket = bucketize(store.tasks).find((b) => b.tasks.some((t) => t.id === task.id));
    if (!bucket) return;
    const i = bucket.tasks.findIndex((t) => t.id === task.id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= bucket.tasks.length) return;
    const ids = store.tasks.map((t) => t.id);
    const a = ids.indexOf(bucket.tasks[i].id);
    const c = ids.indexOf(bucket.tasks[j].id);
    if (a < 0 || c < 0) return;
    ids[a] = bucket.tasks[j].id;
    ids[c] = bucket.tasks[i].id;
    void store.reorderTasks(ids);
  };

  /** ↑↓ 在菜单项之间移动焦点（标准选单的键盘约定），省得一路 Tab 穿过十几项。 */
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const items = Array.from(menuEl?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    if (items.length === 0) return;
    e.preventDefault();
    const i = items.indexOf(document.activeElement as HTMLElement);
    const next = e.key === 'ArrowDown' ? (i + 1) % items.length : i <= 0 ? items.length - 1 : i - 1;
    items[next]?.focus();
  };

  const folderName = (l: List) =>
    l.folderId == null ? undefined : store.folders.find((f) => f.id === l.folderId)?.name;
</script>

<!-- role=menu 是交互角色：加 tabindex=-1 让容器可编程聚焦（不进 Tab 序，焦点在菜单项上） -->
<div
  bind:this={menuEl}
  role="menu"
  tabindex="-1"
  aria-label="「{task.title}」的操作"
  onkeydown={onKeyDown}
>
  <div class="px-2.5 py-1.5 text-[0.75rem] text-ink-3">优先级</div>
  <div role="group" aria-label="优先级" class="flex gap-1 px-1.5 pb-1.5">
    {#each [0, 1, 2, 3] as p (p)}
      <button
        type="button"
        aria-pressed={task.priority === p}
        onclick={() => {
          void store.updateTask(task.id, { priority: p as Priority });
          onClose();
        }}
        class={cx(
          'flex-1 rounded-md py-1 text-[0.75rem] transition-colors',
          task.priority === p ? 'bg-seal/12 font-medium text-seal' : 'text-ink-2 hover:bg-surface-2'
        )}
      >
        {['无', '低', '中', '高'][p]}
      </button>
    {/each}
  </div>
  <div role="separator" class="my-1 border-t border-line"></div>
  <RowAction
    icon={IconClock}
    label="今天"
    onClick={() => {
      void store.moveTask(task.id, { dueDate: today });
      onClose();
    }}
  />
  <RowAction
    icon={IconClock}
    label="明天"
    onClick={() => {
      void store.moveTask(task.id, { dueDate: addDays(today, 1) });
      onClose();
    }}
  />
  <RowAction
    icon={IconX}
    label="清除日期"
    onClick={() => {
      // 清日期要一并清时刻，否则会留下"没有到期日、却还挂着 09:00"的脏数据，
      // 而且此后任何一次"设日期"都会让那个旧时刻悄然复活。
      // 后端 PATCH 是三态语义（未传的字段一律不动），联动必须由调用方显式表达。
      void store.moveTask(task.id, { dueDate: null, dueTime: null });
      onClose();
    }}
  />
  <!-- 任意日期改期：拖拽只能落到今天/明天两格，键盘与触屏用户需要一个完整入口
      （日历拖到具体日期的等价操作）。原生 date 输入自带键盘可达的日期选择器。
      排版注意：浮层宽度固定 200px（px 口径），而原生 date 控件的固有宽度随字号
      （fontScale）放大——120% 字号下已达 ~136px，占满整行后会把文字标签压成逐字
      竖排（2026-09-28 修）。故改为：输入框铺满整行且视觉透明，点整行即弹出系统
      日期选择器；文字标签兜底 whitespace-nowrap，任何字号下都不再折行。 -->
  <label
    class="relative flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[0.78125rem] text-ink transition-colors focus-within:bg-surface-2 focus-within:ring-1 focus-within:ring-seal/40 hover:bg-surface-2"
  >
    <IconCalendar size={13} class="shrink-0 text-ink-3" />
    <span class="flex-1 whitespace-nowrap">选择日期…</span>
    <input
      type="date"
      aria-label="「{task.title}」的到期日"
      value={task.dueDate ?? ''}
      onclick={(e) => {
        // 整行都落在输入框上，所以点行内任意位置都能拉起系统日期选择器
        // （原生只在右侧日历图标上响应点击，对触屏/键盘用户太窄）。
        // 不支持 showPicker 的环境（老 Safari）退化：聚焦后 iOS 会自动弹原生选择器。
        try {
          (e.currentTarget as HTMLInputElement).showPicker?.();
        } catch {
          /* 非用户激活等场景下浏览器会拒绝，忽略即可，输入本身仍可用 */
        }
      }}
      onchange={(e) => {
        const v = (e.currentTarget as HTMLInputElement).value;
        if (v === (task.dueDate ?? '')) return;
        // 与「清除日期」同口径：清日期必须一并清时刻，否则会留下"没有到期日、却还挂着
        // 09:00"的脏数据（系统日期选择器自带「清除」按钮，这条分支不是摆设）。
        void store.moveTask(task.id, v ? { dueDate: v } : { dueDate: null, dueTime: null });
        onClose();
      }}
      class="absolute inset-0 h-full w-full cursor-pointer rounded-lg border border-control-line bg-surface px-1.5 text-[0.75rem] text-ink-2 opacity-0 focus:opacity-100"
    />
  </label>
  <!-- 重要与紧急原先是同一条「一起翻转」：只想改一个也会连带另一个。拆成两条独立开关。 -->
  <RowAction
    icon={IconSparkle}
    label={task.important ? '取消「重要」' : '标为「重要」'}
    onClick={() => {
      void store.updateTask(task.id, { important: !task.important });
      onClose();
    }}
  />
  <RowAction
    icon={IconClock}
    label={task.urgent ? '取消「紧急」' : '标为「紧急」'}
    onClick={() => {
      void store.updateTask(task.id, { urgent: !task.urgent });
      onClose();
    }}
  />
  <!-- 移动到其它清单：跨清单移动原先只能拖 —— 这里补的键盘等价入口 -->
  <div role="group" aria-label="移动到清单" class="px-1.5 pb-1.5">
    <div class="px-1 pb-1 text-[0.75rem] text-ink-3">移动到清单</div>
    <div class="max-h-36 overflow-y-auto">
      {#each store.lists as l (l.id)}
        <button
          type="button"
          role="menuitem"
          aria-current={l.id === task.listId ? 'true' : undefined}
          onclick={() => {
            if (l.id !== task.listId) void store.moveTask(task.id, { listId: l.id });
            onClose();
          }}
          class={cx(
            'flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[0.78125rem] transition-colors',
            l.id === task.listId ? 'bg-seal/10 text-seal' : 'text-ink-2 hover:bg-surface-2'
          )}
        >
          <span class="h-2 w-2 shrink-0 rounded-full" style="background: {l.color}"></span>
          <span class="flex-1 truncate">{l.name}</span>
          {#if folderName(l)}
            <span class="shrink-0 text-[0.6875rem] text-ink-3">{folderName(l)}</span>
          {/if}
          {#if l.id === task.listId}<IconCheck size={12} class="shrink-0" />{/if}
        </button>
      {/each}
    </div>
  </div>
  <RowAction
    icon={IconPin}
    label={task.pinned ? '取消置顶' : '置顶'}
    onClick={() => {
      void store.updateTask(task.id, { pinned: !task.pinned });
      onClose();
    }}
  />
  <RowAction
    icon={IconStar}
    label={task.starred ? '取消收藏' : '收藏'}
    onClick={() => {
      void store.updateTask(task.id, { starred: !task.starred });
      onClose();
    }}
  />
  <RowAction
    icon={IconCopy}
    label="复制"
    onClick={() => {
      void store.duplicateTask(task.id);
      onClose();
    }}
  />
  <RowAction
    icon={IconPencil}
    label="编辑详情"
    onClick={() => {
      onOpen();
      onClose();
    }}
  />
  <!-- 手动排序的键盘等价：拖拽之外提供上移/下移（仅手动排序模式） -->
  {#if store.sortBy === 'manual'}
    <RowAction
      icon={IconArrowUp}
      label="上移一位"
      onClick={() => {
        moveWithinBucket(-1);
        onClose();
      }}
    />
    <RowAction
      icon={IconArrowDown}
      label="下移一位"
      onClick={() => {
        moveWithinBucket(1);
        onClose();
      }}
    />
  {/if}
  <!-- 重复任务才有「跳过本次」：这次不做，日期直接推到下一次 -->
  {#if task.repeatRule && task.status !== 'done'}
    <RowAction
      icon={IconRepeat}
      label="跳过本次"
      onClick={() => {
        void store.skipTask(task.id);
        onClose();
      }}
    />
  {/if}
  <div role="separator" class="my-1 border-t border-line"></div>
  <RowAction
    icon={IconTrash}
    label="删除"
    danger
    onClick={async () => {
      const ok = await store.confirm({
        title: `删除「${task.title}」`,
        message: '删除后可在底部状态栏撤销，超过 10 分钟才彻底消失。',
        confirmText: '删除',
        danger: true
      });
      onClose();
      if (ok) onDelete();
    }}
  />
</div>
