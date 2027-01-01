<script lang="ts">
  import { createIMEGuard } from '../../../lib/ime';
  import { PALETTE, colorName } from '../../../lib/palette';
  import { useStore } from '../../../store/AppStore.svelte';
  import { IconTrash } from '../icons';
  import { Button, Field, Modal, cx, inputClass } from '../ui';
  import { descendantIds, flattenFolders, folderPathLabel, type EntityDraft } from './shared';

  let { draft, onClose }: { draft: EntityDraft | null; onClose: () => void } = $props();

  const store = useStore();
  const ime = createIMEGuard();

  // 一次性快照：本地编辑态只在挂载时取一次 prop，之后不跟随 prop 变化
  // （与 $state 初值语义相同；包一层箭头让编译器确认这是初值读取，不触发
  //  state_referenced_locally 警告）
  const initial = (() => draft)();
  let name = $state(initial?.name ?? '');
  let color = $state(initial?.color ?? PALETTE[0]);
  let folderId = $state<number | null>(initial?.folderId ?? null);
  let parentId = $state<number | null>(initial?.parentId ?? null);
  let busy = $state(false);

  /**
   * 可选作父级的分组：拍平后包含所有层级，排除自己与自己的后代（防环路）。
   * （Svelte 版无需再担心「条件返回之后调 hook」——没有 hook，顶层只跑一次。）
   */
  const parentCandidates = $derived.by(() => {
    if (draft?.kind !== 'folder') return [];
    const all = flattenFolders(store.folders);
    if (draft.id === undefined) return all;
    const self = all.find((x) => x.folder.id === draft.id);
    const blocked = new Set<number>([draft.id, ...(self ? descendantIds(self.folder) : [])]);
    return all.filter((x) => !blocked.has(x.folder.id));
  });

  const isNew = $derived(draft?.id === undefined);
  const kindLabel = $derived(
    draft?.kind === 'folder' ? '分组' : draft?.kind === 'list' ? '清单' : '标签'
  );

  const submit = async () => {
    if (!draft) return;
    const value = name.trim();
    if (!value || busy) return;
    busy = true;
    try {
      // 只有真正落库成功才关窗：store 的更新方法吞掉异常后无法感知，
      // 这里改为看返回值，失败时留在弹窗内让用户改后重试。
      let ok = true;
      if (draft.kind === 'folder') {
        if (isNew) ok = (await store.createFolder(value, color, parentId ?? undefined)) !== null;
        else ok = await store.updateFolder(draft.id!, { name: value, color });
        if (ok && !isNew && draft.id !== undefined) {
          const current = store.folders.find((f) => f.id === draft.id);
          const wasParent = current?.parentId ?? null;
          if (parentId !== wasParent) {
            ok = await store.updateFolder(
              draft.id,
              parentId === null ? { moveToRoot: true } : { parentId }
            );
          }
        }
      } else if (draft.kind === 'list') {
        if (isNew) ok = (await store.createList(value, folderId ?? undefined, color)) !== null;
        else
          ok = await store.updateList(draft.id!, {
            name: value,
            color,
            folderId: folderId ?? undefined,
            moveToRoot: folderId === null
          });
      } else if (isNew) {
        ok = (await store.createTag(value, color)) !== null;
      } else {
        ok = await store.updateTag(draft.id!, { name: value, color });
      }
      if (ok) onClose();
    } finally {
      busy = false;
    }
  };

  const remove = async () => {
    if (!draft || isNew) return;
    const note =
      draft.kind === 'folder'
        ? '分组内的清单与子分组会提到上一层，其中的任务不受影响。'
        : draft.kind === 'list'
          ? // 清单删除后端会连同清单内的任务一起压进撤销槽位（org.go 的 DeleteList），
            // 所以这里不能再说「不可撤销」—— 文案要与真正的行为一致，而不是更吓人。
            '清单中的所有任务会被一并删除，可在底部状态栏撤销，超过 10 分钟才彻底消失。'
          : '标签会从所有任务上移除，任务本身不受影响。';
    const ok = await store.confirm({
      title: `删除${kindLabel}「${draft.name}」`,
      message: note,
      confirmText: '删除',
      danger: true
    });
    if (!ok) return;
    if (draft.kind === 'folder') await store.deleteFolder(draft.id!);
    else if (draft.kind === 'list') await store.deleteList(draft.id!);
    else await store.deleteTag(draft.id!);
    onClose();
  };
</script>

{#if draft}
  <Modal open={true} {onClose} title="{isNew ? '新建' : '编辑'}{kindLabel}" width={420}>
    {#snippet footer()}
      {#if !isNew}
        <Button variant="ghost" icon={IconTrash} onclick={remove} class="mr-auto text-p-high">
          删除
        </Button>
      {/if}
      <Button variant="ghost" onclick={onClose}>取消</Button>
      <Button variant="primary" onclick={submit} disabled={busy || !name.trim()}>
        {isNew ? '创建' : '保存'}
      </Button>
    {/snippet}
    <div class="space-y-4">
      <Field label="名称">
        <input
          data-autofocus
          oncompositionstart={ime.start}
          oncompositionend={ime.end}
          class={inputClass}
          bind:value={name}
          placeholder={draft.kind === 'folder'
            ? '如：工作'
            : draft.kind === 'list'
              ? '如：项目推进'
              : '如：深度工作'}
          onkeydown={(e) => {
            if (ime.isComposing(e)) return;
            if (e.key === 'Enter') void submit();
          }}
        />
      </Field>

      {#if draft.kind === 'folder'}
        <Field label="放入分组">
          <select
            class={inputClass}
            value={parentId ?? ''}
            onchange={(e) =>
              (parentId = (e.currentTarget as HTMLSelectElement).value
                ? Number((e.currentTarget as HTMLSelectElement).value)
                : null)}
          >
            <option value="">不放入分组</option>
            {#each parentCandidates as { folder: f, path } (f.id)}
              <option value={f.id}>{folderPathLabel(f, path)}</option>
            {/each}
          </select>
        </Field>
      {/if}

      {#if draft.kind === 'list'}
        <Field label="放入分组">
          <select
            class={inputClass}
            value={folderId ?? ''}
            onchange={(e) =>
              (folderId = (e.currentTarget as HTMLSelectElement).value
                ? Number((e.currentTarget as HTMLSelectElement).value)
                : null)}
          >
            <option value="">不放入分组</option>
            {#each flattenFolders(store.folders).filter((x) => !x.folder.archived) as { folder: f, path } (f.id)}
              <option value={f.id}>{folderPathLabel(f, path)}</option>
            {/each}
          </select>
        </Field>
      {/if}

      <Field label="颜色">
        <div class="flex flex-wrap gap-1.5">
          {#each PALETTE as c (c)}
            <button
              type="button"
              onclick={() => (color = c)}
              class={cx(
                'h-6 w-6 rounded-full border-2 transition-transform',
                color === c ? 'scale-110 border-ink/35' : 'border-transparent hover:scale-105'
              )}
              style="background: {c}"
              aria-label={colorName(c)}
            ></button>
          {/each}
        </div>
      </Field>
    </div>
  </Modal>
{/if}
