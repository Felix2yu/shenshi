<script lang="ts">
  import { api } from '../../../api/client';
  import { useStore } from '../../../store/AppStore.svelte';
  import type { Webhook } from '../../../types';
  import { WEBHOOK_EVENTS, WEBHOOK_EVENT_LABEL } from '../../../types';
  import { Button, Field, inputClass } from '../ui';

  let {
    draft,
    onClose,
    onSaved
  }: {
    draft: Webhook | null;
    onClose: () => void;
    onSaved: () => void;
  } = $props();

  const store = useStore();
  // 一次性快照：本地编辑态只在挂载时取一次 prop，之后不跟随 prop 变化
  // （与 $state 初值语义相同；包一层箭头让编译器确认这是初值读取，不触发
  //  state_referenced_locally 警告）
  const initial = (() => draft)();
  let name = $state(initial?.name ?? '');
  let url = $state(initial?.url ?? '');
  let secret = $state('');
  let events = $state<string[]>(initial?.events ?? ['task.created', 'task.completed']);
  let enabled = $state(initial?.enabled ?? true);
  let saving = $state(false);

  const save = async () => {
    if (!url.trim()) {
      store.toast('回调地址不能为空', 'error');
      return;
    }
    saving = true;
    try {
      const body = { name: name.trim(), url: url.trim(), events, enabled };
      if (draft) {
        await api.updateWebhook(draft.id, secret ? { ...body, secret } : body);
      } else {
        await api.createWebhook({ ...body, secret });
      }
      onSaved();
    } catch (err) {
      store.toast(err instanceof Error ? err.message : '保存失败', 'error');
    } finally {
      saving = false;
    }
  };
</script>

<div class="space-y-3 rounded-xl border border-line bg-surface-2/40 p-3" data-webhook-editor>
  <Field label="名称" hint="给自己看的备注">
    <input bind:value={name} class={inputClass} placeholder="同步到笔记" />
  </Field>
  <Field label="回调地址" hint="必须是 http:// 或 https:// 开头">
    <input bind:value={url} class={inputClass} placeholder="https://example.com/hook" />
  </Field>
  <Field
    label="签名密钥"
    hint={draft?.hasSecret
      ? '留空表示保持不变；填了就覆盖'
      : '可留空；填了会在请求头带上 HMAC 签名'}
  >
    <input type="password" bind:value={secret} class={inputClass} autocomplete="new-password" />
  </Field>
  <Field label="订阅事件">
    <div class="flex flex-wrap gap-2">
      {#each WEBHOOK_EVENTS as e (e)}
        <label class="flex items-center gap-1.5 text-[0.75rem] text-ink-2">
          <input
            type="checkbox"
            class="h-3.5 w-3.5 accent-[var(--seal)]"
            checked={events.includes(e)}
            onchange={(ev) =>
              (events = (ev.currentTarget as HTMLInputElement).checked
                ? [...events, e]
                : events.filter((x) => x !== e))}
          />
          {WEBHOOK_EVENT_LABEL[e]}
        </label>
      {/each}
    </div>
  </Field>
  <label class="flex items-center gap-2 text-[0.78125rem] text-ink-2">
    <input
      type="checkbox"
      class="h-3.5 w-3.5 accent-[var(--seal)]"
      checked={enabled}
      onchange={(e) => (enabled = (e.currentTarget as HTMLInputElement).checked)}
    />
    启用
  </label>
  <div class="flex justify-end gap-2">
    <Button variant="outline" size="sm" onclick={onClose}>取消</Button>
    <Button size="sm" onclick={() => void save()} disabled={saving}>
      {saving ? '保存中…' : '保存'}
    </Button>
  </div>
</div>
