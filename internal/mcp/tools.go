package mcp

import (
	"context"
	"strings"

	"github.com/Felix2yu/shenshi/internal/model"
	"github.com/Felix2yu/shenshi/internal/store"
	sdkmcp "github.com/modelcontextprotocol/go-sdk/mcp"
)

// registerTools 注册全部 MCP 工具。读工具无副作用；写工具复用 store 的
// 幂等语义（完成/恢复为置位而非翻转），删除类操作要求 confirm 二次确认。
func (d *Deps) registerTools(s *sdkmcp.Server) {
	sdkmcp.AddTool(s, &sdkmcp.Tool{
		Name:        "today_overview",
		Description: "今日总览：今日任务、逾期任务、收集箱、各智能清单计数，以及习惯今日打卡状态与连续天数",
		Annotations: &sdkmcp.ToolAnnotations{ReadOnlyHint: true},
	}, func(_ context.Context, _ *sdkmcp.CallToolRequest, _ struct{}) (*sdkmcp.CallToolResult, Result, error) {
		ov, err := d.todayOverview(context.Background())
		return d.result(ov, err)
	})

	sdkmcp.AddTool(s, &sdkmcp.Tool{
		Name: "search_tasks",
		Description: "按智能清单、清单、分组、标签、优先级、四象限、关键词与日期范围筛选任务。" +
			"smart 可取 inbox|today|tomorrow|week|next7|overdue|all|done|nodate|high|starred|updated|recentdone",
		Annotations: &sdkmcp.ToolAnnotations{ReadOnlyHint: true},
	}, func(_ context.Context, _ *sdkmcp.CallToolRequest, in searchTasksIn) (*sdkmcp.CallToolResult, Result, error) {
		f := store.TaskFilter{
			Smart:    strings.TrimSpace(in.Smart),
			Status:   strings.TrimSpace(in.Status),
			Search:   strings.TrimSpace(in.Search),
			Quadrant: strings.TrimSpace(in.Quadrant),
			SortBy:   strings.TrimSpace(in.SortBy),
		}
		if in.ListID != nil {
			v := *in.ListID
			f.ListID = &v
		}
		if in.FolderID != nil {
			v := *in.FolderID
			f.FolderID = &v
		}
		if in.TagID != nil {
			v := *in.TagID
			f.TagID = &v
		}
		if in.Priority != nil {
			v := *in.Priority
			f.Priority = &v
		}
		if in.From != nil && strings.TrimSpace(*in.From) != "" {
			v := strings.TrimSpace(*in.From)
			f.From = &v
		}
		if in.To != nil && strings.TrimSpace(*in.To) != "" {
			v := strings.TrimSpace(*in.To)
			f.To = &v
		}
		if in.IncludeArchived {
			f.TaskArchived = boolPtr(true)
		}
		limit := in.Limit
		if limit <= 0 {
			limit = 50
		}
		if limit > 200 {
			limit = 200
		}
		f.Limit = limit
		tasks, err := d.Store.ListTasks(f)
		if err != nil {
			return d.result(nil, err)
		}
		total, err := d.Store.CountTasks(f)
		if err != nil {
			return d.result(nil, err)
		}
		return d.result(map[string]any{
			"count": len(tasks),
			"total": total,
			"tasks": briefs(tasks),
		}, nil)
	})

	sdkmcp.AddTool(s, &sdkmcp.Tool{
		Name:        "get_task",
		Description: "读取单个任务详情：标题、备注、日期时间、优先级、四象限、标签、子任务、附件元数据、任务关联",
		Annotations: &sdkmcp.ToolAnnotations{ReadOnlyHint: true},
	}, func(_ context.Context, _ *sdkmcp.CallToolRequest, in struct {
		ID int64 `json:"id" jsonschema:"任务 ID"`
	}) (*sdkmcp.CallToolResult, Result, error) {
		t, err := d.Store.GetTask(in.ID)
		return d.result(t, err)
	})

	sdkmcp.AddTool(s, &sdkmcp.Tool{
		Name:        "create_task",
		Description: "新建任务：标题必填；可带日期/时间、优先级、清单、标签、备注、四象限与预计时长。缺省进入收集箱",
		Annotations: &sdkmcp.ToolAnnotations{DestructiveHint: boolPtr(false)},
	}, func(_ context.Context, _ *sdkmcp.CallToolRequest, in createTaskIn) (*sdkmcp.CallToolResult, Result, error) {
		title := strings.TrimSpace(in.Title)
		if title == "" {
			return d.result(nil, store.ValidationError{Msg: "任务标题不能为空"})
		}
		ti := model.TaskInput{
			Title: model.Opt[string]{Set: true, Value: title},
		}
		if in.Notes != nil {
			ti.Notes = model.Opt[string]{Set: true, Value: *in.Notes}
		}
		if in.ListID != nil {
			ti.ListID = model.Opt[int64]{Set: true, Value: *in.ListID}
		}
		if in.Priority != nil {
			ti.Priority = model.Opt[int]{Set: true, Value: *in.Priority}
		}
		if v, ok := clearable(in.DueDate); ok {
			ti.DueDate = v
		}
		if in.DueTime != nil {
			v := strings.TrimSpace(*in.DueTime)
			ti.DueTime = model.Opt[*string]{Set: true, Value: &v}
		}
		if v, ok := clearable(in.StartDate); ok {
			ti.StartDate = v
		}
		if in.URL != nil {
			ti.URL = model.Opt[string]{Set: true, Value: strings.TrimSpace(*in.URL)}
		}
		if in.Important != nil {
			ti.Important = model.Opt[bool]{Set: true, Value: *in.Important}
		}
		if in.Urgent != nil {
			ti.Urgent = model.Opt[bool]{Set: true, Value: *in.Urgent}
		}
		if in.Starred != nil {
			ti.Starred = model.Opt[bool]{Set: true, Value: *in.Starred}
		}
		if in.EstimateMinutes != nil {
			ti.EstimateMinutes = model.Opt[int]{Set: true, Value: *in.EstimateMinutes}
		}
		if in.RepeatRule != nil && strings.TrimSpace(*in.RepeatRule) != "" {
			v := strings.TrimSpace(*in.RepeatRule)
			ti.RepeatRule = model.Opt[*string]{Set: true, Value: &v}
		}
		if len(in.Tags) > 0 {
			ids, err := d.Store.EnsureTags(in.Tags)
			if err != nil {
				return d.result(nil, err)
			}
			ti.TagIDs = model.Opt[[]int64]{Set: true, Value: ids}
		}
		inbox, err := d.Store.InboxListID()
		if err != nil {
			return d.result(nil, err)
		}
		t, err := d.Store.CreateTask(ti, inbox)
		return d.result(t, err)
	})

	sdkmcp.AddTool(s, &sdkmcp.Tool{
		Name: "update_task",
		Description: "修改任务的部分字段：标题、备注、清单、优先级、日期/时间、标签、四象限、收藏/置顶/归档、状态、预计时长。" +
			"未传的字段保持不变；due_date/due_time/start_date/url/repeat_rule 传 \"null\" 或空串表示清空",
		Annotations: &sdkmcp.ToolAnnotations{DestructiveHint: boolPtr(false)},
	}, func(_ context.Context, _ *sdkmcp.CallToolRequest, in updateTaskIn) (*sdkmcp.CallToolResult, Result, error) {
		ti := model.TaskInput{}
		if in.Title != nil {
			ti.Title = model.Opt[string]{Set: true, Value: strings.TrimSpace(*in.Title)}
		}
		if in.Notes != nil {
			ti.Notes = model.Opt[string]{Set: true, Value: *in.Notes}
		}
		if in.ListID != nil {
			ti.ListID = model.Opt[int64]{Set: true, Value: *in.ListID}
		}
		if in.Priority != nil {
			ti.Priority = model.Opt[int]{Set: true, Value: *in.Priority}
		}
		if in.Status != nil {
			ti.Status = model.Opt[string]{Set: true, Value: strings.TrimSpace(*in.Status)}
		}
		if v, ok := clearable(in.DueDate); ok {
			ti.DueDate = v
		}
		if v, ok := clearable(in.DueTime); ok {
			ti.DueTime = v
		}
		if v, ok := clearable(in.StartDate); ok {
			ti.StartDate = v
		}
		if v, ok := clearable(in.URL); ok {
			ti.URL = model.Opt[string]{Set: true, Value: ptrStringValue(v)}
		}
		if v, ok := clearable(in.RepeatRule); ok {
			ti.RepeatRule = v
		}
		if in.Important != nil {
			ti.Important = model.Opt[bool]{Set: true, Value: *in.Important}
		}
		if in.Urgent != nil {
			ti.Urgent = model.Opt[bool]{Set: true, Value: *in.Urgent}
		}
		if in.Starred != nil {
			ti.Starred = model.Opt[bool]{Set: true, Value: *in.Starred}
		}
		if in.Pinned != nil {
			ti.Pinned = model.Opt[bool]{Set: true, Value: *in.Pinned}
		}
		if in.Archived != nil {
			ti.Archived = model.Opt[bool]{Set: true, Value: *in.Archived}
		}
		if in.EstimateMinutes != nil {
			ti.EstimateMinutes = model.Opt[int]{Set: true, Value: *in.EstimateMinutes}
		}
		if in.Tags != nil {
			ids, err := d.Store.EnsureTags(*in.Tags)
			if err != nil {
				return d.result(nil, err)
			}
			ti.TagIDs = model.Opt[[]int64]{Set: true, Value: ids}
		}
		t, err := d.Store.UpdateTask(in.ID, ti)
		return d.result(t, err)
	})

	sdkmcp.AddTool(s, &sdkmcp.Tool{
		Name:        "complete_task",
		Description: "把任务置为已完成（幂等：已完成的任务保持不变）。重复任务会按规则续期出下一次任务",
		Annotations: &sdkmcp.ToolAnnotations{DestructiveHint: boolPtr(false)},
	}, func(_ context.Context, _ *sdkmcp.CallToolRequest, in struct {
		ID int64 `json:"id" jsonschema:"任务 ID"`
	}) (*sdkmcp.CallToolResult, Result, error) {
		tr, err := d.Store.CompleteTask(in.ID)
		return d.result(tr, err)
	})

	sdkmcp.AddTool(s, &sdkmcp.Tool{
		Name:        "reopen_task",
		Description: "把已完成任务恢复为未完成（幂等：未完成的任务保持不变）",
		Annotations: &sdkmcp.ToolAnnotations{DestructiveHint: boolPtr(false)},
	}, func(_ context.Context, _ *sdkmcp.CallToolRequest, in struct {
		ID int64 `json:"id" jsonschema:"任务 ID"`
	}) (*sdkmcp.CallToolResult, Result, error) {
		tr, err := d.Store.ReopenTask(in.ID)
		return d.result(tr, err)
	})

	sdkmcp.AddTool(s, &sdkmcp.Tool{
		Name: "batch_tasks",
		Description: "批量操作任务。action 可取 delete|complete|reopen|move|pin|unpin|star|unstar|archive|unarchive；" +
			"move 可配 list_id / due_date。delete 必须先传 confirm=true，否则只返回将被删除的任务预览",
		Annotations: &sdkmcp.ToolAnnotations{DestructiveHint: boolPtr(true)},
	}, func(_ context.Context, _ *sdkmcp.CallToolRequest, in batchTasksIn) (*sdkmcp.CallToolResult, Result, error) {
		if len(in.IDs) == 0 {
			return d.result(nil, store.ValidationError{Msg: "未选择任何任务"})
		}
		action := strings.TrimSpace(in.Action)
		if action == "delete" && !in.Confirm {
			preview := []taskBrief{}
			for _, id := range in.IDs {
				t, err := d.Store.GetTask(id)
				if err != nil {
					continue
				}
				preview = append(preview, brief(*t))
			}
			return d.result(map[string]any{
				"dryRun":  true,
				"action":  action,
				"preview": preview,
				"message": "删除不可在界面上恢复（仅可通过历史撤销）；确认后带 confirm=true 重新调用",
			}, nil)
		}
		n, err := d.Store.BatchAction(in.IDs, action, in.ListID, in.DueDate)
		if err != nil {
			return d.result(nil, err)
		}
		return d.result(map[string]any{"ok": true, "affected": n, "action": action}, nil)
	})

	sdkmcp.AddTool(s, &sdkmcp.Tool{
		Name:        "habits_summary",
		Description: "习惯列表与区间统计：连续天数、达标次数/应达次数、达成率、今日是否已达标",
		Annotations: &sdkmcp.ToolAnnotations{ReadOnlyHint: true},
	}, func(_ context.Context, _ *sdkmcp.CallToolRequest, in struct {
		From            string `json:"from,omitempty" jsonschema:"起始日期 YYYY-MM-DD，默认 7 天前"`
		To              string `json:"to,omitempty" jsonschema:"结束日期 YYYY-MM-DD，默认今天"`
		IncludeArchived bool   `json:"include_archived,omitempty" jsonschema:"是否包含已归档习惯"`
	}) (*sdkmcp.CallToolResult, Result, error) {
		from := strings.TrimSpace(in.From)
		to := strings.TrimSpace(in.To)
		if to == "" {
			to = d.today()
		}
		if from == "" {
			from = d.now().AddDate(0, 0, -6).Format("2006-01-02")
		}
		list, err := d.habitBriefs(from, to, in.IncludeArchived)
		if err != nil {
			return d.result(nil, err)
		}
		return d.result(map[string]any{"from": from, "to": to, "habits": list}, nil)
	})

	sdkmcp.AddTool(s, &sdkmcp.Tool{
		Name: "check_habit",
		Description: "习惯打卡：count 缺省表示打卡 +1 次；count=0 表示撤销当天打卡；count=N 表示把当天次数设为 N。" +
			"day 缺省为今天",
		Annotations: &sdkmcp.ToolAnnotations{DestructiveHint: boolPtr(false)},
	}, func(_ context.Context, _ *sdkmcp.CallToolRequest, in checkHabitIn) (*sdkmcp.CallToolResult, Result, error) {
		day := strings.TrimSpace(in.Day)
		if day == "" {
			day = d.today()
		}
		ci := store.CheckInput{Day: day, Count: in.Count, Note: in.Note}
		log, err := d.Store.CheckIn(in.HabitID, ci)
		if err != nil {
			return d.result(nil, err)
		}
		if log == nil {
			return d.result(map[string]any{
				"ok": true, "habitId": in.HabitID, "day": day,
				"message": "当天打卡已撤销",
			}, nil)
		}
		return d.result(map[string]any{"ok": true, "log": log}, nil)
	})

	sdkmcp.AddTool(s, &sdkmcp.Tool{
		Name:        "get_review",
		Description: "读取某日的日复盘（心情、做成什么、卡在哪、明天先做什么）；没有记录时返回空记录",
		Annotations: &sdkmcp.ToolAnnotations{ReadOnlyHint: true},
	}, func(_ context.Context, _ *sdkmcp.CallToolRequest, in struct {
		Date string `json:"date,omitempty" jsonschema:"日期 YYYY-MM-DD，默认今天"`
	}) (*sdkmcp.CallToolResult, Result, error) {
		date := strings.TrimSpace(in.Date)
		if date == "" {
			date = d.today()
		}
		rev, err := d.Store.GetReview(date)
		return d.result(rev, err)
	})

	sdkmcp.AddTool(s, &sdkmcp.Tool{
		Name: "save_review",
		Description: "写入/更新某日的日复盘。只更新传入的字段，其余字段保留既有内容。" +
			"字段：mood（心情）、wins（做成什么）、blockers（卡在哪）、tomorrow（明天先做什么）",
		Annotations: &sdkmcp.ToolAnnotations{DestructiveHint: boolPtr(false)},
	}, func(_ context.Context, _ *sdkmcp.CallToolRequest, in saveReviewIn) (*sdkmcp.CallToolResult, Result, error) {
		date := strings.TrimSpace(in.Date)
		if date == "" {
			date = d.today()
		}
		cur, err := d.Store.GetReview(date)
		if err != nil {
			return d.result(nil, err)
		}
		rev := store.ReviewInput{
			Date: date, Mood: cur.Mood, Wins: cur.Wins, Blockers: cur.Blockers, Tomorrow: cur.Tomorrow,
		}
		if in.Mood != nil {
			rev.Mood = *in.Mood
		}
		if in.Wins != nil {
			rev.Wins = *in.Wins
		}
		if in.Blockers != nil {
			rev.Blockers = *in.Blockers
		}
		if in.Tomorrow != nil {
			rev.Tomorrow = *in.Tomorrow
		}
		saved, err := d.Store.UpsertReview(rev)
		return d.result(saved, err)
	})

	sdkmcp.AddTool(s, &sdkmcp.Tool{
		Name:        "get_stats",
		Description: "统计数据：待办/完成总量、今日完成、逾期数、完成率、连续完成天数、专注分钟，以及趋势与清单/优先级/四象限分布",
		Annotations: &sdkmcp.ToolAnnotations{ReadOnlyHint: true},
	}, func(_ context.Context, _ *sdkmcp.CallToolRequest, in struct {
		Days int `json:"days,omitempty" jsonschema:"趋势窗口天数，默认 30，范围 1-366"`
	}) (*sdkmcp.CallToolResult, Result, error) {
		days := in.Days
		if days <= 0 {
			days = 30
		}
		st, err := d.Store.Stats(days)
		return d.result(st, err)
	})
}

func boolPtr(v bool) *bool { return &v }

func ptrStringValue(o model.Opt[*string]) string {
	if o.Value == nil {
		return ""
	}
	return *o.Value
}

type searchTasksIn struct {
	Smart           string  `json:"smart,omitempty" jsonschema:"智能清单：inbox|today|tomorrow|week|next7|overdue|all|done|nodate|high|starred|updated|recentdone"`
	ListID          *int64  `json:"list_id,omitempty" jsonschema:"清单 ID"`
	FolderID        *int64  `json:"folder_id,omitempty" jsonschema:"清单分组 ID"`
	TagID           *int64  `json:"tag_id,omitempty" jsonschema:"标签 ID"`
	Priority        *int    `json:"priority,omitempty" jsonschema:"优先级 0 无 / 1 低 / 2 中 / 3 高"`
	Status          string  `json:"status,omitempty" jsonschema:"状态过滤：todo|done|all"`
	Quadrant        string  `json:"quadrant,omitempty" jsonschema:"四象限：1 重要且紧急 / 2 重要不紧急 / 3 紧急不重要 / 4 都不"`
	Search          string  `json:"search,omitempty" jsonschema:"关键词（匹配标题与备注）"`
	From            *string `json:"from,omitempty" jsonschema:"到期日下界 YYYY-MM-DD"`
	To              *string `json:"to,omitempty" jsonschema:"到期日上界 YYYY-MM-DD"`
	SortBy          string  `json:"sort_by,omitempty" jsonschema:"排序：smart|manual|priority|due|created|updated|completed|title"`
	Limit           int     `json:"limit,omitempty" jsonschema:"返回条数，默认 50，上限 200"`
	IncludeArchived bool    `json:"include_archived,omitempty" jsonschema:"是否包含已归档任务"`
}

type createTaskIn struct {
	Title           string   `json:"title" jsonschema:"任务标题（必填）"`
	Notes           *string  `json:"notes,omitempty" jsonschema:"备注"`
	ListID          *int64   `json:"list_id,omitempty" jsonschema:"清单 ID，缺省进入收集箱"`
	Priority        *int     `json:"priority,omitempty" jsonschema:"优先级 0 无 / 1 低 / 2 中 / 3 高"`
	DueDate         *string  `json:"due_date,omitempty" jsonschema:"到期日 YYYY-MM-DD"`
	DueTime         *string  `json:"due_time,omitempty" jsonschema:"到期时刻 HH:MM"`
	StartDate       *string  `json:"start_date,omitempty" jsonschema:"计划开始日 YYYY-MM-DD"`
	Tags            []string `json:"tags,omitempty" jsonschema:"标签名列表，不存在的标签会自动创建"`
	URL             *string  `json:"url,omitempty" jsonschema:"关联链接"`
	Important       *bool    `json:"important,omitempty" jsonschema:"四象限：重要"`
	Urgent          *bool    `json:"urgent,omitempty" jsonschema:"四象限：紧急"`
	Starred         *bool    `json:"starred,omitempty" jsonschema:"是否收藏"`
	EstimateMinutes *int     `json:"estimate_minutes,omitempty" jsonschema:"预计时长（分钟）"`
	RepeatRule      *string  `json:"repeat_rule,omitempty" jsonschema:"重复规则（如每天/每周/自定义 RRULE 表达式）"`
}

type updateTaskIn struct {
	ID              int64     `json:"id" jsonschema:"任务 ID"`
	Title           *string   `json:"title,omitempty" jsonschema:"新标题"`
	Notes           *string   `json:"notes,omitempty" jsonschema:"新备注"`
	ListID          *int64    `json:"list_id,omitempty" jsonschema:"移动到指定清单"`
	Priority        *int      `json:"priority,omitempty" jsonschema:"优先级 0 无 / 1 低 / 2 中 / 3 高"`
	Status          *string   `json:"status,omitempty" jsonschema:"状态：todo|in_progress|done"`
	DueDate         *string   `json:"due_date,omitempty" jsonschema:"到期日 YYYY-MM-DD；传 null 或空串清空"`
	DueTime         *string   `json:"due_time,omitempty" jsonschema:"到期时刻 HH:MM；传 null 或空串清空"`
	StartDate       *string   `json:"start_date,omitempty" jsonschema:"计划开始日 YYYY-MM-DD；传 null 或空串清空"`
	URL             *string   `json:"url,omitempty" jsonschema:"关联链接；传 null 或空串清空"`
	RepeatRule      *string   `json:"repeat_rule,omitempty" jsonschema:"重复规则；传 null 或空串清空"`
	Important       *bool     `json:"important,omitempty" jsonschema:"四象限：重要"`
	Urgent          *bool     `json:"urgent,omitempty" jsonschema:"四象限：紧急"`
	Starred         *bool     `json:"starred,omitempty" jsonschema:"是否收藏"`
	Pinned          *bool     `json:"pinned,omitempty" jsonschema:"是否置顶"`
	Archived        *bool     `json:"archived,omitempty" jsonschema:"是否归档"`
	EstimateMinutes *int      `json:"estimate_minutes,omitempty" jsonschema:"预计时长（分钟）"`
	Tags            *[]string `json:"tags,omitempty" jsonschema:"标签名列表（整体替换）；传 [] 清空标签"`
}

type batchTasksIn struct {
	IDs     []int64 `json:"ids" jsonschema:"任务 ID 列表"`
	Action  string  `json:"action" jsonschema:"delete|complete|reopen|move|pin|unpin|star|unstar|archive|unarchive"`
	ListID  *int64  `json:"list_id,omitempty" jsonschema:"move 时的目标清单 ID"`
	DueDate *string `json:"due_date,omitempty" jsonschema:"move 时的到期日 YYYY-MM-DD"`
	Confirm bool    `json:"confirm,omitempty" jsonschema:"delete 操作必须显式传 true 才执行"`
}

type checkHabitIn struct {
	HabitID int64   `json:"habit_id" jsonschema:"习惯 ID"`
	Day     string  `json:"day,omitempty" jsonschema:"日期 YYYY-MM-DD，默认今天"`
	Count   *int    `json:"count,omitempty" jsonschema:"缺省表示打卡 +1；0 表示撤销；N 表示设为 N 次"`
	Note    *string `json:"note,omitempty" jsonschema:"打卡备注"`
}

type saveReviewIn struct {
	Date     string  `json:"date,omitempty" jsonschema:"日期 YYYY-MM-DD，默认今天"`
	Mood     *string `json:"mood,omitempty" jsonschema:"心情"`
	Wins     *string `json:"wins,omitempty" jsonschema:"做成什么"`
	Blockers *string `json:"blockers,omitempty" jsonschema:"卡在哪"`
	Tomorrow *string `json:"tomorrow,omitempty" jsonschema:"明天先做什么"`
}
