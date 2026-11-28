# codex-cua-jev

这个项目把 OpenAI Codex 的 macOS 桌面运行时应答成标准 MCP 服务。它用 TypeSafe Jev 模型读取辅助功能控件树，并选择下一步动作。

[English README](README.md) | [全智能体接入指南](docs/universal-agent-guide_zh.md)

## 功能

- 启动本机 Codex Computer Use 运行时。
- 处理运行时的 `elicitation/create` 权限请求。
- 退出时清理屏幕上的悬浮光标。
- 提供带安全门槛的 Jev 自动循环。
- 安装多个 Agent 的 MCP 设置和 Skill。

Codex 运行时在本地运行。Jev 决策循环不是离线功能。它会把目标、控件树文本、候选控件、约束和最近动作发送到 `https://api.typesafe.ai/v1/systemone`。它不会发送屏幕截图。

## 权限请求的默认行为

桥接程序默认使用 `CODEX_CUA_ELICITATION_MODE=auto-accept`。这个模式会自动接受所有运行时权限请求。这样可以让功能开箱即用。

你可以改成另外两种模式：

```bash
export CODEX_CUA_ELICITATION_MODE=forward   # 转发给 MCP 客户端
export CODEX_CUA_ELICITATION_MODE=deny      # 全部拒绝
export CODEX_CUA_ELICITATION_MODE=auto-accept
```

如果客户端没有声明 elicitation 能力，`forward` 模式会拒绝请求。修改设置后，重启 Agent 或 MCP 服务。

桥接程序不会把父进程的所有设置项传给上游运行时。它使用白名单。要额外传入某个设置项，必须明确写出名字：

```bash
export CODEX_CUA_ENV_ALLOWLIST="EXTRA_NAME,ANOTHER_NAME"
```

## 前置要求

- macOS 14 Sonoma 或更新版本。
- 桌面版 ChatGPT.app 和 Codex Computer Use.app。
- Node.js 20 或更高版本。
- 终端或 Agent 需要辅助功能权限。
- 需要 TypeSafe 密钥。

推荐把密钥写入用户密钥文件：

```bash
mkdir -p "$HOME/Library/Application Support/codex-cua-jev"
printf 'TYPESAFE_API_KEY=%s\n' 'your_key' > "$HOME/Library/Application Support/codex-cua-jev/.env"
chmod 600 "$HOME/Library/Application Support/codex-cua-jev/.env"
```

也可以设置 `TYPESAFE_API_KEY` 设置项。开发时仍可使用仓库里的 `.env.local`。不要把它复制到插件目录。

## 从发布标签安装

安装脚本默认安装 `v1.1.0`。它不会安装漂浮的 `main` 分支。

```bash
curl -fsSL https://raw.githubusercontent.com/wangdada8208/codex-cua-jev/v1.1.0/scripts/install.sh | bash
```

如果目标目录已经存在且不是空目录，脚本会停止。它不会删除这个目录。如果更新失败，脚本也会停止。

可以用下面的设置项改变安装位置和版本：

```bash
export CODEX_CUA_JEV_DIR="$HOME/.codex-cua-jev"
export CODEX_CUA_JEV_REF="v1.1.0"
export CODEX_CUA_JEV_REPO="https://github.com/wangdada8208/codex-cua-jev.git"
```

安装后运行检查：

```bash
node "$HOME/.codex-cua-jev/scripts/doctor.mjs"
node "$HOME/.codex-cua-jev/scripts/doctor.mjs" --json --no-probe
```

## Agent 支持矩阵

安装脚本会使用当前 Node 的绝对路径。自动配置表示仓库实现了写入逻辑，并有离线文件格式检查。它不代表已经在真实 macOS 图形界面中验证过该 Agent。

| Agent | 目标名 | 自动配置 |
|---|---|---|
| Claude Code | `claude` | 支持，使用 `claude mcp add -s user` |
| Cursor | `cursor` | 支持 |
| MiniMax Code / Mavis | `minimax` 或 `mavis` | 支持，本地插件 |
| Codex CLI | `codex` | 支持 |
| Windsurf | `windsurf` | 支持 |
| Roo Code / Cline | `roo` 或 `cline` | 支持 |
| Zed | `zed` | 支持 |
| ZCode | `zcode` | 支持 |
| PiCode | `pi` 或 `picode` | 支持 |
| OpenCode | `opencode` | 支持 |
| Devin | `devin` | 支持 |
| Antigravity | `antigravity` | 支持，写入 `~/.gemini/config/mcp_config.json` |

只配置一个 Agent：

```bash
curl -fsSL https://raw.githubusercontent.com/wangdada8208/codex-cua-jev/v1.1.0/scripts/install.sh | bash -s -- cursor
```

设置文件路径和手工示例见 [skill/references/agents-setup.md](skill/references/agents-setup.md)。

## 使用自动循环

在 Codex CUA 的 JavaScript 运行环境中执行：

```javascript
const { pathToFileURL } = await import("node:url");

const repoDir = "/path/to/codex-cua-jev";
const jevLoop = await import(pathToFileURL(`${repoDir}/jev/loop.mjs`).href);

const preview = await jevLoop.runTask({
  driver: jevLoop.createCuaDriver(cua),
  appName: "Calculator",
  goal: "calculate 125 * 8",
  dryRun: true,
  maxSteps: 5,
});
nodeRepl.write(preview);
```

用户确认预览后，再把 `dryRun` 改为 `false`。如果任务有可见的结束状态，就传入 `verify`。如果没有 `verify`，模型报告的完成会返回为 `done_unverified`。

## 安全边界

Workflow A 是自动 Jev 循环。它会经过 `jev/policy.mjs` 安全门槛。

Workflow B 是直接控制。它默认可用。它不会自动经过安全门槛。Skill 文档说明了如何手动调用 `evaluatePolicy()`。

安全门槛会处理删除、发送、支付、授权、分享、安装、系统设置、缺少动作参数、重复无效动作、低置信度、非白名单应用和预算耗尽。

## 运行时兼容性

桥接程序依赖 ChatGPT.app 和 Codex Computer Use.app 的内部文件布局。上游更新可能改变这些布局。仓库还没有真实设备兼容性矩阵。在 macOS 上运行 `npm run doctor`，可以查看版本指纹并做启动检查。

## 开源协议

MIT License。详见 [LICENSE](LICENSE)。
