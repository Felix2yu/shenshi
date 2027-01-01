<script lang="ts">
  import { escapeLayer } from '../../../lib/escStack';
  import { notifyDiagnosis, requestNotifyPermission } from '../../../lib/notify.svelte';
  import { useStore } from '../../../store/AppStore.svelte';
  import { IconBell, IconCheck, IconClock, IconInfo, IconX } from '../icons';
  import { Button } from '../ui';
  import MiniButton from './MiniButton.svelte';

  const store = useStore();
  // 权限状态跟着浏览器实时走：用户在站点设置里改过之后，这里的文案不会再停留在旧值。
  const diag = $derived(notifyDiagnosis());
  const request = requestNotifyPermission;
  let collapsed = $state(false);

  // 这个浮层此前没有任何键盘退出方式：补一个 Esc 收起
  $effect(() => escapeLayer(store.reminders.length > 0 && !collapsed, () => (collapsed = true)));
</script>

{#if store.reminders.length > 0}
  <!-- 提醒是异步冒出来的：接一个 live region，读屏才会念出新到的提醒。
       移动端：抬到底部视图标签栏（3.5rem）+ 专注指示条（同高）之上，纵向分层；
       宽度不再横向让位给专注条（旧 max-w-[calc(100vw-9rem)] 只剩 ~217px，
       「查看/5 分钟后/30 分钟后」一行挤爆、文字在按钮内折行成竖排）。 -->
  <div
    aria-live="polite"
    aria-atomic="false"
    class="kb-lift fixed right-3 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-40 w-[330px] max-w-[calc(100vw-1.5rem)] animate-rise lg:right-4 lg:bottom-4"
  >
    <div
      class="overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-lg)]"
    >
      <header class="flex items-center gap-2 border-b border-line bg-seal/8 px-3 py-2">
        <IconBell size={15} class="text-seal" />
        <span class="brand-serif flex-1 text-[0.8125rem] font-semibold text-ink">
          提醒 · {store.reminders.length} 条
        </span>
        <button
          type="button"
          aria-expanded={!collapsed}
          onclick={() => (collapsed = !collapsed)}
          class="text-[0.71875rem] text-ink-3 transition-colors hover:text-ink"
        >
          {collapsed ? '展开' : '收起'}
        </button>
      </header>

      {#if !collapsed}
        <div class="max-h-[320px] space-y-1 overflow-y-auto p-2">
          {#each store.reminders as h (`${h.ackId}|${h.fireAt}`)}
            {const key = $derived(`${h.ackId}|${h.fireAt}`)}
            {const title = $derived(
              h.subtask ? `${h.task.title} · ${h.subtask.title}` : h.task.title
            )}
            <div class="rounded-xl border border-line bg-surface-2/40 px-2.5 py-2">
              <div class="flex items-start gap-2">
                <!-- 这里本质是"完成这一项"，不是"标记为已完成 / 未完成"的开关。
                     原先用 checked={false} 的 RoundCheck，读屏恒读作「未按下」，
                     语义与行为不符，改为明确的按钮。 -->
                <button
                  type="button"
                  aria-label="完成「{title}」并关闭本条提醒"
                  title="完成并关闭提醒"
                  onclick={() => {
                    // 子任务提醒勾选的是子步骤本身，不是父任务。
                    if (h.subtask) void store.updateSubtask(h.subtask.id, { done: true });
                    else void store.toggleTask(h.task.id);
                    store.dismissReminder(key);
                  }}
                  class="mt-[2px] grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full border border-control-line text-ink-3 transition-colors hover:border-seal hover:text-seal"
                >
                  <IconCheck size={11} stroke-width={2.6} />
                </button>
                <div class="min-w-0 flex-1">
                  <div class="truncate text-[0.8125rem] text-ink">{title}</div>
                  <div class="flex items-center gap-1.5 text-[0.6875rem] text-ink-3">
                    <IconClock size={10.5} />
                    {h.dueLabel}
                    {#if h.overdue}<span class="text-p-high">· 已过时</span>{/if}
                  </div>
                </div>
              </div>
              <!-- flex-wrap 兜底极窄屏/fontScale：宁可靠性换行，不可把文字挤进按钮内折行 -->
              <div class="mt-1.5 flex flex-wrap items-center gap-1 pl-[26px]">
                <MiniButton
                  onClick={() => {
                    store.select({ kind: 'smart', key: 'all' });
                    store.setView('list');
                    store.setSelectedTask(h.task.id);
                    store.dismissReminder(key);
                  }}
                >
                  查看
                </MiniButton>
                <MiniButton onClick={() => store.snoozeReminder(h, 5)}>5 分钟后</MiniButton>
                <MiniButton onClick={() => store.snoozeReminder(h, 30)}>30 分钟后</MiniButton>
                <button
                  type="button"
                  onclick={() => store.dismissReminder(key)}
                  class="ml-auto text-ink-3 transition-colors hover:text-ink"
                  aria-label="关闭提醒"
                >
                  <IconX size={13} />
                </button>
              </div>
            </div>
          {/each}
        </div>
      {/if}

      {#if diag.state !== 'granted'}
        <div class="flex items-center gap-2 border-t border-line px-3 py-2">
          <IconInfo size={12} class="shrink-0 text-ink-3" />
          <span class="flex-1 text-[0.6875rem] leading-relaxed text-ink-3">
            {diag.state === 'default'
              ? '开启桌面通知后，即使切到其他窗口也不会错过提醒。'
              : `桌面通知未开启：${diag.label}`}
          </span>
          {#if diag.state === 'default'}
            <Button variant="outline" size="sm" onclick={() => void request()}>开启</Button>
          {/if}
        </div>
      {/if}
    </div>
  </div>
{/if}
