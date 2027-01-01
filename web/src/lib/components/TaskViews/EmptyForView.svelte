<script lang="ts">
  import { QUOTES } from '../../../lib/quotes';
  import { EmptyState } from '../ui';

  let { emptyKey }: { emptyKey: keyof typeof QUOTES | string } = $props();

  const EMPTY_HINT: Record<string, string> = {
    inbox: '把脑子里的事先写下来，归属以后再定。',
    today: '今日无事，或可添一件真正要紧的。',
    tomorrow: '明天尚无安排。',
    week: '本周剩下的日子是空的。',
    next7: '未来七天还没有安排。',
    overdue: '没有逾期事项，节奏保持得不错。',
    nodate: '所有任务都已经排上了时间。',
    high: '还没有标为高优先级的任务。',
    starred: '点任务行右侧的星标，就能把它收到这里。',
    updated: '最近没有改动过任何任务。',
    recentdone: '这段时间还没有完成过什么。',
    all: '还没有任何任务。',
    done: '完成的任务会在这里留档。',
    list: '这个清单还是空的，从上面添加第一件事。',
    folder: '分组内还没有任务。',
    tag: '该标签下暂无任务。',
    search: '没有匹配的任务，换个关键词试试。',
    calendar: '这一段时间没有安排。',
    board: '这一列还是空的，把任务拖进来即可。',
    table: '这张表还没有内容。'
  };

  const quote = $derived(QUOTES[emptyKey as keyof typeof QUOTES] ?? QUOTES.all);
  const hint = $derived(EMPTY_HINT[emptyKey as string] ?? EMPTY_HINT.all);
</script>

<EmptyState text={quote.text} source={quote.source} {hint} />
