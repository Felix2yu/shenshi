<script lang="ts">
  /**
   * 任务行。
   *
   * React 版包了 memo 拦「父组件因自己的本地状态重渲染」；Svelte 的细粒度响应式
   * 天然只在依赖变化时更新，这一层不需要了 —— 行内读到什么，什么变了才重算。
   */
  import { relativeTime } from '../../../lib/date';
  import { createIMEGuard } from '../../../lib/ime';
  import { coarsePointer, createRowTouch } from '../../../lib/touch.svelte';
  import { useStore } from '../../../store/AppStore.svelte';
  import type { Task } from '../../../types';
  import { IconCheckCircle, IconGrip, IconMore, IconPencil, IconPin, IconStar } from '../icons';
  import { Checkbox, IconButton, Popover, RoundCheck, cx } from '../ui';
  import PriorityFlag from './PriorityFlag.svelte';
  import RowMenuItems from './RowMenuItems.svelte';
  import TaskMeta from './TaskMeta.svelte';
  import { DRAG_MIME, SORT_MIME } from './shared';

  let {
    task,
    onOpen,
    draggable = true,
    dense,
    showList,
    sortable,
    onSortStart,
    onSortEnd
  }: {
    task: Task;
    onOpen: (t: Task) => void;
    draggable?: boolean;
    dense?: boolean;
    showList?: boolean;
    /** 手动排序模式：行首出现拖拽手柄。 */
    sortable?: boolean;
    onSortStart?: (id: number) => void;
    onSortEnd?: () => void;
  } = $props();

  const store = useStore();
  const ime = createIMEGuard();
  let editing = $state(false);
  // 一次性快照：本地编辑态只在挂载时取一次 prop，之后不跟随 prop 变化
  // （与 $state 初值语义相同；包一层箭头让编译器确认这是初值读取，不触发
  //  state_referenced_locally 警告）
  const initialTask = (() => task)();
  let draft = $state(initialTask.title);
  let menuOpen = $state(false);
  let inputEl = $state<HTMLInputElement | null>(null);
  const done = $derived(task.status === 'done');
  // 触屏手势：右滑完成 / 恢复，左滑或长按打开更多。桌面（鼠标）不启用，
  // 那里有拖拽排序与悬停操作条，再叠一层滑动会互相打架。
  const touchEnabled = coarsePointer();
  const swipe = createRowTouch(() => ({
    enabled: touchEnabled && !editing,
    onSwipeRight: () => void store.toggleTask(task.id),
    onSwipeLeft: () => {
      menuOpen = true;
    },
    onLongPress: () => {
      menuOpen = true;
    }
  }));
  $effect(() => () => swipe.destroy());

  $effect(() => {
    if (editing) inputEl?.select();
  });

  // 退出编辑 / 任务标题被外部改写时，草稿回到最新标题。
  $effect(() => {
    const title = task.title;
    if (!editing) draft = title;
  });

  const commit = async () => {
    const value = draft.trim();
    editing = false;
    if (!value) {
      // 空标题没有意义。原先只是静默还原，用户看到的是「改了但没生效」；
      // 这里明确说一句，并把输入框内容恢复成原标题。
      if (draft !== task.title) store.toast('标题不能为空，已还原', 'info');
      draft = task.title;
      return;
    }
    if (value !== task.title) await store.updateTask(task.id, { title: value });
  };

  const onDragStart = (e: DragEvent) => {
    e.dataTransfer?.setData(DRAG_MIME, String(task.id));
    e.dataTransfer?.setData('text/plain', task.title);
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  };

  const swiping = $derived(swipe.offset !== 0);
</script>

<div class="swipe-row relative overflow-hidden rounded-xl">
  <!-- 滑动时露出的提示：一侧一个，按当前方向只显示对应的那一个 -->
  {#if touchEnabled}
    <div
      aria-hidden="true"
      class="pointer-events-none absolute inset-0 flex items-center justify-between px-4 text-[0.75rem]"
    >
      <span
        class={cx(
          'flex items-center gap-1 transition-opacity',
          swiping && swipe.offset > 0 ? (swipe.armed ? 'text-jade' : 'text-ink-3') : 'opacity-0'
        )}
      >
        <IconCheckCircle size={14} />
        {done ? '恢复' : '完成'}
      </span>
      <span
        class={cx(
          'flex items-center gap-1 transition-opacity',
          swiping && swipe.offset < 0 ? (swipe.armed ? 'text-seal' : 'text-ink-3') : 'opacity-0'
        )}
      >
        <IconMore size={14} />
        更多
      </span>
    </div>
  {/if}

  <div
    data-task-row={task.id}
    role="button"
    tabindex={0}
    aria-label="{task.title}{done ? '（已完成）' : ''}"
    draggable={draggable && !editing}
    ondragstart={onDragStart}
    onclick={(e) => {
      // 长按刚刚触发过菜单，紧随其后的这一次 click 属于误触，吃掉它。
      if (swipe.consumeClick()) {
        e.preventDefault();
        return;
      }
      if (store.multiSelect) store.toggleSelected(task.id);
      else onOpen(task);
    }}
    {...swipe.handlers}
    style={swiping
      ? `transform: translateX(${swipe.offset}px); transition: none;`
      : 'transition: transform 0.18s ease-out;'}
    onkeydown={(e) => {
      // 只处理落在行本身上的按键；子控件（勾选框、操作按钮）的按键由它们自己处理。
      if (e.target !== e.currentTarget) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (store.multiSelect) store.toggleSelected(task.id);
        else onOpen(task);
        return;
      }
      // 双击改名对键盘不可达，补一个 F2（与文件管理器、任务类工具的习惯一致）
      if (e.key === 'F2') {
        e.preventDefault();
        editing = true;
      }
    }}
    class={cx(
      'group/row relative flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 transition-colors',
      dense ? 'py-1.5' : 'py-2.5',
      store.multiSelect && store.selectedIds.includes(task.id)
        ? 'border-seal/45 bg-seal/10'
        : store.selectedTaskId === task.id
          ? 'border-seal/35 bg-seal/6'
          : 'border-transparent hover:border-line hover:bg-surface-2/70'
    )}
  >
    {#if sortable && !store.multiSelect}
      <!-- 排序拖拽手柄：纯指针手势（拖动），不进无障碍树 -->
      <span
        role="presentation"
        draggable="true"
        ondragstart={(e) => {
          // 与整行拖拽区分开：手柄只表达「排序」，不携带跨清单移动语义。
          e.stopPropagation();
          e.dataTransfer?.setData(SORT_MIME, String(task.id));
          if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
          onSortStart?.(task.id);
        }}
        ondragend={() => onSortEnd?.()}
        onclick={(e) => e.stopPropagation()}
        title="拖动调整顺序"
        class="mt-[2px] cursor-grab text-ink-3/60 opacity-0 transition-opacity group-hover/row:opacity-100 hover:text-ink-2 active:cursor-grabbing"
      >
        <IconGrip size={13} />
      </span>
    {/if}

    {#if store.multiSelect}
      <div class="pt-[3px]">
        <Checkbox
          checked={store.selectedIds.includes(task.id)}
          onChange={() => store.toggleSelected(task.id)}
        />
      </div>
    {:else}
      <div class="pt-[1px]">
        <RoundCheck
          checked={done}
          color={task.priority === 3 ? 'var(--p-high)' : undefined}
          onChange={() => void store.toggleTask(task.id)}
        />
      </div>
    {/if}

    <div class="min-w-0 flex-1">
      <div class="flex items-start gap-1.5">
        <div class="flex min-w-0 flex-1 items-center gap-1.5">
          <PriorityFlag priority={task.priority} />
          {#if task.pinned}
            <span title="已置顶" class="inline-flex shrink-0 text-seal">
              <IconPin size={12} />
            </span>
          {/if}
          {#if task.starred}
            <span title="已收藏" class="inline-flex shrink-0 text-[var(--p-mid)]">
              <IconStar size={12} />
            </span>
          {/if}
          {#if editing}
            <input
              bind:this={inputEl}
              oncompositionstart={ime.start}
              oncompositionend={ime.end}
              bind:value={draft}
              onblur={() => void commit()}
              onclick={(e) => e.stopPropagation()}
              onkeydown={(e) => {
                if (ime.isComposing(e)) return;
                if (e.key === 'Enter') void commit();
                if (e.key === 'Escape') {
                  draft = task.title;
                  editing = false;
                }
              }}
              class="min-w-0 flex-1 rounded border border-seal/40 bg-surface px-1.5 py-0.5 text-[0.84375rem] outline-none"
            />
          {:else}
            <!-- 双击改名是鼠标便利路径；键盘等价操作是行上的 F2（见行 onkeydown） -->
            <span
              role="presentation"
              title="双击改名（键盘：F2）"
              ondblclick={(e) => {
                e.stopPropagation();
                editing = true;
              }}
              class={cx(
                'min-w-0 text-[0.84375rem] leading-6 break-words',
                done ? 'text-ink-3 line-through decoration-ink-3/50' : 'text-ink'
              )}
            >
              {task.title}
            </span>
          {/if}
        </div>

        <div
          class="flex shrink-0 items-center opacity-0 transition-opacity group-hover/row:opacity-100"
        >
          <IconButton
            icon={IconPin}
            label={task.pinned ? '取消置顶' : '置顶'}
            size={13}
            onclick={(e) => {
              e.stopPropagation();
              void store.updateTask(task.id, { pinned: !task.pinned });
            }}
          />
          <IconButton
            icon={IconStar}
            label={task.starred ? '取消收藏' : '收藏'}
            size={13}
            onclick={(e) => {
              e.stopPropagation();
              void store.updateTask(task.id, { starred: !task.starred });
            }}
          />
          <IconButton
            icon={IconPencil}
            label="重命名"
            size={13}
            onclick={(e) => {
              e.stopPropagation();
              editing = true;
            }}
          />
          <div class="relative">
            <IconButton
              icon={IconMore}
              label="更多"
              size={13}
              aria-label="「{task.title}」的更多操作"
              aria-haspopup="true"
              aria-expanded={menuOpen}
              onclick={(e) => {
                e.stopPropagation();
                menuOpen = !menuOpen;
              }}
              onkeydown={(e) => {
                // 选单约定的「↓ 打开并落到第一项」；其余按键交给全局处理
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  menuOpen = true;
                }
              }}
            />
            <Popover
              open={menuOpen}
              onClose={() => (menuOpen = false)}
              align="right"
              width={200}
              menu
            >
              <RowMenuItems
                {task}
                onClose={() => (menuOpen = false)}
                onOpen={() => onOpen(task)}
                onDelete={() => void store.deleteTask(task.id)}
              />
            </Popover>
          </div>
        </div>
      </div>

      {#if showList && task.listName}
        <div class="mt-0.5 text-[0.71875rem] text-ink-3">{task.listName}</div>
      {/if}

      {#if done}
        <div class="mt-0.5 text-[0.71875rem] text-ink-3">
          完成于 {relativeTime(task.completedAt)}
        </div>
      {:else}
        <TaskMeta {task} />
      {/if}
    </div>
  </div>
</div>
