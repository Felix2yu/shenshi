<script lang="ts">
  /**
   * Web Push 区块。
   *
   * 与上面的 Apprise 是两条独立的通道：Apprise 要另装一个 App、配一个地址；
   * Web Push 只要这个应用装在主屏幕上，不依赖任何第三方。两者并存，由服务端
   * 按台账去重（任一条送达就不再投另一条），所以用户不会收到两遍。
   */
  import { api } from '../../../api/client';
  import { useStore } from '../../../store/AppStore.svelte';
  import type { WebPushStatus } from '../../../types';
  import {
    currentWebPushSubscription,
    disableWebPush,
    enableWebPush,
    webPushBlockedReason
  } from '../../../lib/webpush';
  import { Button, Field } from '../ui';

  const store = useStore();
  let status = $state<WebPushStatus | null>(null);
  let subbed = $state<boolean | null>(null);
  let busy = $state(false);

  const load = async () => {
    try {
      status = await api.webPushStatus();
      subbed = (await currentWebPushSubscription()) !== null;
    } catch {
      // 读不到就当作「未知」：设置页不该因为一次读取失败就整块报错。
    }
  };

  $effect(() => {
    void load();
  });

  const generate = async () => {
    busy = true;
    try {
      const keys = await api.webPushKeys();
      await store.saveSettings({
        'push.vapidPrivate': keys.privateKey,
        'push.vapidPublic': keys.publicKey
      });
      store.toast('已生成推送密钥');
      await load();
    } catch (e) {
      store.toast(e instanceof Error ? e.message : '生成密钥失败', 'error');
    } finally {
      busy = false;
    }
  };

  const toggle = async () => {
    if (!status?.publicKey) return;
    busy = true;
    try {
      const res = subbed ? await disableWebPush() : await enableWebPush(status.publicKey);
      store.toast(res.message, res.ok ? 'ok' : 'error');
      await load();
    } finally {
      busy = false;
    }
  };

  const sendTest = async () => {
    busy = true;
    try {
      const res = await api.webPushTest();
      store.toast(
        res.ok > 0
          ? `已发到 ${res.ok} 台设备${res.failed ? `，${res.failed} 台失败` : ''}`
          : `投递失败：${res.error ?? '未知原因'}`,
        res.ok > 0 ? 'ok' : 'error'
      );
      await load();
    } catch (e) {
      store.toast(e instanceof Error ? e.message : '发送失败', 'error');
    } finally {
      busy = false;
    }
  };

  const blocked = $derived(webPushBlockedReason());
  const ready = $derived(!!status?.publicKey);
</script>

<Field
  label="主屏幕推送（Web Push）"
  hint="不需要另装 App：应用装在主屏幕上，到点提醒直接推到这里。与上面的渠道同时可用，不会收到两遍。"
>
  <div class="space-y-2">
    <!-- iOS 的前提要显眼地说明：多数「点了没反应」都是因为没添加到主屏幕。 -->
    {#if blocked}
      <p
        class="rounded-lg border border-line bg-surface-2/50 px-2 py-1.5 text-[0.6875rem] leading-relaxed text-ink-2"
      >
        {blocked}
      </p>
    {/if}

    <div class="flex flex-wrap items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        class="shrink-0"
        disabled={busy}
        onclick={() => void generate()}
      >
        {status?.configured ? '重新生成密钥' : '生成推送密钥'}
      </Button>
      <Button
        variant={subbed ? 'outline' : 'primary'}
        size="sm"
        class="shrink-0"
        disabled={busy || !ready || !!blocked}
        onclick={() => void toggle()}
      >
        {subbed ? '关闭本设备推送' : '开启本设备推送'}
      </Button>
      <Button
        variant="outline"
        size="sm"
        class="shrink-0"
        disabled={busy || !ready || (status?.subs ?? 0) === 0}
        onclick={() => void sendTest()}
      >
        发送测试通知
      </Button>
    </div>

    {#if status}
      <div
        class="rounded-lg border border-line bg-surface-2/50 p-2 text-[0.6875rem] leading-relaxed"
      >
        <div class="flex flex-wrap gap-x-3 gap-y-0.5 text-ink-2">
          <span class={status.configured ? 'text-jade' : 'text-p-high'}>
            密钥：{status.configured ? '已配置' : '未配置'}
          </span>
          <span>已订阅 {status.subs} 台设备</span>
          <span class={subbed ? 'text-jade' : 'text-ink-3'}>
            本设备：{subbed === null ? '检测中' : subbed ? '已订阅' : '未订阅'}
          </span>
        </div>
        {#if status.lastOkAt}
          <p class="mt-1 text-ink-3">
            最近一次成功送达：{status.lastOkAt.slice(0, 16).replace('T', ' ')}
          </p>
        {:else if status.subs > 0}
          <p class="mt-1 text-ink-3">还没成功送达过。可先点「发送测试通知」确认通道是否通畅。</p>
        {/if}
        {#if status.configured && status.subs === 0}
          <p class="mt-1 text-ink-3">配好密钥后还需要在这台设备上点一次「开启本设备推送」。</p>
        {/if}
      </div>
    {/if}
  </div>
</Field>
