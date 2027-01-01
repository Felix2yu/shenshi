<script lang="ts">
  import { api } from '../../../api/client';
  import { useStore } from '../../../store/AppStore.svelte';
  import type { Webhook, WebhookDelivery } from '../../../types';
  import { WEBHOOK_EVENT_LABEL } from '../../../types';
  import { IconEye, IconPlus, IconTrash } from '../icons';
  import { Button, cx } from '../ui';
  import WebhookEditor from './WebhookEditor.svelte';

  const store = useStore();
  let items = $state<Webhook[]>([]);
  let editing = $state<Webhook | null>(null);
  let creating = $state(false);
  let deliveries = $state<Record<number, WebhookDelivery[]>>({});

  const load = async () => {
    try {
      items = await api.listWebhooks();
    } catch (err) {
      store.toast(err instanceof Error ? err.message : '读取 Webhook 失败', 'error');
    }
  };

  $effect(() => {
    void load();
  });

  const remove = async (w: Webhook) => {
    const ok = await store.confirm({
      title: '删除 Webhook',
      message: `将停止向 ${w.url} 推送事件。`,
      confirmText: '删除',
      danger: true
    });
    if (!ok) return;
    try {
      await api.deleteWebhook(w.id);
      items = items.filter((x) => x.id !== w.id);
    } catch (err) {
      store.toast(err instanceof Error ? err.message : '删除失败', 'error');
    }
  };

  const toggle = async (w: Webhook) => {
    try {
      const saved = await api.updateWebhook(w.id, { enabled: !w.enabled });
      items = items.map((x) => (x.id === saved.id ? saved : x));
    } catch (err) {
      store.toast(err instanceof Error ? err.message : '更新失败', 'error');
    }
  };

  const test = async (w: Webhook) => {
    try {
      await api.testWebhook(w.id);
      store.toast('已投递一条测试，可在「最近投递」里看结果');
      // 投递是异步的，稍等一下再看结果。
      window.setTimeout(() => {
        void (async () => {
          try {
            const list = await api.listDeliveries(w.id);
            deliveries = { ...deliveries, [w.id]: list };
          } catch {
            /* 忽略：下一次点开还会再取 */
          }
        })();
      }, 1200);
    } catch (err) {
      store.toast(err instanceof Error ? err.message : '测试失败', 'error');
    }
  };

  const showDeliveries = async (w: Webhook) => {
    try {
      const list = await api.listDeliveries(w.id);
      deliveries = { ...deliveries, [w.id]: list };
    } catch (err) {
      store.toast(err instanceof Error ? err.message : '读取投递记录失败', 'error');
    }
  };
</script>

<div class="space-y-3" data-panel="webhooks">
  <p class="text-[0.71875rem] leading-relaxed text-ink-3">
    任务变更时向外部地址推送一条 JSON。签名头 <code>X-Shenshi-Signature</code> 是 请求体的 HMAC-SHA256（密钥即下面填的签名密钥）。
  </p>

  {#if items.length === 0}
    <div
      class="rounded-xl border border-dashed border-line px-3 py-6 text-center text-[0.78125rem] text-ink-3"
    >
      还没有 Webhook。
    </div>
  {:else}
    <ul class="space-y-2">
      {#each items as w (w.id)}
        <li data-webhook-row={w.id} class="rounded-xl border border-line bg-surface-2/40 p-3">
          <div class="flex items-start gap-2">
            <div class="min-w-0 flex-1">
              <div class="truncate text-[0.8125rem] text-ink">{w.name || w.url}</div>
              <div class="mt-0.5 truncate text-[0.71875rem] text-ink-3">{w.url}</div>
              <div class="mt-1 flex flex-wrap gap-1">
                {#each w.events as e (e)}
                  <span class="rounded bg-surface-2 px-1.5 py-0.5 text-[0.65625rem] text-ink-2">
                    {WEBHOOK_EVENT_LABEL[e] ?? e}
                  </span>
                {/each}
              </div>
            </div>
            <button
              type="button"
              onclick={() => void toggle(w)}
              class={cx(
                'shrink-0 rounded-lg border px-2 py-1 text-[0.6875rem] transition-colors',
                w.enabled ? 'border-jade/40 text-jade' : 'border-line text-ink-3'
              )}
            >
              {w.enabled ? '已启用' : '已停用'}
            </button>
            <Button variant="outline" size="sm" onclick={() => void test(w)}>测试</Button>
            <button
              type="button"
              onclick={() => (editing = w)}
              title="编辑"
              class="shrink-0 rounded p-1 text-ink-3 transition-colors hover:text-ink"
            >
              <IconEye size={13} />
            </button>
            <button
              type="button"
              onclick={() => void remove(w)}
              title="删除"
              class="shrink-0 rounded p-1 text-ink-3 transition-colors hover:text-p-high"
            >
              <IconTrash size={13} />
            </button>
          </div>

          <div class="mt-2 flex items-center gap-2 text-[0.6875rem] text-ink-3">
            <span>{w.hasSecret ? '已设签名密钥' : '未设签名密钥'}</span>
            <button
              type="button"
              onclick={() => void showDeliveries(w)}
              class="text-seal hover:underline"
            >
              最近投递
            </button>
          </div>

          {#if deliveries[w.id]}
            <ul class="mt-2 space-y-1 border-t border-line pt-2">
              {#each deliveries[w.id]!.slice(0, 5) as d (d.id)}
                <li class="flex items-center gap-2 text-[0.6875rem]">
                  <span class={cx('h-1.5 w-1.5 rounded-full', d.ok ? 'bg-jade' : 'bg-p-high')}
                  ></span>
                  <span class="text-ink-2">{WEBHOOK_EVENT_LABEL[d.event] ?? d.event}</span>
                  <span class="text-ink-3 tabular-nums">
                    {d.code === 0 ? '未送达' : d.code}
                  </span>
                  {#if d.error}<span class="truncate text-ink-3">{d.error}</span>{/if}
                  <span class="ml-auto shrink-0 text-ink-3 tabular-nums">
                    {d.createdAt.slice(5, 16).replace('T', ' ')}
                  </span>
                </li>
              {/each}
            </ul>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}

  {#if editing || creating}
    <WebhookEditor
      draft={editing}
      onClose={() => {
        editing = null;
        creating = false;
      }}
      onSaved={() => {
        editing = null;
        creating = false;
        void load();
        store.toast('Webhook 已保存');
      }}
    />
  {:else}
    <Button variant="outline" size="sm" onclick={() => (creating = true)}>
      <IconPlus size={13} />
      新建 Webhook
    </Button>
  {/if}
</div>
