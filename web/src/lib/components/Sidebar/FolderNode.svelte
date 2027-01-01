<script lang="ts">
  /**
   * 分组节点。它会递归渲染 folder.children（Svelte 里用 <svelte:self>），所以分组能挂到任意层级。
   * 子分组与清单共用「先子分组、后清单」的顺序：容器在上，装任务的叶子在下。
   */
  import { useStore } from '../../../store/AppStore.svelte';
  import type { Folder, List, Selection } from '../../../types';
  import {
    IconArchive,
    IconChevronDown,
    IconChevronRight,
    IconFolder,
    IconGrip,
    IconMore,
    IconPencil,
    IconPlus
  } from '../icons';
  import { IconButton, MenuItem, Popover, cx } from '../ui';
  import { getDragItem, setDragItem } from './dragstate.svelte';
  import { createRowSort } from './rowsort.svelte';
  import ListRow from './ListRow.svelte';
  // 自引用（<svelte:self> 已废弃）：递归渲染子分组
  import Self from './FolderNode.svelte';
  import { canNestInto, countListsInTree, dragClass } from './shared';

  let {
    folder,
    allLiveLists,
    rootFolders,
    selection,
    view,
    menu,
    setMenu,
    onSelectFolder,
    onSelectList,
    onToggleCollapse,
    onEditFolder,
    onEditList,
    onAddList,
    onAddSubfolder,
    onToggleArchive,
    onReorderLists,
    onReorderChildFolders
  }: {
    folder: Folder;
    /** 未归档且不含收集箱的清单全集；每个节点自己按 folderId 取直属清单。 */
    allLiveLists: List[];
    /** 根级分组树（未归档）。环路校验要在整棵树里找被拖分组的后代，单看本节点不够。 */
    rootFolders: Folder[];
    selection: Selection;
    view: string;
    menu: string | null;
    setMenu: (k: string | null) => void;
    onSelectFolder: (id: number) => void;
    onSelectList: (id: number) => void;
    onToggleCollapse: (id: number, collapsed: boolean) => void;
    onEditFolder: (f: Folder) => void;
    onEditList: (l: List) => void;
    onAddList: (f: Folder) => void;
    onAddSubfolder: (f: Folder) => void;
    onToggleArchive: (id: number, archived: boolean) => void;
    onReorderLists: (ids: number[]) => void;
    /** 同级子分组重排。后端按传入 id 子集改写 sort_order，所以只传同级即可。 */
    onReorderChildFolders: (ids: number[]) => void;
  } = $props();

  const store = useStore();
  const key = $derived(`folder-${folder.id}`);
  const active = $derived(
    selection.kind === 'folder' && selection.id === folder.id && view === 'list'
  );
  const lists = $derived(allLiveLists.filter((l) => l.folderId === folder.id));
  const childFolders = $derived(folder.children ?? []);
  /** 角标取子树总数：只数直属清单会把子分组里的漏掉，与树上看到的数量对不上。 */
  const subtreeListCount = $derived(countListsInTree(folder, allLiveLists));
  // 跨层级拖拽：读全局被拖实体；本节点作为「拖入此分组」的放置目标。
  const dragItem = $derived(getDragItem());
  let dropInto = $state(false);
  const listSort = createRowSort({
    items: () => lists.map((l) => ({ id: l.id, parentId: l.folderId })),
    onReorder: (next) => onReorderLists(next),
    kind: 'list',
    setItem: setDragItem
  });
  const childSort = createRowSort({
    items: () => childFolders.map((c) => ({ id: c.id, parentId: c.parentId })),
    onReorder: (next) => onReorderChildFolders(next),
    kind: 'folder',
    setItem: setDragItem
  });

  // 拖拽悬停判定：指针落在行高中间 40%（30%~70%）为「拖入此分组」，上下边缘留给
  // 同层排序（事件继续冒泡到外层 wrapper 的 onDragOver/onDrop）。这样两个语义互不挤占。
  const inNestZone = (e: DragEvent) => {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const y = (e.clientY - rect.top) / Math.max(rect.height, 1);
    return y > 0.3 && y < 0.7;
  };
  const onFolderDragOver = (e: DragEvent) => {
    const item = dragItem;
    if (!item) return;
    if (!inNestZone(e)) {
      if (dropInto) dropInto = false;
      return; // 边缘区：放行给外层做同层排序
    }
    if (!canNestInto(item, folder, rootFolders)) return;
    e.preventDefault();
    e.stopPropagation();
    if (!dropInto) dropInto = true;
  };
  const onFolderDrop = (e: DragEvent) => {
    const item = dragItem;
    if (dropInto) dropInto = false;
    if (!item) return;
    if (!inNestZone(e)) return; // 边缘区：放行给外层做同层排序
    if (!canNestInto(item, folder, rootFolders)) return;
    e.preventDefault();
    e.stopPropagation();
    setDragItem(null);
    if (item.kind === 'folder') void store.updateFolder(item.id, { parentId: folder.id });
    else void store.updateList(item.id, { folderId: folder.id });
  };
  const draggingSelf = $derived(dragItem?.kind === 'folder' && dragItem.id === folder.id);
</script>

<div>
  <!-- 行容器同时是「拖入此分组」的落点（仅指针可达）；语义在内部按钮上 -->
  <div
    role="presentation"
    class={cx(
      'group/folder flex items-center gap-0.5 rounded-lg pr-1.5 pl-0.5 transition-colors hover:bg-surface-2',
      active && 'bg-seal/10',
      dropInto && 'bg-seal/15 ring-1 ring-seal',
      draggingSelf && 'opacity-50'
    )}
    ondragover={onFolderDragOver}
    ondragleave={() => (dropInto = false)}
    ondrop={onFolderDrop}
  >
    <button
      type="button"
      onclick={() => onToggleCollapse(folder.id, !folder.collapsed)}
      aria-label={folder.collapsed ? '展开分组' : '折叠分组'}
      class="grid h-6 w-5 shrink-0 place-items-center rounded text-ink-3 hover:text-ink"
    >
      {#if folder.collapsed}<IconChevronRight size={12} />{:else}<IconChevronDown size={12} />{/if}
    </button>
    <button
      type="button"
      onclick={() => onSelectFolder(folder.id)}
      class={cx(
        'flex min-w-0 flex-1 items-center gap-2 py-[7px] text-left text-[0.8125rem]',
        active ? 'font-medium text-seal' : 'text-ink'
      )}
    >
      <!-- 分组用文件夹图标（描边取分组配色 + 淡填充），清单用实心圆点——
          两者同处一棵树后，靠形状而非颜色才能一眼分清容器与叶子。 -->
      <IconFolder
        size={14}
        class="shrink-0"
        style="color: {folder.color || 'var(--ink-3)'}"
        fill="currentColor"
        fill-opacity={0.18}
      />
      <span class="truncate">{folder.name}</span>
      {#if folder.archived}
        <IconArchive size={12} class="shrink-0 text-ink-3" aria-label="已归档" />
      {/if}
      <!-- 角标带单位：分组数的是子树清单、清单数的是任务，量纲不同，不带单位会看混。 -->
      {#if subtreeListCount > 0}
        <span class="text-[0.65625rem] text-ink-3 tabular-nums">
          {subtreeListCount} 清单
        </span>
      {/if}
    </button>
    <span class="opacity-0 transition-opacity group-hover/folder:opacity-100">
      <IconGrip size={12} class="text-ink-3/50" />
    </span>
    <IconButton
      icon={IconMore}
      label="「{folder.name}」的更多操作"
      size={13}
      aria-expanded={menu === key}
      class="opacity-0 transition-opacity group-hover/folder:opacity-100"
      onclick={(e) => {
        e.stopPropagation();
        setMenu(menu === key ? null : key);
      }}
    />
    <Popover open={menu === key} onClose={() => setMenu(null)} align="right" width={186}>
      <MenuItem
        icon={IconPlus}
        onClick={() => {
          onAddList(folder);
          setMenu(null);
        }}
      >
        新建清单
      </MenuItem>
      <MenuItem
        icon={IconFolder}
        onClick={() => {
          onAddSubfolder(folder);
          setMenu(null);
        }}
      >
        新建子分组
      </MenuItem>
      <!-- 打开的是编辑弹窗（名称、配色、放入分组、删除都在里面），故用铅笔而非
          垃圾桶 + 危险色；也正因为它已覆盖「改名与配色」，不再单列一个同义项。 -->
      <MenuItem
        icon={IconPencil}
        onClick={() => {
          onEditFolder(folder);
          setMenu(null);
        }}
      >
        编辑分组…
      </MenuItem>
      <MenuItem
        icon={folder.collapsed ? IconChevronDown : IconChevronRight}
        onClick={() => {
          onToggleCollapse(folder.id, !folder.collapsed);
          setMenu(null);
        }}
      >
        {folder.collapsed ? '展开分组' : '折叠分组'}
      </MenuItem>
      <MenuItem
        icon={folder.archived ? IconFolder : IconArchive}
        onClick={() => {
          onToggleArchive(folder.id, !folder.archived);
          setMenu(null);
        }}
      >
        {folder.archived ? '取消归档' : '归档'}
      </MenuItem>
    </Popover>
  </div>

  {#if !folder.collapsed}
    <div class="ml-[15px] border-l border-line pl-1.5">
      {#each childFolders as cf (cf.id)}
        <div
          {...childSort.propsFor(cf.id)}
          class={cx('rounded-lg', dragClass(childSort.overId === cf.id))}
        >
          <Self
            folder={cf}
            {allLiveLists}
            {rootFolders}
            {selection}
            {view}
            {menu}
            {setMenu}
            {onSelectFolder}
            {onSelectList}
            {onToggleCollapse}
            {onEditFolder}
            {onEditList}
            {onAddList}
            {onAddSubfolder}
            {onToggleArchive}
            {onReorderLists}
            {onReorderChildFolders}
          />
        </div>
      {/each}
      {#each lists as l (l.id)}
        <div
          {...listSort.propsFor(l.id)}
          class={cx('rounded-lg', dragClass(listSort.overId === l.id))}
        >
          <!-- 分组内的清单同样需要「移动到分组」候选；漏传会让整段菜单消失 -->
          <ListRow
            list={l}
            active={selection.kind === 'list' && selection.id === l.id && view === 'list'}
            onSelect={() => onSelectList(l.id)}
            onEdit={() => onEditList(l)}
            {menu}
            {setMenu}
            folders={rootFolders}
          />
        </div>
      {/each}
      {#if lists.length === 0 && childFolders.length === 0}
        <button
          type="button"
          onclick={() => onAddList(folder)}
          class="flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-[0.75rem] text-ink-3 transition-colors hover:bg-surface-2 hover:text-seal"
        >
          <IconPlus size={12} />
          新建清单
        </button>
      {/if}
    </div>
  {/if}
</div>
