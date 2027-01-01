import { writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';

// 开发模式下把 /api 代理到 Go 服务（默认 :8787），
// 生产构建产物由 Go 进程直接托管，无需额外 Web 服务器。
// 可用 SHENSHI_API 覆盖后端地址：SHENSHI_API=http://127.0.0.1:9000 pnpm run dev
const env =
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};

/**
 * 收集构建产物（hashed JS/CSS/字体等），写成 SW 可预缓存的 URL 列表。
 * SvelteKit 的产物布局是 `_app/immutable/`（entry / nodes / chunks / assets），
 * 全部都在这一个前缀下，整棵扫掉即等价于原 Vite 的 dist/assets 扫描。
 * 目录不存在时返回空数组（例如只做类型检查或测试构建）。
 */
function collectBuildAssets(outDir: string): string[] {
  const immutableDir = resolve(outDir, '_app', 'immutable');
  if (!existsSync(immutableDir)) return [];
  const base = immutableDir.split('\\').join('/');
  const entries = readdirSync(immutableDir, { recursive: true, withFileTypes: true });
  return entries
    .filter((e) => e.isFile())
    .map((e) => {
      const dir = String(e.parentPath).split('\\').join('/');
      const rel = dir.startsWith(base) ? dir.slice(base.length) : '';
      return `/_app/immutable${rel}/${e.name}`;
    });
}

/**
 * 把构建号打进 sw.js。
 *
 * 为什么必须这样：sw.js 放在 static/ 下，SvelteKit 原样复制，不做任何内容替换。
 * 而缓存名要靠这个构建号区分版本 —— 换了构建号才会建新缓存，
 * 新 SW 的 activate 阶段把旧缓存整批删掉，前端更新才不会残留旧资源。
 *
 * 落盘时机必须在 SvelteKit adapter 写完 dist 之后 —— SvelteKit 3 的产物编排走
 * Vite 的 buildApp 钩子（adapter 以 order:'post' 收尾），本插件同样挂
 * buildApp + order:'post'：同序按插件注册顺序执行，sveltekit() 排在前面，
 * 因此这里必然在 adapt（rm dist → 写 index.html/_app/static）之后运行。
 * 早于它执行只会看到空目录而静默跳过（closeBundle/writeBundle 就是这样失效的）。
 */
function swBuildStamp(outDir: string): Plugin {
  return {
    name: 'shenshi-sw-build-stamp',
    apply: 'build',
    buildApp: {
      order: 'post',
      async handler() {
        const swPath = resolve(outDir, 'sw.js');
        if (!existsSync(swPath)) return;
        // 用时间戳而非内容哈希：同一天内连续发两次构建也要被认成新版本。
        const stamp = Date.now().toString(36);
        const assetsJson = JSON.stringify(collectBuildAssets(outDir));
        let sw = readFileSync(swPath, 'utf8').replace('__SHENSHI_BUILD__', stamp);
        sw = sw.replace(/\/\*__SHENSHI_ASSETS__\*\/ \[\]/, () => assetsJson);
        writeFileSync(swPath, sw, 'utf8');
      }
    }
  };
}

export default defineConfig({
  plugins: [
    // SvelteKit 3 起配置统一切入 sveltekit() 插件（svelte.config.js 已移除）
    sveltekit({
      preprocess: vitePreprocess(),
      compilerOptions: {
        // 全局强制 Svelte 5 runes 模式，锁定迁移成果，防止误写遗留语法而不报错
        runes: true
      },
      // 纯 SPA：构建为静态产物，由 Go 单二进制 go:embed 到 internal/web/dist 后同源托管。
      // dist 是本仓 embed.go（//go:embed all:dist）的契约目录名，不要改。
      adapter: adapter({
        pages: 'dist',
        assets: 'dist',
        fallback: 'index.html',
        precompress: false,
        strict: false
      })
    }),
    tailwindcss(),
    swBuildStamp('dist')
  ],
  server: {
    port: 5173,
    strictPort: false,
    proxy: {
      '/api': {
        target: env.SHENSHI_API || 'http://127.0.0.1:8787',
        changeOrigin: true
      }
    }
  },
  build: {
    sourcemap: false,
    chunkSizeWarningLimit: 1500
  }
});
