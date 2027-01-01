<script lang="ts">
  import { useStore } from '../../../store/AppStore.svelte';
  import type { Folder, List } from '../../../types';
  import { IconArchive, IconGrip, IconList, IconMore, IconPencil, IconStar } from '../icons';
  import { ColorDot, IconButton, MenuItem, Popover, cx } from '../ui';
  import { getDragItem } from './dragstate.svelte';
  import { flattenFolders } from './shared';

  let {
    list,
    active,
    onSelect,
    onEdit,
    menu,
    setMenu,
    folders
  }: {
    list: List;
    active: boolean;
    onSelect: () => void;
    onEdit: () => void;
    menu: string | null;
    setMenu: (k: string | null) => void;
    folders?: Folder[];
  } = $props();

  const store = useStore();
  const key = $derived(`list-${list.id}`);
  const dragItem = $derived(getDragItem());
  const draggingSelf = $derived(dragItem?.kind === 'list' && dragItem.id === list.id);
</script>

<div class="group/list relative">
  <div
    class={cx(
      'flex items-center gap-1 rounded-lg pr-1.5 transition-colors hover:bg-surface-2',
      active && 'bg-seal/10',
      draggingSelf && 'opacity-50'
    )}
  >
    <button
      type="button"
      onclick={onSelect}
      class={cx(
        'flex min-w-0 flex-1 items-center gap-2.5 py-[7px] pl-2.5 text-left text-[0.8125rem]',
        active ? 'font-medium text-seal' : 'text-ink-2 hover:text-ink'
      )}
    >
      <ColorDot color={list.color} />
      <span class="truncate">{list.name}</span>
      <!-- 清单角标数的是任务，与分组的「N 清单」区分量纲。 -->
      {#if list.taskCount}
        <span class="text-[0.65625rem] text-ink-3 tabular-nums">{list.taskCount} 任务</span>
      {/if}
    </button>
    <span class="opacity-0 transition-opacity group-hover/list:opacity-100">
      <IconGrip size={12} class="text-ink-3/50" />
    </span>
    <IconButton
      icon={IconMore}
      label="「{list.name}」的更多操作"
      size={13}
      aria-expanded={menu === key}
      class="opacity-0 transition-opacity group-hover/list:opacity-100"
      onclick={(e) => {
        e.stopPropagation();
        setMenu(menu === key ? null : key);
      }}
    />
  </div>
  <Popover open={menu === key} onClose={() => setMenu(null)} align="right" width={186}>
    <MenuItem
      icon={IconPencil}
      onClick={() => {
        onEdit();
        setMenu(null);
      }}
    >
      编辑清单…
    </MenuItem>
    <MenuItem
      icon={IconStar}
      onClick={() => {
        void store.updateList(list.id, { starred: !list.starred });
        setMenu(null);
      }}
    >
      {list.starred ? '取消收藏' : '收藏'}
    </MenuItem>
    <MenuItem
      icon={list.archived ? IconList : IconArchive}
      onClick={() => {
        void store.updateList(list.id, { archived: !list.archived });
        setMenu(null);
      }}
    >
      {list.archived ? '取消归档' : '归档'}
    </MenuItem>
    {#if folders && folders.length > 0}
      <div class="my-1 border-t border-line"></div>
      <div class="px-2.5 py-1 text-[0.65625rem] tracking-wide text-ink-3">移动到分组</div>
      <MenuItem
        onClick={() => {
          void store.updateList(list.id, { moveToRoot: true });
          setMenu(null);
        }}
      >
        移出分组
      </MenuItem>
      {#each flattenFolders(folders) as { folder: f, depth } (f.id)}
        {#snippet groupDot()}
          <ColorDot color={f.color} />
        {/snippet}
        <MenuItem
          iconSnippet={groupDot}
          onClick={() => {
            void store.updateList(list.id, { folderId: f.id });
            setMenu(null);
          }}
        >
          {depth > 0 ? `${'　'.repeat(depth)}${f.name}` : f.name}
        </MenuItem>
      {/each}
    {/if}
  </Popover>
</div>
