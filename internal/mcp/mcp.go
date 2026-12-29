// Package mcp 把「慎始」的任务、习惯与复盘能力暴露为 MCP 服务，
// 供 AI 客户端以自然语言完成「规划 → 执行 → 复盘」闭环。
//
// 所有工具直接复用 store 领域层，不在 MCP 层写 SQL；鉴权复用主服务的
// SHENSHI_TOKEN（gate 包在 /mcp 外层，支持 Bearer / Cookie / query）。
package mcp

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/Felix2yu/shenshi/internal/model"
	"github.com/Felix2yu/shenshi/internal/store"
	sdkmcp "github.com/modelcontextprotocol/go-sdk/mcp"
)

// Deps 是 MCP 工具所需的依赖。
type Deps struct {
	Store *store.Store
}

// Result 是工具的文本输出。
type Result struct {
	Text string `json:"text"`
}

// New 构造 MCP 服务器并注册全部工具、资源与提示词。
func New(deps *Deps) *sdkmcp.Server {
	s := sdkmcp.NewServer(&sdkmcp.Implementation{Name: "shenshi", Version: "1.0.0"}, nil)
	deps.registerTools(s)
	deps.registerResources(s)
	deps.registerPrompts(s)
	return s
}

// HTTPHandler 返回以 Streamable HTTP 暴露的处理器，随主服务挂在 /mcp。
// 无状态 + JSON 响应：不保存会话，重启不掉线；纯 application/json 避免
// 反向代理对 SSE 的缓冲问题。鉴权由外层的 gate 统一承担。
func HTTPHandler(deps *Deps) http.Handler {
	srv := New(deps)
	return sdkmcp.NewStreamableHTTPHandler(
		func(*http.Request) *sdkmcp.Server { return srv },
		&sdkmcp.StreamableHTTPOptions{
			Stateless:                  true,
			JSONResponse:               true,
			DisableLocalhostProtection: true,
		},
	)
}

func (d *Deps) now() time.Time { return time.Now() }

func (d *Deps) today() string { return time.Now().Format("2006-01-02") }

// result 把领域层返回值编码为 JSON 文本；错误折叠为 IsError 结果，
// 让模型能读到失败原因并自我纠正，而不是只拿到协议层报错。
func (d *Deps) result(v any, err error) (*sdkmcp.CallToolResult, Result, error) {
	if err != nil {
		msg := err.Error()
		return &sdkmcp.CallToolResult{
			Content: []sdkmcp.Content{&sdkmcp.TextContent{Text: "操作失败: " + msg}},
			IsError: true,
		}, Result{Text: msg}, nil
	}
	b, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		msg := "序列化结果失败: " + err.Error()
		return &sdkmcp.CallToolResult{
			Content: []sdkmcp.Content{&sdkmcp.TextContent{Text: msg}},
			IsError: true,
		}, Result{Text: msg}, nil
	}
	text := string(b)
	return &sdkmcp.CallToolResult{
		Content: []sdkmcp.Content{&sdkmcp.TextContent{Text: text}},
	}, Result{Text: text}, nil
}

// taskBrief 是列表场景下的任务摘要，避免把子任务、附件、链接整棵子树塞给模型。
type taskBrief struct {
	ID          int64    `json:"id"`
	Title       string   `json:"title"`
	Status      string   `json:"status"`
	Priority    int      `json:"priority"`
	DueDate     *string  `json:"dueDate,omitempty"`
	DueTime     *string  `json:"dueTime,omitempty"`
	ListID      int64    `json:"listId"`
	ListName    string   `json:"listName,omitempty"`
	Tags        []string `json:"tags,omitempty"`
	Important   bool     `json:"important,omitempty"`
	Urgent      bool     `json:"urgent,omitempty"`
	Starred     bool     `json:"starred,omitempty"`
	Pinned      bool     `json:"pinned,omitempty"`
	CompletedAt *string  `json:"completedAt,omitempty"`
}

func brief(t model.Task) taskBrief {
	out := taskBrief{
		ID: t.ID, Title: t.Title, Status: t.Status, Priority: t.Priority,
		DueDate: t.DueDate, DueTime: t.DueTime, ListID: t.ListID, ListName: t.ListName,
		Important: t.Important, Urgent: t.Urgent, Starred: t.Starred, Pinned: t.Pinned,
		CompletedAt: t.CompletedAt,
	}
	for _, tag := range t.Tags {
		out.Tags = append(out.Tags, tag.Name)
	}
	return out
}

func briefs(tasks []model.Task) []taskBrief {
	out := make([]taskBrief, 0, len(tasks))
	for _, t := range tasks {
		out = append(out, brief(t))
	}
	return out
}

// clearable 把可清空字符串字段转为三态：传空串 / "null" / "-" 表示显式置空。
func clearable(p *string) (model.Opt[*string], bool) {
	if p == nil {
		return model.Opt[*string]{}, false
	}
	v := strings.TrimSpace(*p)
	if v == "" || strings.EqualFold(v, "null") || v == "-" {
		return model.Opt[*string]{Set: true}, true
	}
	return model.Opt[*string]{Set: true, Value: &v}, true
}

// todayOverview 汇总今日任务、逾期、收集箱与习惯状态，供工具与资源共用。
func (d *Deps) todayOverview(ctx context.Context) (map[string]any, error) {
	today := d.today()
	smart := func(name string, limit int) ([]model.Task, error) {
		return d.Store.ListTasks(store.TaskFilter{Smart: name, Limit: limit})
	}
	todayTasks, err := smart(model.SmartToday, 0)
	if err != nil {
		return nil, err
	}
	overdue, err := smart(model.SmartOverdue, 0)
	if err != nil {
		return nil, err
	}
	inbox, err := smart(model.SmartInbox, 50)
	if err != nil {
		return nil, err
	}
	counts := map[string]int{}
	for _, name := range []string{
		model.SmartInbox, model.SmartToday, model.SmartOverdue, model.SmartWeek,
		model.SmartHigh, model.SmartDone,
	} {
		n, err := d.Store.CountTasks(store.TaskFilter{Smart: name})
		if err != nil {
			return nil, err
		}
		counts[name] = n
	}
	habits, err := d.habitBriefs(today, today, false)
	if err != nil {
		return nil, err
	}
	return map[string]any{
		"date":    today,
		"counts":  counts,
		"today":   briefs(todayTasks),
		"overdue": briefs(overdue),
		"inbox":   briefs(inbox),
		"habits":  habits,
	}, nil
}

type habitBrief struct {
	ID         int64   `json:"id"`
	Name       string  `json:"name"`
	Cadence    string  `json:"cadence"`
	Target     int     `json:"target"`
	Today      bool    `json:"today"`
	TodayCount int     `json:"todayCount"`
	Streak     int     `json:"streak"`
	Done       int     `json:"done"`
	Due        int     `json:"due"`
	Rate       float64 `json:"rate"`
}

func (d *Deps) habitBriefs(from, to string, includeArchived bool) ([]habitBrief, error) {
	board, err := d.Store.HabitBoard(from, to, includeArchived)
	if err != nil {
		return nil, err
	}
	names := map[int64]model.Habit{}
	for _, h := range board.Habits {
		names[h.ID] = h
	}
	out := make([]habitBrief, 0, len(board.Habits))
	for _, h := range board.Habits {
		st := model.HabitStat{HabitID: h.ID}
		for _, s := range board.Stats {
			if s.HabitID == h.ID {
				st = s
				break
			}
		}
		out = append(out, habitBrief{
			ID: h.ID, Name: h.Name, Cadence: h.Cadence, Target: h.Target,
			Today: st.Today, TodayCount: st.TodayAt, Streak: st.Streak,
			Done: st.Done, Due: st.Due, Rate: st.Rate,
		})
	}
	return out, nil
}

// weekSummary 汇总近 7 天完成情况与习惯达标，供资源与提示词使用。
func (d *Deps) weekSummary(ctx context.Context) (map[string]any, error) {
	stats, err := d.Store.Stats(7)
	if err != nil {
		return nil, err
	}
	from := d.now().AddDate(0, 0, -6).Format("2006-01-02")
	habits, err := d.habitBriefs(from, d.today(), false)
	if err != nil {
		return nil, err
	}
	return map[string]any{
		"from":   from,
		"to":     d.today(),
		"stats":  stats,
		"habits": habits,
	}, nil
}
