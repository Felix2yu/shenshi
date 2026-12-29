package mcp

import (
	"context"

	sdkmcp "github.com/modelcontextprotocol/go-sdk/mcp"
)

// registerPrompts 提供三个工作流提示词：晨间规划、晚间复盘、逾期清理。
func (d *Deps) registerPrompts(s *sdkmcp.Server) {
	s.AddPrompt(&sdkmcp.Prompt{
		Name:        "daily_plan",
		Title:       "晨间规划",
		Description: "从逾期、今日与收集箱中挑出今天最要紧的三件事，并给出排程建议（只读，不擅自改动任务）",
	}, func(_ context.Context, _ *sdkmcp.GetPromptRequest) (*sdkmcp.GetPromptResult, error) {
		return promptResult("安排今天的三件要事", `请先调用 today_overview 读取今日任务、逾期任务、收集箱与习惯状态。
然后：
1. 从逾期与今日任务中按「四象限 + 到期日 + 优先级」挑出今天最要紧的三件事，并说明挑选理由；
2. 指出可以推迟或删除的低价值事项；
3. 给出一份建议时间块安排（考虑预计时长与习惯打卡）。
本步骤只读，不要直接修改任务；若用户确认需要调整，再用 update_task / batch_tasks 等工具执行。`)
	})

	s.AddPrompt(&sdkmcp.Prompt{
		Name:        "daily_review",
		Title:       "晚间复盘",
		Description: "围绕「做成什么 / 卡在哪 / 明天先做什么」整理当日复盘并写入记录",
	}, func(_ context.Context, _ *sdkmcp.GetPromptRequest) (*sdkmcp.GetPromptResult, error) {
		return promptResult("完成今日复盘", `请先调用 today_overview 与 get_stats 了解今日完成情况，再调用 get_review 查看今天是否已有复盘草稿。
然后用三个问题引导用户口述：今天做成了什么、卡在哪里、明天先做什么，并整理成简洁条目。
用户确认后调用 save_review 写入当天复盘（date 取今天）；不要编造用户没说过的事实。`)
	})

	s.AddPrompt(&sdkmcp.Prompt{
		Name:        "overdue_triage",
		Title:       "逾期任务清理",
		Description: "逐条审视逾期任务，给出顺延、改期或删除的建议，确认后批量执行",
	}, func(_ context.Context, _ *sdkmcp.GetPromptRequest) (*sdkmcp.GetPromptResult, error) {
		return promptResult("清理逾期任务", `请先调用 search_tasks（smart=overdue, limit=100）列出全部逾期任务。
逐条给出处置建议：顺延到明天、改到具体日期、拆分/降级、或删除，并说明理由。
在用户确认前不要执行任何写入；确认后使用 batch_tasks（action=move 并传 due_date 或 list_id）或 update_task 执行，
其中删除必须翻成 batch_tasks 的 confirm=true 且仅针对用户明确点名的任务。`)
	})
}

func promptResult(desc, text string) (*sdkmcp.GetPromptResult, error) {
	return &sdkmcp.GetPromptResult{
		Description: desc,
		Messages: []*sdkmcp.PromptMessage{{
			Role:    "user",
			Content: &sdkmcp.TextContent{Text: text},
		}},
	}, nil
}
