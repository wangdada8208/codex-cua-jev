# 全智能体接入指南

在 macOS 终端运行发布标签安装命令：

```bash
curl -fsSL https://raw.githubusercontent.com/wangdada8208/codex-cua-jev/v1.1.0/scripts/install.sh | bash
```

默认安装只配置核心桌面控制。它不需要 TypeSafe Jev，也不需要 TypeSafe 密钥。

只配置一个 Agent 时，运行：

```bash
curl -fsSL https://raw.githubusercontent.com/wangdada8208/codex-cua-jev/v1.1.0/scripts/install.sh | bash -s -- cursor
```

把 `cursor` 换成下面的目标名：

```text
claude, cursor, minimax, mavis, codex, windsurf, roo, cline,
zed, zcode, pi, picode, opencode, devin, antigravity
```

安装脚本默认使用固定的 `v1.1.0` 版本。它不会删除非空目录。只有当你明确需要其他版本时，才设置 `CODEX_CUA_JEV_REF`。只有使用受控镜像或本地测试仓库时，才设置 `CODEX_CUA_JEV_REPO`。

安装后运行检查：

```bash
node "$HOME/.codex-cua-jev/scripts/doctor.mjs"
```

默认模式下，检查工具会把 Jev 显示为未启用的可选模块。这个结果不会影响核心检查。

## 可选的 Jev

TypeSafe Jev 是自动多步桌面流程的决策服务。需要自动选择动作、动作安全门槛或结构化完成判断时，可以加入 Jev。

为一个 Agent 启用 Jev：

```bash
node "$HOME/.codex-cua-jev/scripts/setup-agents.mjs" TARGET --with-jev
```

然后配置 `TYPESAFE_API_KEY` 密钥。关闭 Jev 并恢复默认文件：

```bash
node "$HOME/.codex-cua-jev/scripts/setup-agents.mjs" TARGET --without-jev
```

也可以给 `scripts/install.sh` 加上 `--with-jev` 或 `--without-jev`。

## 可复制的 Agent 提示词

可以把下面内容发给支持目标的 Agent：

```text
请用发布标签安装 codex-cua-jev：
curl -fsSL https://raw.githubusercontent.com/wangdada8208/codex-cua-jev/v1.1.0/scripts/install.sh | bash -s -- TARGET
把 TARGET 换成当前 Agent 的目标名。然后运行 doctor 检查。不要修改我的真实用户目录，除非我明确同意。不要启用可选的 Jev 模块，除非我明确要求。
```

手工配置文件路径见 [../skill/references/agents-setup.md](../skill/references/agents-setup.md)。

## 权限请求模式

桥接程序默认自动接受运行时权限请求。如果你要更严格的控制，在 Agent 启动 MCP 服务前设置：

```bash
export CODEX_CUA_ELICITATION_MODE=forward
```

可用值是 `auto-accept`、`forward` 和 `deny`。上游子进程使用环境白名单。额外设置项必须写进 `CODEX_CUA_ENV_ALLOWLIST`。
