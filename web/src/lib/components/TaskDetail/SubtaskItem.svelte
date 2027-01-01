<script lang="ts">
  /**
   * 一条子任务：勾选、改名、设日期、设提醒、加下级子任务、删除。
   * children 递归渲染成缩进的分解树；日期让子步骤有自己的节律，
   * 提醒走服务端的子任务提醒通道（见 store.DueReminders）。
   */
  import { createIMEGuard } from '../../../lib/ime';
  import { useStore } from '../../../store/AppStore.svelte';
  import type { Subtask } from '../../../types';
  import { IconBell, IconCheck, IconPlus, IconX } from '../icons';
  import { DraftInput, IconButton, Popover, RoundCheck, cx } from '../ui';
  import AddChildSubtask from './AddChildSubtask.svelte';
  // 自引用（<svelte:self> 已废弃）：递归渲染子级分解树
  import Self from './SubtaskItem.svelte';
  import { REMINDER_OPTIONS, SUBTASK_MAX_DEPTH, countSubtasks } from './shared';

  let { sub, depth }: { sub: Subtask; depth: number } = $props();

  const store = useStore();
  const ime = createIMEGuard();
  let childOpen = $state(false);
  let childInput = $state('');
  let remindOpen = $state(false);

  const toggleReminder = (value: number) => {
    const has = sub.reminders.includes(value);
    const next = has
      ? sub.reminders.filter((r) => r !== value)
      : [...sub.reminders, value].sort((a, b) => a - b);
    void store.updateSubtask(sub.id, { reminders: next });
  };
</script>

<div>
  <div
    class={cx(
      'group/sub flex items-center gap-2 rounded-lg px-1 py-1 hover:bg-surface-2',
      depth > 0 && 'ml-4 border-l border-line pl-2'
    )}
  >
    <RoundCheck
      checked={sub.done}
      size={15}
      color="var(--jade)"
      onChange={(next) => void store.updateSubtask(sub.id, { done: next })}
    />
    <input
      value={sub.title}
      aria-label="子任务标题"
      placeholder="子任务"
      onblur={(e) => {
        const v = (e.currentTarget as HTMLInputElement).value.trim();
        if (v && v !== sub.title) void store.updateSubtask(sub.id, { title: v });
      }}
      onkeydown={(e) => {
        // 输入法选词时的 Enter 只用于确认候选，不该顺手把行提交掉
        if (ime.isComposing(e)) return;
        if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
      }}
      class={cx(
        'min-w-0 flex-1 bg-transparent text-[0.8125rem] outline-none',
        sub.done ? 'text-ink-3 line-through' : 'text-ink'
      )}
    />
    <span class="flex items-center gap-1 opacity-0 transition-opacity group-hover/sub:opacity-100">
      <DraftInput
        type="date"
        value={sub.dueDate ?? ''}
        onCommit={(v) => void store.updateSubtask(sub.id, { dueDate: v || null })}
        aria-label="子任务日期"
        title="子任务日期"
        className="w-[7.2rem] rounded-md border border-control-line bg-surface px-1 py-0.5 text-[0.6875rem] tabular-nums outline-none focus:border-seal"
      />
      <span class="relative">
        <IconButton
          icon={IconBell}
          label="子任务提醒"
          size={12}
          active={sub.reminders.length > 0}
          onclick={() => (remindOpen = !remindOpen)}
        />
        <Popover
          open={remindOpen}
          onClose={() => (remindOpen = false)}
          align="right"
          width={172}
          side="top"
        >
          <div class="py-1">
            {#each REMINDER_OPTIONS as o (o.value)}
              <button
                type="button"
                aria-pressed={sub.reminders.includes(o.value)}
                onclick={() => toggleReminder(o.value)}
                class="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[0.78125rem] text-ink hover:bg-surface-2"
              >
                <span
                  class={cx(
                    'grid h-4 w-4 place-items-center rounded-[5px] border',
                    sub.reminders.includes(o.value)
                      ? 'border-seal bg-seal text-white'
                      : 'border-control-line'
                  )}
                >
                  {#if sub.reminders.includes(o.value)}
                    <IconCheck size={11} stroke-width={3} />
                  {/if}
                </span>
                {o.label}
              </button>
            {/each}
            <p
              class="border-t border-line px-2.5 pt-2 pb-1 text-[0.6875rem] leading-relaxed text-ink-3"
            >
              按子任务日期当天 09:00 起算。
            </p>
          </div>
        </Popover>
      </span>
      {#if depth < SUBTASK_MAX_DEPTH}
        <IconButton
          icon={IconPlus}
          label="添加下级子任务"
          size={12}
          onclick={() => (childOpen = !childOpen)}
        />
      {/if}
      <IconButton
        icon={IconX}
        label="删除子任务"
        size={12}
        onclick={async () => {
          // 子任务删除不入撤销栈（详情面板无 10 分钟恢复槽），所以必须先确认
          const ok = await store.confirm({
            title: `删除子任务「${sub.title}」`,
            message:
              sub.children.length > 0
                ? `其下的 ${countSubtasks(sub)} 项子任务会一并删除，且无法撤销。`
                : '此操作无法撤销。',
            confirmText: '删除',
            danger: true
          });
          if (ok) void store.deleteSubtask(sub.id);
        }}
      />
    </span>
  </div>

  <!-- 子任务树：任意层级递归渲染，超过上限就不再往下加，
       免得一条二十层的链把面板撑到找不着北。 -->
  {#if sub.children.length > 0}
    <div class="space-y-0.5">
      {#each sub.children as c (c.id)}
        <Self sub={c} depth={depth + 1} />
      {/each}
    </div>
  {/if}

  {#if depth < SUBTASK_MAX_DEPTH}
    <AddChildSubtask
      show={childOpen}
      value={childInput}
      onChange={(v) => (childInput = v)}
      onClose={() => (childOpen = false)}
      onSubmit={async () => {
        const v = childInput.trim();
        if (!v) return;
        childInput = '';
        childOpen = false;
        await store.addSubtask(sub.taskId, v, { parentId: sub.id });
      }}
    />
  {/if}
</div>
