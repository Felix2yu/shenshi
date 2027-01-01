<script lang="ts">
  import { api } from '../../../api/client';
  import { useStore } from '../../../store/AppStore.svelte';
  import type { BackupStatus } from '../../../types';
  import { Button, Field, inputClass } from '../ui';

  const store = useStore();
  let status = $state<BackupStatus | null>(null);
  let running = $state(false);

  const enabled = $derived(store.settings.autoBackup === '1');
  const hour = $derived(store.settings.autoBackupHour ?? '3');
  const keep = $derived(store.settings.autoBackupKeep ?? '14');

  const load = async () => {
    try {
      status = await api.backupStatus();
    } catch (err) {
      store.toast(err instanceof Error ? err.message : '读取备份状态失败', 'error');
    }
  };

  $effect(() => {
    void load();
  });

  const run = async () => {
    running = true;
    try {
      const res = await api.runBackup();
      store.toast(`已备份到 ${res.file.split('/').pop()}`);
      await load();
    } catch (err) {
      store.toast(err instanceof Error ? err.message : '备份失败', 'error');
    } finally {
      running = false;
    }
  };
</script>

<div class="space-y-4" data-panel="backup">
  <p class="text-[0.71875rem] leading-relaxed text-ink-3">
    每天在设定的时点导出一份完整备份，内容与「导出完整备份 ZIP」一致：JSON 连同任务附件打包，
    单独一份就能还原全部。备份写在服务端数据目录，与数据库同盘——真要防灾还是把整个数据目录另存一份。
  </p>

  <label class="flex items-center gap-2 text-[0.78125rem] text-ink-2">
    <input
      type="checkbox"
      class="h-3.5 w-3.5 accent-[var(--seal)]"
      checked={enabled}
      onchange={(e) =>
        void store.saveSettings({
          autoBackup: (e.currentTarget as HTMLInputElement).checked ? '1' : '0'
        })}
    />
    每天自动备份一次
  </label>

  <div class="grid gap-2 sm:grid-cols-2">
    <Field label="备份时间">
      <select
        value={hour}
        onchange={(e) =>
          void store.saveSettings({ autoBackupHour: (e.currentTarget as HTMLSelectElement).value })}
        class={inputClass}
      >
        {#each Array.from({ length: 24 }, (_, h) => h) as h (h)}
          <option value={String(h)}>{String(h).padStart(2, '0')}:00</option>
        {/each}
      </select>
    </Field>
    <Field label="保留份数" hint="超出后自动删掉最旧的">
      <select
        value={keep}
        onchange={(e) =>
          void store.saveSettings({ autoBackupKeep: (e.currentTarget as HTMLSelectElement).value })}
        class={inputClass}
      >
        {#each ['7', '14', '30', '60'] as n (n)}
          <option value={n}>最近 {n} 份</option>
        {/each}
      </select>
    </Field>
  </div>

  <div class="flex flex-wrap items-center gap-2">
    <Button variant="outline" size="sm" onclick={() => void run()} disabled={running}>
      {running ? '备份中…' : '立即备份一次'}
    </Button>
    {#if status?.lastAt}
      <span class="text-[0.71875rem] text-ink-3">
        上次备份：{status.lastAt.slice(0, 16).replace('T', ' ')}{status.lastFile
          ? ` · ${status.lastFile}`
          : ''}
      </span>
    {:else}
      <span class="text-[0.71875rem] text-ink-3">还没有自动备份过</span>
    {/if}
  </div>

  {#if status?.lastError}
    <div
      class="rounded-lg border border-p-high/30 bg-p-high/8 px-3 py-2 text-[0.71875rem] text-p-high"
    >
      上次备份失败：{status.lastError}
    </div>
  {/if}

  {#if status && status.files.length > 0}
    <div class="space-y-1">
      <div class="text-[0.71875rem] font-medium tracking-wide text-ink-3">
        现有备份（{status.files.length} 份）
      </div>
      <ul class="max-h-40 space-y-1 overflow-auto">
        {#each status.files as f (f)}
          <li class="truncate text-[0.71875rem] text-ink-2" title={f}>{f}</li>
        {/each}
      </ul>
      <p class="text-[0.6875rem] text-ink-3">目录：{status.dir}</p>
    </div>
  {/if}
</div>
