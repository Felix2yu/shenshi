<script lang="ts">
  /**
   * 多选批处理条：fixed 定位不占布局，由页面全局渲染一份，
   * 列表/表格/看板/四象限/日历进入多选后都能用（原先后台挂在列表视图内部，
   * 其它视图开了多选也看不到操作入口）。
   */
  import { todayStr } from '../../../lib/date';
  import { useStore } from '../../../store/AppStore.svelte';
  import type { Folder, List } from '../../../types';
  import { IconCheck, IconCircle, IconMove, IconPin, IconStar, IconTrash, IconX } from '../icons';
  import { Button, IconButton } from '../ui';

  const store = useStore();

  /**
   * 把清单按分组组织成 optgroup。
   * 分组是树（子分组可有任意层级），所以必须递归 —— 只列根级会让子分组里的清单
   * 在这一处直接消失，和侧栏看到的层级对不上。
   */
  function groupListsForSelect(tree: Folder[], lists: List[]): { label: string; items: List[] }[] {
    const out: { label: string; items: List[] }[] = [];
    const walk = (nodes: Folder[], prefix: string) => {
      for (const f of nodes) {
        const path = prefix ? `${prefix} / ${f.name}` : f.name;
        const items = lists.filter((l) => l.folderId === f.id);
        if (items.length > 0) out.push({ label: path, items });
        walk(f.children ?? [], path);
      }
    };
    walk(tree, '');
    const loose = lists.filter((l) => l.folderId == null);
    if (loose.length > 0) out.unshift({ label: '未分组', items: loose });
    return out;
  }

  const listGroups = $derived(groupListsForSelect(store.folders, store.lists));
</script>

{#if store.multiSelect && store.selectedIds.length > 0}
  <!-- 抬到底部固定浮层（专注指示条 / 提醒中心）之上，三者不再互相遮挡；
      移动端再抬高避开底部视图标签栏（3rem 栏高 + safe-area + 0.75rem 间距） -->
  <div
    class="kb-lift pointer-events-none fixed inset-x-3 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-30 flex justify-center lg:bottom-20"
  >
    <!-- 窄屏上操作条会横向溢出屏幕：改成可换行 + 限宽，宽屏观感不变 -->
    <div
      class="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-2 rounded-2xl border border-line bg-surface/95 px-3 py-2 shadow-[var(--shadow-lg)] backdrop-blur"
    >
      <span class="px-1 text-[0.78125rem] text-ink-2">已选 {store.selectedIds.length} 项</span>
      <Button
        variant="primary"
        size="sm"
        icon={IconCheck}
        onclick={() => void store.batch('complete')}
      >
        完成
      </Button>
      <Button
        variant="outline"
        size="sm"
        icon={IconCircle}
        onclick={() => void store.batch('reopen')}
      >
        恢复
      </Button>
      <Button
        variant="outline"
        size="sm"
        icon={IconMove}
        onclick={() => {
          const today = todayStr();
          void store.batch('move', { dueDate: today });
        }}
      >
        移到今天
      </Button>
      <select
        aria-label="移动到其它清单"
        class="h-7 rounded-lg border border-control-line bg-surface px-1.5 text-[0.75rem]"
        value=""
        onchange={(e) => {
          const el = e.currentTarget as HTMLSelectElement;
          if (!el.value) return;
          void store.batch('move', { listId: Number(el.value) });
          el.value = '';
        }}
      >
        <option value="">移到清单…</option>
        {#each listGroups as g (g.label)}
          <optgroup label={g.label}>
            {#each g.items as l (l.id)}
              <option value={l.id}>{l.name}</option>
            {/each}
          </optgroup>
        {/each}
      </select>
      <Button variant="outline" size="sm" icon={IconPin} onclick={() => void store.batch('pin')}>
        置顶
      </Button>
      <Button variant="outline" size="sm" icon={IconStar} onclick={() => void store.batch('star')}>
        收藏
      </Button>
      <Button
        variant="ghost"
        size="sm"
        icon={IconTrash}
        class="text-p-high"
        onclick={async () => {
          const ok = await store.confirm({
            title: `删除已选的 ${store.selectedIds.length} 项`,
            message: '删除后可在底部状态栏撤销，超过 10 分钟才彻底消失。',
            confirmText: '删除',
            danger: true
          });
          if (ok) await store.batch('delete');
        }}
      >
        删除
      </Button>
      <IconButton icon={IconX} label="取消选择" onclick={store.clearSelected} />
    </div>
  </div>
{/if}
