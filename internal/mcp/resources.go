package mcp

import (
	"context"
	"encoding/json"
	"strings"
	"time"

	sdkmcp "github.com/modelcontextprotocol/go-sdk/mcp"
)

// registerResources 暴露三个只读资源：今日概览、近 7 天汇总、按日期的复盘记录。
func (d *Deps) registerResources(s *sdkmcp.Server) {
	s.AddResource(&sdkmcp.Resource{
		URI:         "shenshi://today",
		Name:        "today",
		Title:       "今日概览",
		Description: "今日任务、逾期任务、收集箱、智能清单计数与习惯今日状态",
		MIMEType:    "application/json",
	}, func(_ context.Context, req *sdkmcp.ReadResourceRequest) (*sdkmcp.ReadResourceResult, error) {
		ov, err := d.todayOverview(context.Background())
		if err != nil {
			return nil, err
		}
		return jsonResource(req.Params.URI, ov)
	})

	s.AddResource(&sdkmcp.Resource{
		URI:         "shenshi://week/summary",
		Name:        "week_summary",
		Title:       "近 7 天汇总",
		Description: "近 7 天完成率、趋势与习惯达标情况",
		MIMEType:    "application/json",
	}, func(_ context.Context, req *sdkmcp.ReadResourceRequest) (*sdkmcp.ReadResourceResult, error) {
		ws, err := d.weekSummary(context.Background())
		if err != nil {
			return nil, err
		}
		return jsonResource(req.Params.URI, ws)
	})

	s.AddResourceTemplate(&sdkmcp.ResourceTemplate{
		URITemplate: "shenshi://review/{date}",
		Name:        "review",
		Title:       "日复盘",
		Description: "指定日期（YYYY-MM-DD）的日复盘记录",
		MIMEType:    "application/json",
	}, func(_ context.Context, req *sdkmcp.ReadResourceRequest) (*sdkmcp.ReadResourceResult, error) {
		date := strings.TrimPrefix(req.Params.URI, "shenshi://review/")
		if _, err := time.Parse("2006-01-02", date); err != nil {
			return nil, sdkmcp.ResourceNotFoundError(req.Params.URI)
		}
		rev, err := d.Store.GetReview(date)
		if err != nil {
			return nil, err
		}
		return jsonResource(req.Params.URI, rev)
	})
}

func jsonResource(uri string, v any) (*sdkmcp.ReadResourceResult, error) {
	b, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return nil, err
	}
	return &sdkmcp.ReadResourceResult{
		Contents: []*sdkmcp.ResourceContents{{
			URI: uri, MIMEType: "application/json", Text: string(b),
		}},
	}, nil
}
