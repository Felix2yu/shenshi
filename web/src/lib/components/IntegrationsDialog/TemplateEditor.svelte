<script lang="ts">
  import { api } from '../../../api/client';
  import { useStore } from '../../../store/AppStore.svelte';
  import type { Priority, TaskTemplate } from '../../../types';
  import { Button, Field, cx, inputClass } from '../ui';

  let {
    draft,
    onClose,
    onSaved
  }: {
    draft: TaskTemplate;
    onClose: () => void;
    onSaved: (t: TaskTemplate) => void;
  } = $props();

  const store = useStore();
  // 一次性快照：本地编辑态只在挂载时取一次 prop，之后不跟随 prop 变化
  // （与 $state 初值语义相同；包一层箭头让编译器确认这是初值读取，不触发
  //  state_referenced_locally 警告）
  const initial = (() => draft)();
  let name = $state(initial.name);
  let title = $state(initial.title);
  let notes = $state(initial.notes);
  let listId = $state<number | ''>(initial.listId ?? '');
  let priority = $state(initial.priority);
  let dueOffset = $state<string>(initial.dueOffset === null ? '' : String(initial.dueOffset));
  let dueTime = $state(initial.dueTime ?? '');
  let subtasks = $state(initial.subtasks.join('\n'));
  let repeatRule = $state(initial.repeatRule ?? '');
  let saving = $state(false);
  const SUBTASK_PLACEHOLDER = '整理议程\n同步进度';

  const save = async () => {
    if (!name.trim() || !title.trim()) {
      store.toast('模板名称与任务标题都要填', 'error');
      return;
    }
    saving = true;
    try {
      const patch = {
        name: name.trim(),
        title: title.trim(),
        notes,
        listId: listId === '' ? null : Number(listId),
        priority,
        dueOffset: dueOffset.trim() === '' ? null : Number(dueOffset),
        dueTime: dueTime.trim() === '' ? null : dueTime.trim(),
        repeatRule: repeatRule.trim() === '' ? null : repeatRule.trim(),
        subtasks: subtasks
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean)
      };
      const saved = draft.id
        ? await api.updateTemplate(draft.id, patch)
        : await api.createTemplate(patch);
      onSaved(saved);
    } catch (err) {
      store.toast(err instanceof Error ? err.message : '保存失败', 'error');
    } finally {
      saving = false;
    }
  };
</script>

<div class="space-y-3 rounded-xl border border-line bg-surface-2/40 p-3" data-template-editor>
  <div class="grid gap-2 sm:grid-cols-2">
    <Field label="模板名称">
      <input bind:value={name} class={inputClass} placeholder="每周例会" />
    </Field>
    <Field label="任务标题">
      <input bind:value={title} class={inputClass} placeholder="周会前同步本周计划" />
    </Field>
  </div>

  <Field label="备注">
    <textarea
      bind:value={notes}
      rows="2"
      class={cx(inputClass, 'resize-none')}
      placeholder="可选，支持 Markdown"></textarea>
  </Field>

  <div class="grid gap-2 sm:grid-cols-3">
    <Field label="放入清单">
      <select
        value={listId}
        onchange={(e) =>
          (listId =
            (e.currentTarget as HTMLSelectElement).value === ''
              ? ''
              : Number((e.currentTarget as HTMLSelectElement).value))}
        class={inputClass}
      >
        <option value="">收集箱</option>
        {#each store.lists as l (l.id)}
          <option value={l.id}>{l.name}</option>
        {/each}
      </select>
    </Field>
    <Field label="优先级">
      <select
        value={priority}
        onchange={(e) =>
          (priority = Number((e.currentTarget as HTMLSelectElement).value) as Priority)}
        class={inputClass}
      >
        <option value={0}>无</option>
        <option value={1}>低</option>
        <option value={2}>中</option>
        <option value={3}>高</option>
      </select>
    </Field>
    <Field label="几天后到期" hint="留空则不带日期">
      <input bind:value={dueOffset} class={inputClass} inputmode="numeric" placeholder="0 = 今天" />
    </Field>
  </div>

  <div class="grid gap-2 sm:grid-cols-2">
    <Field label="时间" hint="HH:MM，留空不限时">
      <input type="time" bind:value={dueTime} class={inputClass} placeholder="09:30" />
    </Field>
    <Field label="重复规则" hint="留空不重复">
      <input bind:value={repeatRule} class={inputClass} placeholder="weekly:1" />
    </Field>
  </div>

  <Field label="子任务" hint="一行一条">
    <textarea
      bind:value={subtasks}
      rows="2"
      class={cx(inputClass, 'resize-none')}
      placeholder={SUBTASK_PLACEHOLDER}></textarea>
  </Field>

  <div class="flex justify-end gap-2">
    <Button variant="outline" size="sm" onclick={onClose}>取消</Button>
    <Button size="sm" onclick={() => void save()} disabled={saving}>
      {saving ? '保存中…' : '保存模板'}
    </Button>
  </div>
</div>
