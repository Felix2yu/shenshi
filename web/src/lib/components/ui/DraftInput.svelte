<script lang="ts">
  /**
   * 受控的 date/time 输入，带本地草稿。
   *
   * 原生日期/时间输入是有「分段选中」态的：一旦 value 被外部改写，
   * 当前选中的那一段就被丢弃，下一次按键会另起一段 —— 表现为「输 2 再输 3，
   * 小时从 23 变成 3」。而任务字段落库是异步的（updateTask → reconcile 会重新
   * 拉取并回写 task/subtask），把 value 直接绑到远端，编辑期间的回写就会打断输入。
   *
   * 这里以本地草稿承接按键、落库走防抖，远端值只在未聚焦时同步；编辑期间一律以
   * 草稿为准，外部便不会在打字中途改写 DOM。
   * （Svelte 的闭包读到的永远是最新值，原 React 版的 useLatest 留档在这里不需要。）
   */
  import type { HTMLAttributes } from 'svelte/elements';

  import { useDebouncedCallback } from './shared';

  let {
    type,
    value,
    onCommit,
    className,
    title,
    placeholder,
    ...rest
  }: {
    type: 'date' | 'time';
    value: string;
    onCommit: (next: string) => void;
    className?: string;
    title?: string;
    placeholder?: string;
    'aria-label'?: string;
  } & Omit<HTMLAttributes<HTMLInputElement>, 'value' | 'oninput' | 'onchange'> = $props();

  let draft: string | null = $state(null);
  let focused = false;

  const commit = useDebouncedCallback((next: string) => onCommit(next), 350);

  // 远端值变化时同步草稿；正在编辑则忽略，避免打断分段输入。
  // 读一次 value 建立依赖（focused 是普通变量，不参与重跑判定）。
  $effect(() => {
    void value;
    if (!focused) draft = null;
  });

  // 卸载兜底：防抖还没触发就把面板关掉（或任务被移出当前视图）时补一次提交，免得丢编辑。
  // 卸载只取消不提交：丢不丢字由调用方决定（它才知道"关面板前是否该落库"）。
  $effect(() => () => {
    if (draft !== null && draft !== value) onCommit(draft);
    commit.cancel();
  });
</script>

<input
  {type}
  class={className}
  {title}
  {placeholder}
  {...rest}
  value={draft ?? value}
  onfocus={() => {
    focused = true;
  }}
  onblur={() => {
    focused = false;
    if (draft !== null && draft !== value) onCommit(draft);
  }}
  oninput={(e) => {
    draft = e.currentTarget.value;
    commit(draft);
  }}
/>
