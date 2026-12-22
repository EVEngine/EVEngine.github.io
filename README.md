# EVEngine.github.io

EVEngine 组织的项目宣传主页，托管于 GitHub Pages：
<https://evengine.github.io/>

内容：

- 项目介绍与跨平台矩阵
- 自动读取 GitHub Latest Release 的版本号、各平台 SDK 下载链接与校验和；API
  不可用时回退到当前正式版（下载解压即用，无需编译引擎）
- AI 一键接入：`skills/evengine/SKILL.md`（Agent Skills 开放标准，Codex / Cursor /
  Claude Code 通用）+ 通过 AI 工具 MCP 配置接入的 `eve mcp`
  （MCP 服务，本身不含大模型，由工具链拉起，无需单独运行）
- 开发博客（<https://evengine.github.io/Blog/>）：开发日志与技术笔记
- 在线文档与源码仓库入口

同步修改 `index.html` 和 `en/index.html` 后推送到 `main` 即可自动发布。

首页运行时读取 `https://api.github.com/repos/EVEngine/EVEngine/releases/latest`，按
`eve-sdk-<platform>-<tag>.zip` 精确匹配九个构建目标的 Release asset。发布新正式版后
无需再修改首页；draft、prerelease、缺失附件或 API 请求失败时不会写入半套链接，
页面会保留 HTML 中的当前正式版作为静态回退。

## 给 AI 用户安装 skill

`skills/evengine/SKILL.md` 是标准的 Agent Skills 格式（frontmatter 只有
`name` + `description`），三种工具通用，安装就是把目录放到对应位置：

| 工具 | 用户级（所有项目） | 项目级（随仓库共享） |
| ---- | ------------------ | -------------------- |
| Codex | `~/.agents/skills/evengine/` | `<repo>/.agents/skills/evengine/` |
| Cursor | `~/.cursor/skills/evengine/` | `<repo>/.cursor/skills/evengine/` |
| Claude Code | `~/.claude/skills/evengine/` | `<repo>/.claude/skills/evengine/` |

一行安装（示例：Codex 用户级）：

```bash
mkdir -p ~/.agents/skills/evengine && \
curl -fsSL https://raw.githubusercontent.com/EVEngine/EVEngine.github.io/main/skills/evengine/SKILL.md \
  -o ~/.agents/skills/evengine/SKILL.md
```

MCP 接入见主页 AI 区：Codex 用 `codex mcp add evengine -- eve mcp --root <game>`，
Cursor 写 `.cursor/mcp.json`，Claude 用 `claude mcp add evengine -- eve mcp --root <game>`。

## Online Playground

用 `python3 -m http.server 8020` 启动静态站点，访问 http://localhost:8020/playground/ 。
线上需要 HTTPS、WebGPU 和 Service Worker。GitHub Pages 无法配置响应头，
因此 isolation.js 只为 playground 下的页面和 Worker 补充 COOP/COEP，支持多线程 WASM。

运行时固定为 [v0.7.2](https://github.com/EVEngine/EVEngine/releases/tag/v0.7.2)，
独立于首页动态下载链接。默认场景加载 core 和 dispatch 两个 gzip 包（合计 4.39 MiB）。
首次编辑、切换示例或调用扩展功能时，独立 Worker 会在后台加载 extra（12.66 MiB）。恢复已保存的脚本时直接
加载 core 和 extra。文件名含内容摘要，浏览器支持 Cache Storage 时缓存压缩包。
加载后通过 DecompressionStream 和 WebAssembly.compileStreaming 解压编译。
这组数据不含 HTML、JS 和示例资源。完整运行仍需要 WebGPU SDK 的内存。

### 如何生成分块

使用 Linux、Python 3、Binaryen version_134.a 的 wasm-split。核对 Release 的
SHA256SUMS，解压 WebGPU SDK，在站点根目录执行：

```sh
bash scripts/playground/build.sh /path/to/eve-sdk/webgpu/bin
```

- `start.profile.gz` 是 v0.7.2 的启动记录，只能配合相同 WASM。升级时用
  `wasm-split --instrument --all-features --disable-compact-imports --disable-custom-descriptors --in-secondary-memory --import-namespace=env --secondary-memory-name=profileMemory`
  生成采样构建。主线程和所有 pthread 共用一个 1 页的 shared WebAssembly.Memory
  作为 env.profileMemory。启动默认场景，操作画布、调整窗口并暂停/继续，
  用导出的 __write_profile 保存记录，重新核对构建脚本的 SHA256 与 Worker 初始化位置。
- `dispatch.py` 为扩展模块的函数表生成同签名转发函数。阻塞在原生等待中的
  pthread 无需等 JS 消息循环，第一次调用时就能从共享字节安装整个扩展。
  主线程在执行用户脚本前安装扩展。遇到未采样的启动路径时，可用
  `/playground/eve.html?full` 在已注册 Service Worker 的浏览器中直接加载完整功能。
- eve.html 基于引擎 platform/webgpu/shell.html，升级时保留预览编辑、ensureAPI 和启动逻辑，
  同步许可与素材署名。发布时同时更新 parts.js、所有对应 .bin 和 eve.js。
