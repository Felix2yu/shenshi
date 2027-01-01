<script lang="ts">
  /**
   * 侧边栏：品牌 / 晨省入口 · 智能清单 · 收藏与筛选 · 清单树 · 标签 · 已归档 · 底部。
   */
  import { api } from '../../api/client';
  import { humanDay, todayStr } from '../../lib/date';
  import { describeFilter, isFilterActive, parseSavedQuery } from '../../lib/filter';
  import { createIMEGuard } from '../../lib/ime';
  import { PALETTE, colorName } from '../../lib/palette';
  import { useStore } from '../../store/AppStore.svelte';
  import type { SavedFilter, SmartKey, Tag, Task } from '../../types';
  import {
    IconArchive,
    IconBell,
    IconBook,
    IconChevronRight,
    IconFilter,
    IconHistory,
    IconMore,
    IconPencil,
    IconSettings,
    IconSunrise,
    IconTag,
    IconTimer,
    IconTrash,
    IconX,
    SealLogo
  } from './icons';
  import { IconButton, MenuItem, Popover, cx } from './ui';
  import AppearanceDialog from './Sidebar/AppearanceDialog.svelte';
  import EntityDialog from './Sidebar/EntityDialog.svelte';
  import FolderNode from './Sidebar/FolderNode.svelte';
  import HistoryDialog from './Sidebar/HistoryDialog.svelte';
  import ListRow from './Sidebar/ListRow.svelte';
  import SideHeader from './Sidebar/SideHeader.svelte';
  import { setDragItem } from './Sidebar/dragstate.svelte';
  import { createRowSort } from './Sidebar/rowsort.svelte';
  import {
    ARCHIVED_TASK_LIMIT,
    SMARTS,
    dragClass,
    flattenFolders,
    pruneArchived,
    type EntityDraft
  } from './Sidebar/shared';

  let { onCloseRequest }: { onCloseRequest?: () => void } = $props();

  const store = useStore();
  const ime = createIMEGuard();
  let draft = $state<EntityDraft | null>(null);
  let menu = $state<string | null>(null);
  let addingTag = $state(false);
  let newTagName = $state('');
  let renamingFilter = $state<number | null>(null);
  let renameDraft = $state('');
  let skipRenameBlur = false;
  // 两个行内输入（重命名筛选、新建标签）：挂载即聚焦（原 autofocus，改为编程式聚焦）
  let renameEl = $state<HTMLInputElement | null>(null);
  let newTagEl = $state<HTMLInputElement | null>(null);
  $effect(() => {
    renameEl?.focus();
  });
  $effect(() => {
    newTagEl?.focus();
  });
  let appearanceOpen = $state(false);
  let archivedOpen = $state(false);
  let historyOpen = $state(false);
  // 已归档任务：归档的任务不出现在任何日常视图，这里按需取一份供恢复。
  let archivedTasks = $state<Task[]>([]);
  $effect(() => {
    let alive = true;
    api
      .listTasks({ archived: '1', sortBy: 'updated', limit: ARCHIVED_TASK_LIMIT })
      .then((r) => {
        if (alive) archivedTasks = r.tasks;
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  });

  const inboxId = $derived(store.boot?.inboxListId ?? 0);
  // 归档的分组与清单不参与主列表，只出现在折叠起来的「已归档」里。
  // 分组是树：归档与存活都要递归下去，否则子分组会跟着根级的判断一起错。
  const liveFolders = $derived(pruneArchived(store.folders));
  const archivedFolders = $derived(
    flattenFolders(store.folders)
      .filter((x) => x.folder.archived)
      .map((x) => x.folder)
  );
  const liveLists = $derived(store.lists.filter((l) => !l.archived && l.id !== inboxId));
  const starredLists = $derived(liveLists.filter((l) => l.starred));
  const archivedLists = $derived(store.lists.filter((l) => l.archived && l.id !== inboxId));
  const rootLists = $derived(liveLists.filter((l) => l.folderId === null));
  /** 顶层分组。侧栏是一棵树：分组为枝、清单为叶，两者同处一个区块。 */
  const topLevelFolders = $derived(liveFolders.filter((f) => f.parentId === null));

  // 分组与顶层清单各有一份排序控制器；分组内的清单在 FolderNode 内部单独维护。
  const folderSort = createRowSort({
    items: () => topLevelFolders.map((f) => ({ id: f.id, parentId: f.parentId })),
    onReorder: (next) => void store.reorderFolders(next),
    kind: 'folder',
    setItem: setDragItem
  });
  const rootListSort = createRowSort({
    items: () => rootLists.map((l) => ({ id: l.id, parentId: l.folderId })),
    onReorder: (next) => void store.reorderLists(next),
    kind: 'list',
    setItem: setDragItem
  });

  const smartActive = (key: SmartKey) =>
    store.selection.kind === 'smart' && store.selection.key === key && store.view === 'list';

  const viewTitle = $derived.by(() => {
    const { view, selection, lists, folders, tags } = store;
    if (view === 'board') return '看板';
    if (view === 'table') return '表格';
    if (view === 'calendar') return '日历';
    if (view === 'quadrant') return '四象限';
    if (view === 'focus') return '专注 · 番茄钟';
    if (view === 'habits') return '习惯打卡';
    if (view === 'stats') return '统计与复盘';
    if (selection.kind === 'smart')
      return SMARTS.find((s) => s.key === selection.key)?.label ?? '任务';
    if (selection.kind === 'list') return lists.find((l) => l.id === selection.id)?.name ?? '清单';
    if (selection.kind === 'folder')
      return folders.find((f) => f.id === selection.id)?.name ?? '分组';
    if (selection.kind === 'tag') return `#${tags.find((t) => t.id === selection.id)?.name ?? ''}`;
    return '搜索结果';
  });

  /**
   * 保存筛选的作用域标签：这个视图「在哪儿看」。
   * 没有 scope 的旧记录返回空串——那时候只存了筛选条件，没有归属可显示。
   */
  const scopeLabelOf = (f: SavedFilter): string => {
    const scope = parseSavedQuery(f.query).scope;
    if (!scope) return '';
    const s = scope.selection;
    if (s.kind === 'smart') return SMARTS.find((x) => x.key === s.key)?.label ?? '';
    if (s.kind === 'list') return store.lists.find((l) => l.id === s.id)?.name ?? '';
    if (s.kind === 'folder') return store.folders.find((x) => x.id === s.id)?.name ?? '';
    if (s.kind === 'tag') return `#${store.tags.find((t) => t.id === s.id)?.name ?? ''}`;
    return '搜索结果';
  };

  const confirmTagDelete = async (t: Tag) => {
    const ok = await store.confirm({
      title: `删除标签「${t.name}」`,
      message: '标签会从所有任务上移除，任务本身不受影响。',
      confirmText: '删除',
      danger: true
    });
    if (ok) await store.deleteTag(t.id);
    menu = null;
  };
</script>

<!-- 窄屏（<lg）抽屉必须不透明：bg-surface/72 叠在遮罩与主区内容之上会把底层文字透出来，
     读都读不了（2026-09-24 实测）。桌面常驻侧栏仍保留 /72 的透纸质感。 -->
<aside
  class="relative z-20 flex h-full w-[16.625rem] max-w-[85vw] shrink-0 flex-col border-r border-line bg-surface lg:bg-surface/72"
>
  <!-- 品牌 -->
  <div class="flex items-center gap-2.5 px-3 pt-3 pb-2">
    <SealLogo size={32} />
    <div class="min-w-0 flex-1">
      <div class="brand-serif text-[1.0625rem] leading-none font-semibold text-ink">慎始</div>
      <div class="mt-1 truncate text-[0.65625rem] tracking-wide text-ink-3">
        慎始而敬终 · 行稳致远
      </div>
    </div>
    {#if onCloseRequest}
      <IconButton icon={IconX} label="关闭清单导航" onclick={onCloseRequest} class="lg:hidden" />
    {/if}
    <IconButton icon={IconSettings} label="外观与设置" onclick={() => (appearanceOpen = true)} />
  </div>

  <!-- 晨省 -->
  <div class="px-3 pb-1">
    <button
      type="button"
      onclick={() => window.dispatchEvent(new CustomEvent('shenshi:morning'))}
      class="group flex w-full items-center gap-2 rounded-xl border border-seal/25 bg-seal/8 px-3 py-2 text-left transition-colors hover:bg-seal/14"
    >
      <IconSunrise size={16} class="text-seal" />
      <span class="min-w-0 flex-1">
        <span class="brand-serif block text-[0.8125rem] font-medium text-ink">
          晨省 · 规划今日
        </span>
        <span class="block truncate text-[0.65625rem] text-ink-3"> 凡事豫则立，不豫则废 </span>
      </span>
      <IconChevronRight
        size={14}
        class="shrink-0 text-seal/60 transition-transform group-hover:translate-x-0.5"
      />
    </button>
  </div>

  <nav class="flex-1 overflow-y-auto px-3 pb-3">
    <!-- 智能清单 -->
    <div class="pt-3 pb-1">
      {#each SMARTS as s (s.key)}
        {const n = $derived(store.counts[s.countKey] ?? 0)}
        {#if !(s.key === 'overdue' && n === 0 && !smartActive(s.key))}
          {const active = $derived(smartActive(s.key))}
          <button
            type="button"
            onclick={() => store.selectSmart(s.key)}
            class={cx(
              'group flex w-full items-center gap-2.5 rounded-lg px-2.5 py-[7px] text-left text-[0.8125rem] transition-colors',
              active
                ? 'bg-seal/10 font-medium text-seal'
                : 'text-ink-2 hover:bg-surface-2 hover:text-ink'
            )}
          >
            <s.icon size={15} class={cx('shrink-0', active ? 'text-seal' : 'text-ink-3')} />
            <span class="flex-1 truncate">{s.label}</span>
            {#if s.key === 'today'}
              <span class="text-[0.65625rem] text-ink-3">{humanDay(todayStr())}</span>
            {/if}
            {#if n > 0}
              <span
                class={cx(
                  'min-w-4 rounded-full px-1.5 text-center text-[0.65625rem] tabular-nums',
                  s.ember
                    ? 'bg-p-high/12 text-p-high'
                    : active
                      ? 'bg-seal/15 text-seal'
                      : 'text-ink-3'
                )}
              >
                {n}
              </span>
            {/if}
          </button>
        {/if}
      {/each}
    </div>

    <!-- 这里不放视图入口：侧栏只负责「看哪些任务」（范围），
      「怎么读这批任务」（视图）统一交给工具栏右侧的视图页签。
      此前这里另有一份 6 项竖排入口，与工具栏完全重复（同一 setView），
      且同一功能的图标与文案两处还对不上，故于 2026-09-24 移除。 -->

    <!-- 收藏的清单：同一张清单在主树里也会出现（收藏不是「移走」），
      所以区块名里点明这是快捷入口，免得被当成重复渲染的 bug。 -->
    {#if starredLists.length > 0}
      <div class="mt-1 border-t border-line pt-1">
        <div
          class="px-2 pt-3 pb-1 text-[0.65625rem] font-semibold tracking-[0.14em] text-ink-3 uppercase"
        >
          收藏的清单 · 快捷方式
        </div>
        {#each starredLists as l (l.id)}
          <ListRow
            list={l}
            active={store.selection.kind === 'list' &&
              store.selection.id === l.id &&
              store.view === 'list'}
            onSelect={() => store.select({ kind: 'list', id: l.id })}
            onEdit={() =>
              (draft = {
                kind: 'list',
                id: l.id,
                name: l.name,
                color: l.color,
                folderId: l.folderId
              })}
            {menu}
            setMenu={(k) => (menu = k)}
            folders={liveFolders}
          />
        {/each}
      </div>
    {/if}

    <!-- 保存的筛选：套用即把工具栏那套条件换掉 -->
    {#if store.savedFilters.length > 0}
      <div class="mt-1 border-t border-line pt-1">
        <div class="flex items-center gap-1 px-2 pt-3 pb-1">
          <span
            class="flex-1 text-[0.65625rem] font-semibold tracking-[0.14em] text-ink-3 uppercase"
          >
            保存的筛选
          </span>
          {#if isFilterActive(store.filters)}
            <span class="text-[0.625rem] text-ink-3" title="当前工具栏已有筛选条件"> 筛选中 </span>
          {/if}
        </div>
        {#each store.savedFilters as f (f.id)}
          {#if renamingFilter === f.id}
            <div class="flex items-center gap-1 px-2 py-1">
              <input
                bind:this={renameEl}
                oncompositionstart={ime.start}
                oncompositionend={ime.end}
                class="min-w-0 flex-1 rounded-md border border-seal/50 bg-surface px-2 py-1 text-[0.78125rem] outline-none focus:border-seal/60"
                bind:value={renameDraft}
                onkeydown={(e) => {
                  if (ime.isComposing(e)) return;
                  if (e.key === 'Enter') e.currentTarget.blur();
                  if (e.key === 'Escape') {
                    skipRenameBlur = true;
                    e.currentTarget.blur();
                  }
                }}
                onblur={() => {
                  if (skipRenameBlur) {
                    skipRenameBlur = false;
                    renamingFilter = null;
                    return;
                  }
                  const v = renameDraft.trim();
                  if (v && v !== f.name) void store.renameSavedFilter(f.id, v);
                  renamingFilter = null;
                }}
              />
            </div>
          {:else}
            <div class="group/filter flex items-center gap-1 rounded-lg pr-1.5 hover:bg-surface-2">
              <button
                type="button"
                data-saved-filter={f.id}
                onclick={() => store.applySavedFilter(f)}
                class="flex min-w-0 flex-1 items-start gap-2.5 py-[6px] pl-2.5 text-left"
              >
                <IconFilter size={13} class="mt-[3px] shrink-0 text-ink-3" />
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-[0.8125rem] text-ink-2">
                    {f.name}
                  </span>
                  <span class="block truncate text-[0.65625rem] text-ink-3">
                    {[
                      scopeLabelOf(f),
                      describeFilter(parseSavedQuery(f.query).filter, store.tags) || '无条件'
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
              </button>
              <button
                type="button"
                title="重命名这条筛选"
                onclick={() => {
                  renamingFilter = f.id;
                  renameDraft = f.name;
                }}
                class="rounded p-0.5 text-ink-3 opacity-0 transition-opacity group-hover/filter:opacity-100 hover:text-ink"
              >
                <IconPencil size={12} />
              </button>
              <button
                type="button"
                title="删除这条筛选"
                onclick={async () => {
                  const ok = await store.confirm({
                    title: `删除筛选「${f.name}」`,
                    message: '删除后不可恢复，筛选条件本身不会影响任务。',
                    confirmText: '删除',
                    danger: true
                  });
                  if (ok) void store.deleteSavedFilter(f.id);
                }}
                class="rounded p-0.5 text-ink-3 opacity-0 transition-opacity group-hover/filter:opacity-100 hover:text-p-high"
              >
                <IconX size={12} />
              </button>
            </div>
          {/if}
        {/each}
      </div>
    {/if}

    <!-- 清单树：分组是文件夹（可嵌套）、清单是装任务的叶子，两者同处一棵树。
      旧的「分组 / 清单」两个平级区块按「有无上级分组」把同一类东西劈成两半，
      于是分组下的清单在「清单」区里根本找不到——这是层级看起来错乱的根源。 -->
    <div class="mt-1 border-t border-line pt-1">
      <SideHeader
        label="清单"
        onAdd={() => (draft = { kind: 'list', name: '', color: PALETTE[0], folderId: null })}
        addLabel="新建清单"
        onAddSecondary={() =>
          (draft = { kind: 'folder', name: '', color: PALETTE[2], parentId: null })}
        addLabelSecondary="新建分组"
      />
      {#each topLevelFolders as f (f.id)}
        <div
          {...folderSort.propsFor(f.id)}
          class={cx('rounded-lg', dragClass(folderSort.overId === f.id))}
        >
          <FolderNode
            folder={f}
            allLiveLists={liveLists}
            rootFolders={topLevelFolders}
            selection={store.selection}
            view={store.view}
            {menu}
            setMenu={(k) => (menu = k)}
            onSelectFolder={(id) => store.select({ kind: 'folder', id })}
            onSelectList={(id) => store.select({ kind: 'list', id })}
            onToggleCollapse={(id, collapsed) => void store.updateFolder(id, { collapsed })}
            onEditFolder={(target) =>
              (draft = {
                kind: 'folder',
                id: target.id,
                name: target.name,
                color: target.color,
                parentId: target.parentId
              })}
            onEditList={(l) =>
              (draft = {
                kind: 'list',
                id: l.id,
                name: l.name,
                color: l.color,
                folderId: l.folderId
              })}
            onAddList={(target) =>
              (draft = { kind: 'list', name: '', color: target.color, folderId: target.id })}
            onAddSubfolder={(target) =>
              (draft = { kind: 'folder', name: '', color: target.color, parentId: target.id })}
            onToggleArchive={(id, archived) => void store.updateFolder(id, { archived })}
            onReorderLists={(ids) => void store.reorderLists(ids)}
            onReorderChildFolders={(ids) => void store.reorderFolders(ids)}
          />
        </div>
      {/each}

      {#each rootLists as l (l.id)}
        <div
          {...rootListSort.propsFor(l.id)}
          class={cx('rounded-lg', dragClass(rootListSort.overId === l.id))}
        >
          <ListRow
            list={l}
            active={store.selection.kind === 'list' &&
              store.selection.id === l.id &&
              store.view === 'list'}
            onSelect={() => store.select({ kind: 'list', id: l.id })}
            onEdit={() =>
              (draft = {
                kind: 'list',
                id: l.id,
                name: l.name,
                color: l.color,
                folderId: l.folderId
              })}
            {menu}
            setMenu={(k) => (menu = k)}
            folders={liveFolders}
          />
        </div>
      {/each}
      {#if rootLists.length === 0 && topLevelFolders.length === 0}
        <p class="px-2.5 py-1 text-[0.71875rem] text-ink-3">还没有清单，点标题右侧的 + 开始。</p>
      {/if}
    </div>

    <!-- 标签 -->
    <div class="mt-1 border-t border-line pt-1">
      <SideHeader label="标签" onAdd={() => (addingTag = true)} addLabel="新建标签" />
      {#if addingTag}
        <form
          class="flex items-center gap-1 px-2 py-1"
          onsubmit={async (e) => {
            e.preventDefault();
            const name = newTagName.trim();
            if (!name) {
              addingTag = false;
              return;
            }
            // 创建失败（重名等）返回 null：保持输入不收起，让用户改后再试。
            const created = await store.createTag(name);
            if (created) {
              newTagName = '';
              addingTag = false;
            }
          }}
        >
          <input
            bind:this={newTagEl}
            oncompositionstart={ime.start}
            oncompositionend={ime.end}
            class="min-w-0 flex-1 rounded-md border border-line bg-surface px-2 py-1 text-[0.78125rem] outline-none focus:border-seal/60"
            placeholder="标签名"
            bind:value={newTagName}
            onkeydown={(e) => {
              if (ime.isComposing(e)) e.preventDefault();
            }}
            onblur={() => !newTagName.trim() && (addingTag = false)}
          />
          <IconButton icon={IconX} label="取消" size={13} onclick={() => (addingTag = false)} />
        </form>
      {/if}
      {#each store.tags as t (t.id)}
        {const active = $derived(
          store.selection.kind === 'tag' && store.selection.id === t.id && store.view === 'list'
        )}
        {const key = $derived(`tag-${t.id}`)}
        <div class="group/tag relative">
          <div
            class={cx(
              'flex items-center gap-1 rounded-lg pr-1.5 transition-colors hover:bg-surface-2',
              active && 'bg-seal/10'
            )}
          >
            <button
              type="button"
              onclick={() => store.select({ kind: 'tag', id: t.id })}
              class={cx(
                'flex min-w-0 flex-1 items-center gap-2.5 py-[7px] pl-2.5 text-left text-[0.8125rem]',
                active ? 'font-medium text-seal' : 'text-ink-2 hover:text-ink'
              )}
            >
              <IconTag size={14} class="shrink-0" style="color: {t.color}" />
              <span class="truncate">{t.name}</span>
              {#if t.taskCount}
                <span class="text-[0.65625rem] text-ink-3 tabular-nums">
                  {t.taskCount}
                </span>
              {/if}
            </button>
            <IconButton
              icon={IconMore}
              label="「{t.name}」的更多操作"
              size={13}
              aria-expanded={menu === key}
              class="opacity-0 transition-opacity group-hover/tag:opacity-100"
              onclick={(e) => {
                e.stopPropagation();
                menu = menu === key ? null : key;
              }}
            />
          </div>
          <Popover open={menu === key} onClose={() => (menu = null)} align="right" width={150}>
            <div class="flex flex-wrap gap-1 px-1.5 py-1.5">
              {#each PALETTE as c (c)}
                <button
                  type="button"
                  aria-label={colorName(c)}
                  onclick={() => {
                    void store.updateTag(t.id, { color: c });
                    menu = null;
                  }}
                  class={cx(
                    'h-5 w-5 rounded-full border-2 transition-transform hover:scale-110',
                    t.color === c ? 'border-ink/35' : 'border-transparent'
                  )}
                  style="background: {c}"
                ></button>
              {/each}
            </div>
            <div class="border-t border-line pt-1">
              <MenuItem
                icon={IconPencil}
                onClick={() => {
                  draft = { kind: 'tag', id: t.id, name: t.name, color: t.color };
                  menu = null;
                }}
              >
                重命名
              </MenuItem>
              <MenuItem icon={IconTrash} danger onClick={() => void confirmTagDelete(t)}>
                删除
              </MenuItem>
            </div>
          </Popover>
        </div>
      {/each}
      {#if store.tags.length === 0 && !addingTag}
        <p class="px-2.5 py-1 text-[0.71875rem] leading-relaxed text-ink-3">
          在任务标题里输入 <span class="text-seal">#标签</span> 即可自动创建。
        </p>
      {/if}
    </div>

    <!-- 已归档：折叠收纳，默认收起，避免淹没主列表 -->
    {#if archivedFolders.length > 0 || archivedLists.length > 0 || archivedTasks.length > 0}
      <div class="mt-1 border-t border-line pt-1">
        <button
          type="button"
          aria-expanded={archivedOpen}
          onclick={() => (archivedOpen = !archivedOpen)}
          class="flex w-full items-center gap-2 px-2.5 py-1 text-[0.65625rem] font-semibold tracking-[0.14em] text-ink-3 uppercase transition-colors hover:text-ink-2"
        >
          <IconChevronRight
            size={12}
            class={cx('transition-transform', archivedOpen && 'rotate-90')}
          />
          已归档
          <span class="text-[0.625rem] font-normal tracking-normal normal-case">
            {archivedFolders.length + archivedLists.length + archivedTasks.length}
          </span>
        </button>
        {#if archivedOpen}
          <div class="pb-1">
            {#each archivedFolders as f (f.id)}
              <button
                type="button"
                onclick={() => void store.updateFolder(f.id, { archived: false })}
                class="group/arc flex w-full items-center gap-2 rounded-lg px-2.5 py-[6px] text-left text-[0.78125rem] text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"
              >
                <IconArchive size={12} class="shrink-0" />
                <span class="flex-1 truncate">{f.name}</span>
                <span
                  class="text-[0.625rem] opacity-0 transition-opacity group-hover/arc:opacity-100"
                >
                  恢复
                </span>
              </button>
            {/each}
            {#each archivedLists as l (l.id)}
              <button
                type="button"
                onclick={() => void store.updateList(l.id, { archived: false })}
                class="group/arc flex w-full items-center gap-2 rounded-lg px-2.5 py-[6px] text-left text-[0.78125rem] text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"
              >
                <IconArchive size={12} class="shrink-0" />
                <span class="flex-1 truncate">{l.name}</span>
                <span
                  class="text-[0.625rem] opacity-0 transition-opacity group-hover/arc:opacity-100"
                >
                  恢复
                </span>
              </button>
            {/each}
            {#each archivedTasks as t (t.id)}
              <button
                type="button"
                onclick={() => void store.updateTask(t.id, { archived: false })}
                class="group/arc flex w-full items-center gap-2 rounded-lg px-2.5 py-[6px] text-left text-[0.78125rem] text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"
              >
                <IconArchive size={12} class="shrink-0" />
                <span class="flex-1 truncate">{t.title}</span>
                <span
                  class="text-[0.625rem] opacity-0 transition-opacity group-hover/arc:opacity-100"
                >
                  恢复
                </span>
              </button>
            {/each}
            {#if archivedTasks.length >= ARCHIVED_TASK_LIMIT}
              <p class="px-2.5 py-[6px] text-[0.6875rem] leading-relaxed text-ink-3">
                仅显示最近 {ARCHIVED_TASK_LIMIT} 条，恢复其中的任务后会自动往下补更早的。
              </p>
            {/if}
          </div>
        {/if}
      </div>
    {/if}
  </nav>

  <!-- 底部 -->
  <div class="border-t border-line px-3 py-2">
    <div class="flex items-center gap-1">
      <button
        type="button"
        onclick={() => window.dispatchEvent(new CustomEvent('shenshi:review'))}
        class="flex flex-1 items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[0.78125rem] text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink"
      >
        <IconBook size={14} class="shrink-0 text-ink-3" />
        <span class="whitespace-nowrap">日省 · 今日复盘</span>
      </button>
      <IconButton
        icon={IconHistory}
        label="操作历史"
        onclick={() => {
          void store.loadActivities();
          historyOpen = true;
        }}
      />
      <IconButton
        icon={IconTimer}
        label="专注计时"
        onclick={() => window.dispatchEvent(new CustomEvent('shenshi:focus'))}
      />
    </div>
    <div class="mt-1 flex items-center gap-1.5 px-2.5 text-[0.65625rem] text-ink-3">
      <IconBell size={12} class="shrink-0" />
      <span class="truncate">
        {store.reminders.length > 0 ? `${store.reminders.length} 条提醒待处理` : '提醒已就绪'}
      </span>
      <span class="ml-auto flex items-center gap-1.5">
        {#if store.undo?.available}
          <button
            type="button"
            onclick={() => void store.undoDelete()}
            title="撤销：{store.undo.label ?? '删除'}"
            class="shrink-0 rounded px-1 py-0.5 font-medium text-seal transition-colors hover:bg-seal/10"
          >
            撤销
          </button>
        {/if}
        <span class="shrink-0 tabular-nums">{viewTitle}</span>
      </span>
    </div>
  </div>
</aside>

{#key draft}
  <EntityDialog {draft} onClose={() => (draft = null)} />
{/key}
<AppearanceDialog open={appearanceOpen} onClose={() => (appearanceOpen = false)} />
<HistoryDialog open={historyOpen} onClose={() => (historyOpen = false)} />
