# 慎始（shenshi）项目指令

前端位于 `web/`：Svelte 5（SvelteKit 3 + adapter-static，纯 SPA）+ Vite 8 + Tailwind CSS v4，Go 后端通过 `go:embed` 将前端产物打进单文件二进制。

## 包管理器（强制）

本项目前端统一使用 **pnpm 11.22.0**，不使用 npm / yarn：

- `web/package.json` 已声明 `"packageManager": "pnpm@11.22.0"`，锁文件为 `web/pnpm-lock.yaml`
- 安装依赖：`pnpm install`
- 添加 / 移除依赖：`pnpm add <pkg>` / `pnpm remove <pkg>`
- 运行脚本：`pnpm run <script>`
- **禁止使用 `npm install` / `npm ci` / `npm run` / `npx` 安装依赖或运行脚本**——锁文件是 pnpm 格式，
  npm 会生成 `package-lock.json` 并破坏 pnpm 的依赖树结构，还会让 CI 与本地构建结果不一致。

## 开发命令（均在 `web/` 下执行）

| 命令 | 说明 |
|------|------|
| `pnpm dev` | 启动 Vite 开发服务器 |
| `pnpm build` | 构建前端产物 |
| `pnpm preview` | 预览构建产物 |
| `pnpm typecheck` | Svelte 类型检查（`svelte-kit sync` + `svelte-check`，阈值 error） |
| `pnpm lint` | 格式与 lint（`prettier --check` + `eslint`） |

## 后端开发（仓库根）

- 构建：`go build -o bin/shenshi ./cmd/shenshi`
- 测试：`go test ./...`
