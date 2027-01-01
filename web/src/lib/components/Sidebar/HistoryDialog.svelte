<script lang="ts">
  import { relativeTime } from '../../../lib/date';
  import { useStore } from '../../../store/AppStore.svelte';
  import { ACTIVITY_LABEL, ACTIVITY_SOURCE_LABEL } from '../../../types';
  import { IconHistory, IconTrash } from '../icons';
  import { Button, Modal } from '../ui';

  let { open, onClose }: { open: boolean; onClose: () => void } = $props();

  const store = useStore();
  const clear = async () => {
    const ok = await store.confirm({
      title: '清空操作历史',
      message: '历史记录仅作回顾，清空后不可恢复。',
      confirmText: '清空',
      danger: true
    });
    if (!ok) return;
    try {
      await store.clearActivities();
      store.toast('操作历史已清空');
    } catch {
      store.toast('清空失败，请重试', 'error');
    }
  };
</script>

<Modal {open} {onClose} title="操作历史" width={440}>
  <div class="flex min-h-[200px] flex-col">
    {#if store.activities.length === 0}
      <div
        class="flex flex-1 flex-col items-center justify-center gap-2 py-10 text-center text-ink-3"
      >
        <IconHistory size={28} class="opacity-50" />
        <p class="text-[0.78125rem]">还没有记录。新建、完成、删除等动作会留在这里。</p>
      </div>
    {:else}
      <ul class="max-h-[60vh] space-y-0.5 overflow-y-auto pr-1">
        {#each store.activities as a (a.id)}
          <li
            class="flex items-start gap-2.5 rounded-lg px-2 py-1.5 text-[0.78125rem] hover:bg-surface-2"
          >
            <span
              class="mt-[2px] inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-surface-2 px-1.5 text-[0.65625rem] text-ink-2"
            >
              {ACTIVITY_LABEL[a.kind] ?? a.kind}
            </span>
            <span class="min-w-0 flex-1">
              <span class="block truncate text-ink">{a.title}</span>
              {#if a.detail}
                <span class="block truncate text-[0.6875rem] text-ink-3">{a.detail}</span>
              {/if}
            </span>
            <span class="flex shrink-0 items-center gap-1.5">
              <!-- 来源只在「不是自己点的」时候显示。网页操作占绝大多数，
                  每条都标一遍只会把真正显眼的（同步、导入）淹掉。 -->
              {#if a.source && a.source !== 'web'}
                <span
                  class="rounded bg-surface-2 px-1.5 py-px text-[0.625rem] whitespace-nowrap text-ink-3"
                >
                  {ACTIVITY_SOURCE_LABEL[a.source] ?? a.source}
                </span>
              {/if}
              <span class="text-[0.65625rem] whitespace-nowrap text-ink-3 tabular-nums">
                {relativeTime(a.createdAt)}
              </span>
            </span>
          </li>
        {/each}
      </ul>
    {/if}
    <div class="mt-2 flex items-center justify-between border-t border-line pt-3">
      <span class="text-[0.6875rem] text-ink-3">仅保留最近若干条，作为回顾之用</span>
      <Button
        variant="outline"
        size="sm"
        class="text-p-high"
        icon={IconTrash}
        onclick={clear}
        disabled={store.activities.length === 0}
      >
        清空历史
      </Button>
    </div>
  </div>
</Modal>
