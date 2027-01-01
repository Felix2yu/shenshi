<script lang="ts">
  /**
   * 集成与自动化：模板任务、出站 Webhook、自动备份、CalDAV 订阅。
   *
   * 这四件事的共同点是「不参与日常的一屏一屏操作，但决定了能不能放手用」：
   * 模板让重复的事有底稿，Webhook 让外部系统接得上，自动备份让人敢不管，
   * CalDAV 让系统日历看得见。所以放在同一个入口里，不散落在主界面上。
   */
  import { Modal, cx } from './ui';
  import BackupPanel from './IntegrationsDialog/BackupPanel.svelte';
  import CaldavPanel from './IntegrationsDialog/CaldavPanel.svelte';
  import TemplatesPanel from './IntegrationsDialog/TemplatesPanel.svelte';
  import WebhooksPanel from './IntegrationsDialog/WebhooksPanel.svelte';

  let { open, onClose }: { open: boolean; onClose: () => void } = $props();

  type Tab = 'templates' | 'webhooks' | 'backup' | 'caldav';

  const TABS: { key: Tab; label: string }[] = [
    { key: 'templates', label: '模板任务' },
    { key: 'webhooks', label: 'Webhook' },
    { key: 'backup', label: '自动备份' },
    { key: 'caldav', label: 'CalDAV' }
  ];

  let tab = $state<Tab>('templates');
</script>

<Modal {open} {onClose} title="集成与自动化" width={820}>
  <div class="mb-4 flex flex-wrap gap-1 border-b border-line pb-2">
    {#each TABS as t (t.key)}
      <button
        type="button"
        data-integration-tab={t.key}
        onclick={() => (tab = t.key)}
        class={cx(
          'rounded-lg px-2.5 py-1 text-[0.78125rem] transition-colors',
          tab === t.key ? 'bg-seal/10 text-seal' : 'text-ink-2 hover:bg-surface-2'
        )}
      >
        {t.label}
      </button>
    {/each}
  </div>

  {#if tab === 'templates'}
    <TemplatesPanel />
  {:else if tab === 'webhooks'}
    <WebhooksPanel />
  {:else if tab === 'backup'}
    <BackupPanel />
  {:else}
    <CaldavPanel />
  {/if}
</Modal>
