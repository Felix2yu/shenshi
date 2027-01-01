<script lang="ts">
  /**
   * 服务端推送（Apprise）设置区块。
   * 地址走本地草稿、失焦才落库；测试按钮直接测输入框里的当前内容——
   * 「填完就测、满意再存」比「先存再测」顺手。
   */
  import { api } from '../../../api/client';
  import { relativeTime } from '../../../lib/date';
  import type { PushStatus, PushTestResult } from '../../../types';
  import { useStore } from '../../../store/AppStore.svelte';
  import { Button, Field, cx, inputClass } from '../ui';
  import { splitPushUrls } from './shared';

  const store = useStore();
  const PUSH_PLACEHOLDER = 'ntfy://服务器地址/主题\nbark://密钥@api.day.app';
  let urlsDraft = $state<string | null>(null);
  let baseDraft = $state<string | null>(null);
  let status = $state<PushStatus | null>(null);
  let results = $state<PushTestResult[] | null>(null);
  let testing = $state(false);
  const saved = $derived(store.settings['push.appriseUrls'] ?? '');
  const value = $derived(urlsDraft ?? saved);

  const loadStatus = async () => {
    try {
      status = await api.pushStatus();
    } catch (e) {
      store.toast(e instanceof Error ? e.message : '读取推送状态失败', 'error');
    }
  };

  const runTest = async () => {
    const urls = splitPushUrls(value);
    if (urls.length === 0) {
      store.toast('请先填写至少一条推送地址', 'info');
      return;
    }
    testing = true;
    results = null;
    try {
      const res = await api.pushTest(urls);
      results = res.results;
    } catch (e) {
      store.toast(e instanceof Error ? e.message : '测试发送失败', 'error');
    } finally {
      testing = false;
    }
  };
</script>

<Field
  label="推送通知"
  hint="提醒到期与每日概览经 Apprise 推到手机等渠道，页面没开也能收到。地址每行一条，# 开头为注释。"
>
  <div class="space-y-2">
    <div class="flex flex-wrap items-center gap-x-4 gap-y-1.5">
      <label class="flex items-center gap-2 text-[0.78125rem] whitespace-nowrap text-ink-2">
        <input
          type="checkbox"
          class="h-3.5 w-3.5 accent-[var(--seal)]"
          aria-label="开启服务端推送"
          checked={store.settings['push.enabled'] === '1'}
          onchange={(e) =>
            void store.saveSettings({
              'push.enabled': (e.currentTarget as HTMLInputElement).checked ? '1' : '0'
            })}
        />
        开启服务端推送
      </label>
      <label class="flex items-center gap-2 text-[0.78125rem] whitespace-nowrap text-ink-2">
        <input
          type="checkbox"
          class="h-3.5 w-3.5 accent-[var(--seal)]"
          aria-label="开启每日概览推送"
          checked={store.settings['push.dailyEnabled'] === '1'}
          onchange={(e) =>
            void store.saveSettings({
              'push.dailyEnabled': (e.currentTarget as HTMLInputElement).checked ? '1' : '0'
            })}
        />
        每日概览
      </label>
      <input
        type="time"
        class="w-[7.5rem] shrink-0 rounded-lg border border-control-line bg-surface px-2 py-1 text-[0.78125rem] text-ink transition-colors outline-none focus:border-seal"
        aria-label="每日概览推送时间"
        title="每日概览的推送时间"
        value={store.settings['push.dailyTime'] || '09:00'}
        onchange={(e) =>
          void store.saveSettings({
            'push.dailyTime': (e.currentTarget as HTMLInputElement).value
          })}
      />
    </div>
    <textarea
      class={cx(inputClass, 'min-h-[4.5rem] font-mono text-[0.75rem] leading-relaxed')}
      placeholder={PUSH_PLACEHOLDER}
      aria-label="Apprise 推送地址，每行一条"
      {value}
      oninput={(e) => (urlsDraft = (e.currentTarget as HTMLTextAreaElement).value)}
      onblur={() => {
        if (urlsDraft !== null && urlsDraft !== saved) {
          const v = urlsDraft;
          urlsDraft = null;
          void store.saveSettings({ 'push.appriseUrls': v });
        }
      }}></textarea>
    <div class="space-y-1">
      <label class="block text-[0.71875rem] text-ink-2" for="shenshi-push-base">
        站点地址（用于推送里的「打开」链接）
      </label>
      <input
        id="shenshi-push-base"
        type="url"
        inputmode="url"
        placeholder="https://shenshi.example.com"
        class={cx(inputClass, 'font-mono text-[0.75rem]')}
        value={baseDraft ?? (store.settings['push.baseUrl'] || '')}
        oninput={(e) => (baseDraft = (e.currentTarget as HTMLInputElement).value)}
        onblur={() => {
          if (baseDraft === null) return;
          const v = baseDraft.trim().replace(/\/+$/, '');
          baseDraft = null;
          if (v !== (store.settings['push.baseUrl'] || ''))
            void store.saveSettings({ 'push.baseUrl': v });
        }}
      />
      <p class="text-[0.6875rem] leading-relaxed text-ink-3">
        服务端发出推送时无从知道自己被哪个域名访问，填一次之后，提醒消息会带上「打开」链接，点一下直达那条任务。
      </p>
    </div>
    <div class="flex flex-wrap items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        class="shrink-0"
        disabled={testing}
        onclick={() => void runTest()}
      >
        {testing ? '发送中…' : '发送测试推送'}
      </Button>
      <Button variant="outline" size="sm" class="shrink-0" onclick={() => void loadStatus()}>
        推送自检
      </Button>
      {#if results}
        <span class="min-w-0 flex-1 space-y-0.5 text-[0.6875rem] leading-relaxed">
          {#each results as r (r.url)}
            <span class={cx('block truncate', r.ok ? 'text-jade' : 'text-p-high')}>
              {r.ok ? '✓' : '✗'}
              {r.url}{r.error ? ` · ${r.error}` : ''}
            </span>
          {/each}
        </span>
      {:else}
        <span class="text-[0.6875rem] text-ink-3"> 测试用的是输入框当前内容，不必先保存。 </span>
      {/if}
    </div>
    {#if status}
      <div
        class="rounded-lg border border-line bg-surface-2/50 p-2 text-[0.6875rem] leading-relaxed"
      >
        <div class="flex flex-wrap gap-x-3 gap-y-0.5 text-ink-2">
          <span class={status.enabled ? 'text-jade' : 'text-p-high'}>
            开关：{status.enabled ? '已开启' : '未开启'}
          </span>
          <span>渠道 {status.channels} 条</span>
          <span>每日概览：{status.daily ? status.dailyTime : '关'}</span>
        </div>
        {#if status.recent.length === 0}
          <p class="mt-1 text-ink-3">
            还没有推送记录。到点的提醒会在下一个巡检周期发出（约 30 秒内）。
          </p>
        {:else}
          <ul class="mt-1 space-y-0.5">
            {#each status.recent.slice(0, 5) as r (r.key)}
              <li class="flex gap-1.5">
                <span class={r.ok ? 'text-jade' : 'text-p-high'}>{r.ok ? '✓' : '✗'}</span>
                <span class="text-ink-3">{r.kind === 'daily' ? '每日概览' : '提醒'}</span>
                <span class="text-ink-3">{relativeTime(r.sentAt)}</span>
                {#if r.error}
                  <span class="min-w-0 flex-1 truncate text-p-high">{r.error}</span>
                {/if}
              </li>
            {/each}
          </ul>
        {/if}
      </div>
    {/if}
  </div>
</Field>
