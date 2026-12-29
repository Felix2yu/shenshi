package mcp

import (
	"context"
	"encoding/json"
	"path/filepath"
	"strings"
	"testing"

	"github.com/Felix2yu/shenshi/internal/model"
	"github.com/Felix2yu/shenshi/internal/store"
	sdkmcp "github.com/modelcontextprotocol/go-sdk/mcp"
)

// 本文件走真实 MCP 协议栈（内存传输 + initialize / tools/list / tools/call），
// 锁住对外承诺的工具清单、返回语义与写操作约束；不直接调 Deps 方法。

var wantTools = []string{
	"today_overview", "search_tasks", "get_task", "create_task", "update_task",
	"complete_task", "reopen_task", "batch_tasks", "habits_summary", "check_habit",
	"get_review", "save_review", "get_stats",
}

func newTestDeps(t *testing.T) *Deps {
	t.Helper()
	st, err := store.Open(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatalf("打开临时库失败: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })
	return &Deps{Store: st}
}

func connect(t *testing.T, d *Deps) *sdkmcp.ClientSession {
	t.Helper()
	ctx := context.Background()
	clientT, serverT := sdkmcp.NewInMemoryTransports()
	ss, err := New(d).Connect(ctx, serverT, nil)
	if err != nil {
		t.Fatalf("服务端连接失败: %v", err)
	}
	t.Cleanup(func() { _ = ss.Close() })
	c := sdkmcp.NewClient(&sdkmcp.Implementation{Name: "shenshi-test", Version: "0.0.1"}, nil)
	cs, err := c.Connect(ctx, clientT, nil)
	if err != nil {
		t.Fatalf("客户端连接失败: %v", err)
	}
	t.Cleanup(func() { _ = cs.Close() })
	return cs
}

func callTool(t *testing.T, cs *sdkmcp.ClientSession, name string, args map[string]any) (string, bool) {
	t.Helper()
	res, err := cs.CallTool(context.Background(), &sdkmcp.CallToolParams{Name: name, Arguments: args})
	if err != nil {
		t.Fatalf("调用 %s 失败: %v", name, err)
	}
	var text string
	if len(res.Content) > 0 {
		if tc, ok := res.Content[0].(*sdkmcp.TextContent); ok {
			text = tc.Text
		}
	}
	return text, res.IsError
}

func TestToolList(t *testing.T) {
	cs := connect(t, newTestDeps(t))
	res, err := cs.ListTools(context.Background(), nil)
	if err != nil {
		t.Fatalf("tools/list 失败: %v", err)
	}
	got := map[string]bool{}
	for _, tool := range res.Tools {
		got[tool.Name] = true
	}
	if len(got) != len(wantTools) {
		t.Errorf("工具数量 = %d，期望 %d", len(got), len(wantTools))
	}
	for _, name := range wantTools {
		if !got[name] {
			t.Errorf("缺少工具 %s", name)
		}
	}
}

func TestTodayOverviewAndSearch(t *testing.T) {
	cs := connect(t, newTestDeps(t))
	text, isErr := callTool(t, cs, "today_overview", nil)
	if isErr {
		t.Fatalf("today_overview 报错: %s", text)
	}
	var ov map[string]any
	if err := json.Unmarshal([]byte(text), &ov); err != nil {
		t.Fatalf("today_overview 输出不是合法 JSON: %v\n%s", err, text)
	}
	if ov["date"] == "" {
		t.Error("today_overview 应包含 date")
	}
	for _, key := range []string{"counts", "today", "overdue", "inbox", "habits"} {
		if _, ok := ov[key]; !ok {
			t.Errorf("today_overview 缺少字段 %s", key)
		}
	}

	text, isErr = callTool(t, cs, "search_tasks", map[string]any{"smart": "all", "limit": 10})
	if isErr {
		t.Fatalf("search_tasks 报错: %s", text)
	}
	var sr struct {
		Count int              `json:"count"`
		Total int              `json:"total"`
		Tasks []map[string]any `json:"tasks"`
	}
	if err := json.Unmarshal([]byte(text), &sr); err != nil {
		t.Fatalf("search_tasks 输出不是合法 JSON: %v", err)
	}
	if sr.Count != len(sr.Tasks) || sr.Count > 10 {
		t.Errorf("search_tasks 返回条数不一致或超限: count=%d len=%d", sr.Count, len(sr.Tasks))
	}
}

func TestTaskLifecycle(t *testing.T) {
	cs := connect(t, newTestDeps(t))

	text, isErr := callTool(t, cs, "create_task", map[string]any{
		"title":    "整理会议纪要",
		"due_date": "2026-12-31",
		"priority": 2,
		"tags":     []string{"工作", "会议"},
		"notes":    "补充行动项",
	})
	if isErr {
		t.Fatalf("create_task 报错: %s", text)
	}
	var created model.Task
	if err := json.Unmarshal([]byte(text), &created); err != nil {
		t.Fatalf("create_task 输出解析失败: %v", err)
	}
	if created.ID == 0 || created.Title != "整理会议纪要" {
		t.Fatalf("create_task 返回异常: %+v", created)
	}
	if created.DueDate == nil || *created.DueDate != "2026-12-31" {
		t.Errorf("到期日未落库: %+v", created.DueDate)
	}
	if len(created.Tags) != 2 {
		t.Errorf("标签应自动创建 2 个，得到 %d", len(created.Tags))
	}

	// get_task 返回完整详情。
	text, isErr = callTool(t, cs, "get_task", map[string]any{"id": created.ID})
	if isErr || !strings.Contains(text, "整理会议纪要") {
		t.Fatalf("get_task 异常: isErr=%v %s", isErr, text)
	}

	// update_task：改标题、清空到期日、置为重要。
	text, isErr = callTool(t, cs, "update_task", map[string]any{
		"id": created.ID, "title": "整理会议纪要（终稿）", "due_date": "null", "important": true,
	})
	if isErr {
		t.Fatalf("update_task 报错: %s", text)
	}
	var updated model.Task
	if err := json.Unmarshal([]byte(text), &updated); err != nil {
		t.Fatalf("update_task 输出解析失败: %v", err)
	}
	if updated.Title != "整理会议纪要（终稿）" || updated.DueDate != nil || !updated.Important {
		t.Errorf("update_task 结果不符: title=%q due=%v important=%v", updated.Title, updated.DueDate, updated.Important)
	}

	// complete 幂等：连续两次都保持 done。
	for i := 0; i < 2; i++ {
		text, isErr = callTool(t, cs, "complete_task", map[string]any{"id": created.ID})
		if isErr {
			t.Fatalf("complete_task 报错: %s", text)
		}
		var tr store.ToggleResult
		if err := json.Unmarshal([]byte(text), &tr); err != nil {
			t.Fatalf("complete_task 输出解析失败: %v", err)
		}
		if tr.Task == nil || tr.Task.Status != model.StatusDone {
			t.Errorf("第 %d 次完成后状态应为 done: %+v", i+1, tr.Task)
		}
	}
	text, _ = callTool(t, cs, "reopen_task", map[string]any{"id": created.ID})
	if !strings.Contains(text, `"status": "todo"`) {
		t.Errorf("reopen_task 后状态应为 todo: %s", text)
	}

	// 批量删除：不带 confirm 只预览，任务仍在。
	text, isErr = callTool(t, cs, "batch_tasks", map[string]any{
		"ids": []int64{created.ID}, "action": "delete",
	})
	if isErr {
		t.Fatalf("batch_tasks 预览报错: %s", text)
	}
	if !strings.Contains(text, `"dryRun": true`) {
		t.Errorf("未确认的删除应返回 dryRun 预览: %s", text)
	}
	if _, err := cs.CallTool(context.Background(), &sdkmcp.CallToolParams{
		Name: "get_task", Arguments: map[string]any{"id": created.ID},
	}); err != nil {
		t.Fatalf("预览阶段不应删除任务: %v", err)
	}

	// 带 confirm 才真正删除。
	text, isErr = callTool(t, cs, "batch_tasks", map[string]any{
		"ids": []int64{created.ID}, "action": "delete", "confirm": true,
	})
	if isErr {
		t.Fatalf("batch_tasks 删除报错: %s", text)
	}
	text, isErr = callTool(t, cs, "get_task", map[string]any{"id": created.ID})
	if !isErr {
		t.Errorf("删除后 get_task 应报错，实际: %s", text)
	}
}

func TestHabitsReviewsStats(t *testing.T) {
	d := newTestDeps(t)
	cs := connect(t, d)

	h, err := d.Store.CreateHabit(store.HabitInput{
		Name: ptr("喝水"), Cadence: ptr("daily"), Target: ptr(2),
	})
	if err != nil {
		t.Fatalf("创建测试习惯失败: %v", err)
	}

	// 打卡 +1，再 +1 达标，再置 0 撤销。
	text, isErr := callTool(t, cs, "check_habit", map[string]any{"habit_id": h.ID})
	if isErr || !strings.Contains(text, `"count": 1`) {
		t.Fatalf("check_habit 首次打卡异常: isErr=%v %s", isErr, text)
	}
	text, isErr = callTool(t, cs, "check_habit", map[string]any{"habit_id": h.ID})
	if isErr || !strings.Contains(text, `"count": 2`) {
		t.Fatalf("check_habit 二次打卡异常: isErr=%v %s", isErr, text)
	}
	text, isErr = callTool(t, cs, "habits_summary", nil)
	if isErr {
		t.Fatalf("habits_summary 报错: %s", text)
	}
	if !strings.Contains(text, "喝水") || !strings.Contains(text, `"today": true`) {
		t.Errorf("habits_summary 应显示打卡达标: %s", text)
	}
	text, isErr = callTool(t, cs, "check_habit", map[string]any{"habit_id": h.ID, "count": 0})
	if isErr || !strings.Contains(text, "已撤销") {
		t.Fatalf("check_habit 撤销异常: isErr=%v %s", isErr, text)
	}

	// 复盘：只更新传入字段，其余保留。
	_, isErr = callTool(t, cs, "save_review", map[string]any{
		"date": "2026-12-29", "mood": "平稳", "wins": "完成 MCP 落地",
	})
	if isErr {
		t.Fatalf("save_review 首次写入失败")
	}
	text, isErr = callTool(t, cs, "save_review", map[string]any{
		"date": "2026-12-29", "blockers": "时间紧",
	})
	if isErr {
		t.Fatalf("save_review 局部更新失败: %s", text)
	}
	if !strings.Contains(text, "完成 MCP 落地") || !strings.Contains(text, "时间紧") {
		t.Errorf("局部更新不应覆盖既有字段: %s", text)
	}
	text, isErr = callTool(t, cs, "get_review", map[string]any{"date": "2026-12-29"})
	if isErr || !strings.Contains(text, "平稳") {
		t.Errorf("get_review 结果不符: isErr=%v %s", isErr, text)
	}

	text, isErr = callTool(t, cs, "get_stats", map[string]any{"days": 7})
	if isErr {
		t.Fatalf("get_stats 报错: %s", text)
	}
	var st model.Stats
	if err := json.Unmarshal([]byte(text), &st); err != nil {
		t.Fatalf("get_stats 输出解析失败: %v", err)
	}
	if len(st.Trend) != 7 {
		t.Errorf("趋势长度应为 7，得到 %d", len(st.Trend))
	}
}

func TestResourcesAndPrompts(t *testing.T) {
	d := newTestDeps(t)
	cs := connect(t, d)
	ctx := context.Background()

	rr, err := cs.ListResources(ctx, nil)
	if err != nil {
		t.Fatalf("resources/list 失败: %v", err)
	}
	uris := map[string]bool{}
	for _, r := range rr.Resources {
		uris[r.URI] = true
	}
	for _, want := range []string{"shenshi://today", "shenshi://week/summary"} {
		if !uris[want] {
			t.Errorf("缺少资源 %s", want)
		}
	}

	rt, err := cs.ListResourceTemplates(ctx, nil)
	if err != nil {
		t.Fatalf("resources/templates/list 失败: %v", err)
	}
	if len(rt.ResourceTemplates) != 1 || rt.ResourceTemplates[0].URITemplate != "shenshi://review/{date}" {
		t.Errorf("资源模板不符: %+v", rt.ResourceTemplates)
	}

	for _, uri := range []string{"shenshi://today", "shenshi://week/summary", "shenshi://review/2026-12-29"} {
		res, err := cs.ReadResource(ctx, &sdkmcp.ReadResourceParams{URI: uri})
		if err != nil {
			t.Errorf("读取资源 %s 失败: %v", uri, err)
			continue
		}
		if len(res.Contents) != 1 || res.Contents[0].Text == "" {
			t.Errorf("资源 %s 内容为空", uri)
		}
	}

	pr, err := cs.ListPrompts(ctx, nil)
	if err != nil {
		t.Fatalf("prompts/list 失败: %v", err)
	}
	names := map[string]bool{}
	for _, p := range pr.Prompts {
		names[p.Name] = true
	}
	for _, want := range []string{"daily_plan", "daily_review", "overdue_triage"} {
		if !names[want] {
			t.Errorf("缺少提示词 %s", want)
		}
	}
	for _, name := range []string{"daily_plan", "daily_review", "overdue_triage"} {
		res, err := cs.GetPrompt(ctx, &sdkmcp.GetPromptParams{Name: name})
		if err != nil {
			t.Errorf("获取提示词 %s 失败: %v", name, err)
			continue
		}
		if len(res.Messages) == 0 {
			t.Errorf("提示词 %s 无消息", name)
		}
	}
}

func ptr[T any](v T) *T { return &v }
