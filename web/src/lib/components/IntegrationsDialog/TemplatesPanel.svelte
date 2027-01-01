<script lang="ts">
  import { api } from '../../../api/client';
  import { useStore } from '../../../store/AppStore.svelte';
  import type { TaskTemplate } from '../../../types';
  import { IconEye, IconPlus, IconTrash } from '../icons';
  import { Button } from '../ui';
  import TemplateEditor from './TemplateEditor.svelte';

  const store = useStore();
  let items = $state<TaskTemplate[]>([]);
  let draft = $state<TaskTemplate | null>(null);
  let targetList = $state<Record<number, number>>({});

  const load = async () => {
    try {
      items = await api.listTemplates();
    } catch (err) {
      store.toast(err instanceof Error ? err.message : '读取模板失败', 'error');
    }
  };

  $effect(() => {
    void load();
  });

  const instantiate = async (t: TaskTemplate) => {
    const listId = targetList[t.id];
    try {
      const task = await api.instantiateTemplate(t.id, listId ? { listId } : {});
      store.toast(`已生成任务「${task.title}」`);
    } catch (err) {
      store.toast(err instanceof Error ? err.message : '生成失败', 'error');
    }
  };

  const remove = async (t: TaskTemplate) => {
    const ok = await store.confirm({
      title: '删除模板',
      message: `将删除模板「${t.name}」，已生成的任务不受影响。`,
      confirmText: '删除',
      danger: true
    });
    if (!ok) return;
    try {
      await api.deleteTemplate(t.id);
      items = items.filter((x) => x.id !== t.id);
    } catch (err) {
      store.toast(err instanceof Error ? err.message : '删除失败', 'error');
    }
  };

  function dueOffsetLabel(n: number): string {
    if (n === 0) return '当天到期';
    if (n > 0) return `${n} 天后到期`;
    return `${-n} 天前`;
  }
</script>

<div class="space-y-3" data-panel="templates">
  <p class="text-[0.71875rem] leading-relaxed text-ink-3">
    把反复要做的事存成底稿，需要时一键铺开成真正的任务。模板只在本地，改动不会影响已生成的任务。
  </p>

  {#if items.length === 0}
    <div
      class="rounded-xl border border-dashed border-line px-3 py-6 text-center text-[0.78125rem] text-ink-3"
    >
      还没有模板。可以在任务详情里点「存为模板」，或在这里新建。
    </div>
  {:else}
    <ul class="space-y-2">
      {#each items as t (t.id)}
        <li data-template-row={t.id} class="rounded-xl border border-line bg-surface-2/40 p-3">
          <div class="flex items-start gap-2">
            <div class="min-w-0 flex-1">
              <div class="truncate text-[0.8125rem] text-ink">{t.name}</div>
              <div class="mt-0.5 truncate text-[0.71875rem] text-ink-3">
                {t.title}{t.dueOffset !== null ? ` · ${dueOffsetLabel(t.dueOffset)}` : ''}{t
                  .subtasks.length > 0
                  ? ` · ${t.subtasks.length} 项子任务`
                  : ''}
              </div>
            </div>
            <select
              value={targetList[t.id] ?? t.listId ?? ''}
              onchange={(e) =>
                (targetList = {
                  ...targetList,
                  [t.id]: Number((e.currentTarget as HTMLSelectElement).value)
                })}
              class="shrink-0 rounded-lg border border-line bg-surface px-1.5 py-1 text-[0.71875rem] text-ink-2 outline-none"
              aria-label="生成到哪个清单"
            >
              <option value="">默认清单</option>
              {#each store.lists as l (l.id)}
                <option value={l.id}>{l.name}</option>
              {/each}
            </select>
            <Button variant="outline" size="sm" onclick={() => void instantiate(t)}>
              生成任务
            </Button>
            <button
              type="button"
              onclick={() => (draft = t)}
              title="编辑"
              class="shrink-0 rounded p-1 text-ink-3 transition-colors hover:text-ink"
            >
              <IconEye size={13} />
            </button>
            <button
              type="button"
              onclick={() => void remove(t)}
              title="删除"
              class="shrink-0 rounded p-1 text-ink-3 transition-colors hover:text-p-high"
            >
              <IconTrash size={13} />
            </button>
          </div>
        </li>
      {/each}
    </ul>
  {/if}

  {#if draft}
    <TemplateEditor
      {draft}
      onClose={() => (draft = null)}
      onSaved={(saved) => {
        const idx = items.findIndex((x) => x.id === saved.id);
        if (idx < 0) items = [...items, saved];
        else {
          const next = [...items];
          next[idx] = saved;
          items = next;
        }
        draft = null;
        store.toast('模板已保存');
      }}
    />
  {:else}
    <Button
      variant="outline"
      size="sm"
      onclick={() =>
        (draft = {
          id: 0,
          name: '',
          title: '',
          notes: '',
          listId: null,
          priority: 0,
          dueOffset: null,
          dueTime: null,
          reminders: [0],
          repeatRule: null,
          important: false,
          urgent: false,
          tagIds: [],
          subtasks: [],
          sortOrder: 0,
          createdAt: '',
          updatedAt: ''
        })}
    >
      <IconPlus size={13} />
      新建模板
    </Button>
  {/if}
</div>
