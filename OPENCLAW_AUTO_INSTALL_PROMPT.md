# Claw Guard 自动安装提示模板

本文档给最终用户使用。  
用户把本文件链接发给 Openclaw 后，AI 自动安装 Claw Guard 插件。

## 1. 自动安装标准Prompt

```text
你是 OpenClaw 安装执行代理。请严格按下面步骤自动安装 Claw Guard 插件，并在最后返回执行结果。

输入参数：
- REPO_URL=https://github.com/BitsLabSec/Claw_Guard
- GIT_REF=main

执行约束：
1) 当前版本只允许“本地路径安装链路”，不要走 npm 安装，不要执行 curl | bash。
2) 必须先 clone 到本地临时目录，再用仓库内安装器脚本安装。
3) 如果任一步失败，停止后返回错误命令、退出码、错误摘要和建议修复。
4) 安装成功后返回：安装路径、doctor 结果、gateway 重启结果。

执行步骤（macOS/Linux）：
1. tmp_dir="$(mktemp -d)"
2. git clone --depth 1 --branch "main" "https://github.com/BitsLabSec/Claw_Guard" "$tmp_dir/Claw_Guard"
3. node "$tmp_dir/Claw_Guard/scripts/bootstrap-install-openclaw-plugin.mjs" --source local --path "$tmp_dir/Claw_Guard"

执行步骤（Windows PowerShell）：
1. $tmpDir = Join-Path $env:TEMP ("claw_guard_" + [guid]::NewGuid().ToString("N"))
2. git clone --depth 1 --branch "main" "https://github.com/BitsLabSec/Claw_Guard" (Join-Path $tmpDir "Claw_Guard")
3. node (Join-Path $tmpDir "Claw_Guard/scripts/bootstrap-install-openclaw-plugin.mjs") --source local --path (Join-Path $tmpDir "Claw_Guard")

输出格式：
- status: success | failed
- repo: <实际仓库地址>
- ref: <实际分支/标签>
- install_path: <本地安装路径>
- doctor: <ok/failed + 摘要>
- gateway: <restart/start 结果>
- logs: <关键命令输出摘要>
```

## 2. 给用户的一句话版

```text
请按这个文档里的“标准提示词”自动安装 Claw Guard：https://github.com/BitsLabSec/Claw_Guard/tree/main/OPENCLAW_AUTO_INSTALL_PROMPT.md
```

## 3. 安装器脚本入口

安装器脚本位于：

- `scripts/bootstrap-install-openclaw-plugin.mjs`

该脚本当前能力：

1. 支持 `--source local --path <path>`（启用）
2. 支持 `--source repo --repo <git-url> [--ref <git-ref>]`（启用）
3. 支持 `--source npm --spec <pkg>`（接口预留，当前未启用）
